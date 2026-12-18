// Fitness function "Incremental build scope": on the benchmark's 10,000-entry repository (lib-rt.mjs benchRepo),
// `publish` (packages/cli/dist) publishes main in full to a folder target; then two one-entry changes are committed
// and each published incrementally through a store that records every upload: an article's title fixed
// (change=title), then the same article given another author (change=author). Per change, and summed without label:
//   build.views.rebuilt_unaffected      views rebuilt although their manifest came out the same as before
//   build.fragments.uploaded_unchanged  objects uploaded that the store held already or that the previous
//                                       Publication had for a view, variant or fragment
//   build.views.reused_stale            views taken over from the previous Publication that a full build of the
//                                       new commit (core planPublication) makes differently: a scope too narrow
import { join } from 'node:path';
import { writeMetrics } from './lib.mjs';
import { benchChange, benchRepo, dist, recording, removeDir, tempDir } from './lib-rt.mjs';

const measurements = [];
const dir = tempDir('incremental');
try {
  const { publish } = await dist('cli', 'commands/publish.js');
  const { FolderStore } = await dist('cli', 'store.js');
  const core = await dist('core');
  const { NodeFileSystem } = await dist('core', 'node.js');
  const repo = benchRepo(join(dir, 'repo'));
  const folder = new FolderStore(join(dir, 'views'));
  const pointer = async () => JSON.parse(await folder.get('main/current.json'));
  /** Every object key a Publication names: manifests, variants, fragments. */
  const keysOf = async (p) => {
    const keys = new Set();
    for (const e of Object.values(p.views)) {
      keys.add(e.manifest);
      for (const k of Object.values(e.variants)) keys.add(k);
      for (const f of JSON.parse(await folder.get(`main/${e.manifest}`)).fragments) keys.add(f.object);
    }
    return keys;
  };

  const full = await publish({ root: repo, store: folder });
  measurements.push({ metric: 'build.objects.uploaded', value: full.uploaded, labels: { run: 'full' } });
  const sum = { rebuilt: 0, uploaded: 0, stale: 0 };
  for (const change of ['title', 'author']) {
    const before = await pointer();
    const previous = await keysOf(before);
    const commit = benchChange(repo, change);
    const rec = recording(folder);
    const r = await publish({ root: repo, store: rec.store });
    const after = await pointer();
    const again = rec.puts.filter((p) => p.key.startsWith('objects/') && (p.held || previous.has(p.key)));
    const rebuiltForNothing = r.rebuilt.filter((v) => before.views[v] && before.views[v].manifest === after.views[v].manifest);
    const fullPlan = await core.planPublication(await core.readRepository(new NodeFileSystem(repo)), { branch: 'main', commit });
    const stale = r.reused.filter((v) => fullPlan.pointer.views[v]?.manifest !== after.views[v].manifest);
    console.error(`change=${change}: rebuilt [${r.rebuilt.join(', ')}], reused [${r.reused.join(', ')}], ${r.uploaded} objects uploaded`);
    for (const v of rebuiltForNothing) console.error(`  rebuilt for nothing: ${v}`);
    for (const p of again) console.error(`  uploaded again: ${p.key}`);
    for (const v of stale) console.error(`  reused but stale: ${v}`);
    sum.rebuilt += rebuiltForNothing.length;
    sum.uploaded += again.length;
    sum.stale += stale.length;
    measurements.push(
      { metric: 'build.views.rebuilt_unaffected', value: rebuiltForNothing.length, labels: { change } },
      { metric: 'build.fragments.uploaded_unchanged', value: again.length, labels: { change } },
      { metric: 'build.views.reused_stale', value: stale.length, labels: { change } },
      { metric: 'build.views.rebuilt', value: r.rebuilt.length, labels: { change } },
      { metric: 'build.objects.uploaded', value: r.uploaded, labels: { change } },
    );
  }
  measurements.push(
    { metric: 'build.views.rebuilt_unaffected', value: sum.rebuilt },
    { metric: 'build.fragments.uploaded_unchanged', value: sum.uploaded },
    { metric: 'build.views.reused_stale', value: sum.stale },
  );
} catch (e) {
  console.error(`rt-incremental-build: ${e.stack}`);
} finally {
  removeDir(dir);
}
writeMetrics('rt-incremental-build', measurements);
