/**
 * View Builder + Publisher: "foligraph publish" — builds the views of the checked-out
 * commit incrementally and publishes them under the branch's prefix with an
 * atomic switch of its "current" pointer. On any failure the pointer is not
 * touched, so the previous Publication stays active and the run can be repeated.
 */
import {
  isConfigFile,
  OBJECTS_DIR,
  POINTER_FILE,
  PUBLICATIONS_DIR,
  PUBLICATION_FORMAT,
  planPublication,
  prefixForBranch,
  readRepository,
  validateRepository,
  formatFinding,
  type Changes,
  type PublicationPointer,
  type Repository,
} from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { changedFiles, currentBranch, currentCommit, isGitRepo, resolveCommit, uncommittedFiles, type ChangedFile } from '../git.js';
import { openStore, scoped, type Store } from '../store.js';

/** Content-addressed objects and Publication records never change: any cache may keep them for a year. */
export const IMMUTABLE = 'public, max-age=31536000, immutable';
/** The pointer is the one file that changes: every cache asks the server again before using it (ADR "Immutable objects, one pointer revalidated"). */
export const POINTER_CACHE = 'no-cache';
/** The entries each view read: for the next incremental build only, never read by clients. */
export const PRIVATE_RECORD = 'no-store';

export interface PublishOptions {
  root: string;
  /** s3://bucket/prefix, file:///path or a folder; default: foligraph.config.json publish.target. */
  target?: string;
  store?: Store;
  branch?: string;
  commit?: string;
  mainBranch?: string;
  /** Rebuild every view, ignoring the previous Publication. */
  full?: boolean;
  concurrency?: number;
  log?: (line: string) => void;
}

export interface PublishResult {
  prefix: string;
  publication?: string;
  /** Why nothing was published, if so. */
  skipped?: string;
  rebuilt: string[];
  reused: string[];
  uploaded: number;
  durationMs: number;
}

/** Sorts the files a commit changed into entries, view definitions and the metamodel. */
export function classifyChanges(changed: ChangedFile[], repo: Pick<Repository, 'config'>): Changes | undefined {
  const { contentDir, typesDir, viewsDir } = repo.config;
  const entries = new Set<string>();
  const added = new Set<string>();
  const views = new Set<string>();
  let metamodel = false;
  for (const { status, path: f } of changed) {
    if (isConfigFile(f)) return undefined; // everything may differ: full build
    if (f.startsWith(`${typesDir}/`)) metamodel = true;
    else if (f.startsWith(`${viewsDir}/`) && f.endsWith('.json')) views.add(f.slice(viewsDir.length + 1, -5));
    else if (f.startsWith(`${contentDir}/`)) {
      const rel = f.slice(contentDir.length + 1);
      const i = rel.lastIndexOf('/');
      if (i > 0) {
        entries.add(rel.slice(0, i));
        // A new meta.json is a new entry: it changes its parent's children.
        if (status === 'A' && rel.endsWith('/meta.json')) added.add(rel.slice(0, i));
      }
    }
  }
  return { entries: [...entries], added: [...added], views: [...views], metamodel };
}

async function pool<T>(items: T[], size: number, f: (t: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await f(items[next++]!);
    }),
  );
}

export async function publish(options: PublishOptions): Promise<PublishResult> {
  const started = Date.now();
  const log = options.log ?? (() => {});
  const repo = await readRepository(new NodeFileSystem(options.root));
  const git = await isGitRepo(options.root);
  if (!git) throw new Error(`Refusing to publish ${options.root}: it is not a git working copy, and a Publication is built from a commit`);
  // A Publication is the views of one commit: never of edits that are not committed.
  const uncommitted = (await uncommittedFiles(options.root)).filter((f) => isConfigFile(f) || [repo.config.contentDir, repo.config.typesDir, repo.config.viewsDir, 'model'].some((d) => f.startsWith(`${d}/`)));
  if (uncommitted.length) {
    throw new Error(
      `Refusing to publish: the working copy has changes that are not committed (${uncommitted.slice(0, 5).join(', ')}${uncommitted.length > 5 ? ', …' : ''}). Commit them, or publish from a clean checkout`,
    );
  }
  const head = await currentCommit(options.root);
  if (options.commit && (await resolveCommit(options.root, options.commit)) !== head) {
    throw new Error(`Refusing to publish ${options.commit}: the working copy is at ${head.slice(0, 7)}; check that commit out first`);
  }
  const branch = options.branch ?? (await currentBranch(options.root));
  const commit = head;
  const mainBranch = options.mainBranch ?? repo.config.mainBranch ?? 'main';
  const prefix = prefixForBranch(branch, mainBranch, repo.config.branchPrefix);
  const result: PublishResult = { prefix, rebuilt: [], reused: [], uploaded: 0, durationMs: 0 };

  if (branch !== mainBranch && !repo.config.publish?.preview) {
    return { ...result, skipped: 'live preview is not enabled (publish.preview in foligraph.config.json)', durationMs: Date.now() - started };
  }
  const errors = validateRepository(repo).filter((f) => f.severity === 'error');
  if (errors.length) {
    throw new Error(`Refusing to publish ${branch}@${commit}: the content does not pass its checks\n${errors.map(formatFinding).join('\n')}`);
  }
  const target = options.target ?? repo.config.publish?.target;
  const base = options.store ?? (target ? openStore(target, options.root) : undefined);
  if (!base) throw new Error('No publish target: pass --target or set publish.target in foligraph.config.json');
  const store = scoped(base, prefix);

  // The previous Publication of this prefix, for an incremental build.
  const prevText = await store.get(POINTER_FILE);
  const previous = prevText ? (JSON.parse(prevText) as PublicationPointer) : undefined;
  let incremental: Parameters<typeof planPublication>[2];
  // A Publication of another format is not built upon: everything is built again.
  if (previous && (previous.format ?? 1) === PUBLICATION_FORMAT && !options.full) {
    const depsText = await store.get(`${PUBLICATIONS_DIR}/${previous.publication}.deps.json`);
    const files = await changedFiles(options.root, previous.commit, commit);
    const changes = files && classifyChanges(files, repo);
    if (depsText && changes) incremental = { previous: { pointer: previous, deps: JSON.parse(depsText) }, changes };
  }
  log(incremental ? `Incremental build since ${previous!.commit.slice(0, 7)}` : 'Full build');

  const plan = await planPublication(repo, { branch, commit }, incremental);
  result.rebuilt = plan.rebuilt;
  result.reused = Object.keys(plan.pointer.views).filter((v) => !plan.rebuilt.includes(v));
  log(`Views rebuilt: ${plan.rebuilt.join(', ') || '(none)'}; reused: ${result.reused.join(', ') || '(none)'}`);

  // 1. Objects, content-addressed: upload only what the store does not hold yet.
  await pool([...plan.objects], options.concurrency ?? 16, async ([key, body]) => {
    if (!key.startsWith(`${OBJECTS_DIR}/`)) throw new Error(`Unexpected object key ${key}`);
    if (await store.has(key)) return;
    await store.put(key, body, { contentType: 'application/json', cacheControl: IMMUTABLE });
    result.uploaded++;
  });
  // 2. The Publication's record and the entries each view read.
  const pointerText = JSON.stringify(plan.pointer);
  await store.put(`${PUBLICATIONS_DIR}/${commit}.json`, pointerText, { contentType: 'application/json', cacheControl: IMMUTABLE });
  await store.put(`${PUBLICATIONS_DIR}/${commit}.deps.json`, JSON.stringify(plan.deps), { contentType: 'application/json', cacheControl: PRIVATE_RECORD });
  // 3. The atomic switch: one write of the pointer, only after everything else is stored.
  await store.put(POINTER_FILE, pointerText, { contentType: 'application/json', cacheControl: POINTER_CACHE });

  result.publication = commit;
  result.durationMs = Date.now() - started;
  log(`Published ${branch}@${commit.slice(0, 7)} to ${store.url} (${result.uploaded} new objects) in ${result.durationMs} ms`);
  log(`publish.duration{entries=${repo.graph.size}} = ${(result.durationMs / 1000).toFixed(1)} s`);
  return result;
}

/** "foligraph preview remove <change>": deletes a change's preview Publication. */
export async function removePreview(options: { root: string; change: string; target?: string; store?: Store }) {
  const repo = await readRepository(new NodeFileSystem(options.root));
  const target = options.target ?? repo.config.publish?.target;
  const base = options.store ?? (target ? openStore(target, options.root) : undefined);
  if (!base) throw new Error('No publish target: pass --target or set publish.target in foligraph.config.json');
  const prefix = prefixForBranch(options.change, '\0', repo.config.branchPrefix);
  const keys: string[] = [];
  for await (const o of base.list(`${prefix}/`)) keys.push(o.key);
  // The pointer first: from then on no client reads the preview.
  const pointer = keys.filter((k) => k.endsWith(`/${POINTER_FILE}`));
  await base.delete(pointer);
  await base.delete(keys.filter((k) => !pointer.includes(k)));
  return { prefix, deleted: keys.length };
}
