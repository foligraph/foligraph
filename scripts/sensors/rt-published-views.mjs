// Fitness function "Published views consistent": each fixture is committed into a git repository and published by
// `publish` (packages/cli/dist) to a folder target in full; then one entry's title is changed, committed and published
// incrementally. Then, over the folder target:
//   views.stale                 variants and fragments of the active Publication that differ from those of a full
//                               resolution of every view at its commit (core planPublication; objects are named by
//                               the hash of their content, so equal keys are equal documents)
//   manifest.missing_fragments  manifests, variants and fragments that a Publication record (current.json,
//                               publications/<id>.json) or a manifest names and the store does not hold
//   manifest.orphan_fragments   objects in the store that no Publication record names, directly or through a manifest
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeMetrics } from './lib.mjs';
import { FIXTURES, commitAll, dist, filesUnder, fixtureDir, gitRepo, removeDir, tempDir } from './lib-rt.mjs';

const measurements = [];
try {
  const { publish } = await dist('cli', 'commands/publish.js');
  const { FolderStore } = await dist('cli', 'store.js');
  const core = await dist('core');
  const { NodeFileSystem } = await dist('core', 'node.js');
  const sum = { stale: 0, missing: 0, orphans: 0 };
  for (const name of FIXTURES) {
    const dir = tempDir('consistent');
    try {
      const repo = gitRepo(join(dir, name), fixtureDir(name));
      const target = join(dir, 'views');
      await publish({ root: repo, store: new FolderStore(target) });

      // One entry's title changed.
      const read = await core.readRepository(new NodeFileSystem(repo));
      const entry = [...read.graph.values()]
        .sort((a, b) => a.path.localeCompare(b.path))
        .find((e) => core.fieldWithRole(read.metamodel, e.type, 'title') && typeof e.fields[core.fieldWithRole(read.metamodel, e.type, 'title').name] === 'string');
      const titleField = core.fieldWithRole(read.metamodel, entry.type, 'title').name;
      const metaFile = join(repo, read.config.contentDir, entry.path, 'meta.json');
      const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
      meta.fields[titleField] = `${meta.fields[titleField]} (changed)`;
      writeFileSync(metaFile, JSON.stringify(meta, null, 2) + '\n');
      const commit = commitAll(repo, 'title changed');
      const second = await publish({ root: repo, store: new FolderStore(target) });

      const main = join(target, 'main');
      const json = (k) => JSON.parse(readFileSync(join(main, k), 'utf8'));
      const current = json('current.json');
      const full = await core.planPublication(await core.readRepository(new NodeFileSystem(repo)), { branch: 'main', commit });
      let stale = 0;
      for (const [view, e] of Object.entries(full.pointer.views)) {
        const live = current.views[view];
        if (!live) (stale++, console.error(`${name}: view ${view} is not published`));
        else {
          for (const [variant, key] of Object.entries(e.variants)) if (live.variants[variant] !== key) (stale++, console.error(`${name}: ${view} variant ${variant} is stale`));
          const want = JSON.parse(full.objects.get(e.manifest)).fragments;
          const have = existsSync(join(main, live.manifest)) ? json(live.manifest).fragments : [];
          for (const f of want) if (have.find((h) => h.id === f.id)?.object !== f.object) (stale++, console.error(`${name}: ${view} fragment ${f.id} is stale`));
        }
      }

      const files = new Set(filesUnder(main));
      const named = new Set();
      let missing = 0;
      const records = ['current.json', ...[...files].filter((f) => f.startsWith('publications/') && !f.endsWith('.deps.json'))];
      for (const r of records) {
        for (const e of Object.values(json(r).views)) {
          const keys = [e.manifest, ...Object.values(e.variants)];
          if (files.has(e.manifest)) keys.push(...json(e.manifest).fragments.map((f) => f.object), ...Object.values(json(e.manifest).variants));
          for (const k of keys) {
            if (!files.has(k) && !named.has(k)) (missing++, console.error(`${name}: ${r} names ${k}, which is not stored`));
            named.add(k);
          }
        }
      }
      const orphans = [...files].filter((f) => f.startsWith('objects/') && !named.has(f));
      for (const o of orphans) console.error(`${name}: ${o} belongs to no Publication`);
      console.error(`${name}: ${entry.path} changed; rebuilt [${second.rebuilt.join(', ')}]; ${files.size} files, ${records.length} records`);
      sum.stale += stale;
      sum.missing += missing;
      sum.orphans += orphans.length;
      measurements.push(
        { metric: 'views.stale', value: stale, labels: { fixture: name } },
        { metric: 'manifest.missing_fragments', value: missing, labels: { fixture: name } },
        { metric: 'manifest.orphan_fragments', value: orphans.length, labels: { fixture: name } },
      );
    } finally {
      removeDir(dir);
    }
  }
  measurements.push(
    { metric: 'views.stale', value: sum.stale },
    { metric: 'manifest.missing_fragments', value: sum.missing },
    { metric: 'manifest.orphan_fragments', value: sum.orphans },
  );
} catch (e) {
  console.error(`rt-published-views: ${e.stack}`);
}
writeMetrics('rt-published-views', measurements);
