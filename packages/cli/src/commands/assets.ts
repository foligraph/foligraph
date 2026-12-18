/**
 * Asset Collector: "foligraph assets gc" — deletes the stored Assets that no content
 * entry on any branch refers to, keeping uploads younger than the grace period
 * (an editor may have uploaded a file without having committed it yet).
 */
import { ASSET_KEY, readConfig } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { git } from '../git.js';
import { openStore, type Store } from '../store.js';

/** Every asset key referred to by a meta.json (fields or edge properties) on any local or remote branch. */
export async function referencedKeys(root: string, contentDir: string): Promise<Set<string>> {
  const refs = (await git(root, ['for-each-ref', '--format=%(objectname)', 'refs/heads', 'refs/remotes']))
    .split('\n')
    .filter(Boolean);
  const blobs = new Set<string>();
  for (const ref of new Set(refs)) {
    const out = await git(root, ['ls-tree', '-r', ref, '--', contentDir]);
    for (const line of out.split('\n')) {
      const m = line.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/);
      if (m && m[2]!.endsWith('/meta.json')) blobs.add(m[1]!);
    }
  }
  const keys = new Set<string>();
  const collect = (v: unknown) => {
    if (typeof v === 'string') {
      if (ASSET_KEY.test(v)) keys.add(v);
    } else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  for (const blob of blobs) {
    try {
      const meta = JSON.parse(await git(root, ['cat-file', 'blob', blob]));
      collect(meta.fields);
      collect(meta.relations); // edge properties may hold assets too
    } catch {
      /* an invalid meta.json is the checks' business */
    }
  }
  return keys;
}

export interface GcResult {
  referenced: number;
  stored: number;
  deleted: string[];
  keptFresh: number;
}

export async function collectAssets(options: {
  root: string;
  store?: Store;
  now?: Date;
  graceDays?: number;
  dryRun?: boolean;
}): Promise<GcResult> {
  const config = await readConfig(new NodeFileSystem(options.root));
  const store = options.store ?? (config.assets?.store ? openStore(config.assets.store, options.root) : undefined);
  if (!store) throw new Error('No asset store: set assets.store in foligraph.config.json');
  const graceMs = (options.graceDays ?? config.assets?.gracePeriodDays ?? 7) * 86_400_000;
  const now = (options.now ?? new Date()).getTime();
  const referenced = await referencedKeys(options.root, config.contentDir);
  const deleted: string[] = [];
  let stored = 0;
  let keptFresh = 0;
  for await (const o of store.list('')) {
    if (!ASSET_KEY.test(o.key)) continue; // not an asset object
    stored++;
    if (referenced.has(o.key)) continue;
    if (now - o.lastModified.getTime() < graceMs) {
      keptFresh++;
      continue;
    }
    deleted.push(o.key);
  }
  if (!options.dryRun && deleted.length) await store.delete(deleted);
  return { referenced: referenced.size, stored, deleted, keptFresh };
}
