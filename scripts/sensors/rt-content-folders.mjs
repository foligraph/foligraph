// Fitness function "Content folder format": content folders of the fixtures that break the folder format the
// core reads (packages/core/src/repository.ts readContent): a file other than index.md and meta.json, or
// no meta.json, or no index.md. Each fixture is read as a git checkout of its own commit would hold it.
import { writeMetrics } from './lib.mjs';
import { FIXTURES, dist, fixtureDir, gitRepo, removeDir, tempDir } from './lib-rt.mjs';

const FORMAT = new Set(['format.extra-file', 'format.missing-meta', 'format.missing-index']);
const measurements = [];
try {
  const core = await dist('core');
  const { NodeFileSystem } = await dist('core', 'node.js');
  let total = 0;
  for (const name of FIXTURES) {
    const dir = tempDir('folders');
    try {
      const repo = gitRepo(`${dir}/${name}`, fixtureDir(name));
      const r = await core.readRepository(new NodeFileSystem(repo));
      const invalid = new Set(r.findings.filter((f) => FORMAT.has(f.code)).map((f) => f.entry ?? f.file));
      for (const f of r.findings.filter((x) => FORMAT.has(x.code))) console.error(`${name}: ${f.message}`);
      total += invalid.size;
      measurements.push({ metric: 'content.folders.invalid', value: invalid.size, labels: { fixture: name } });
      measurements.push({ metric: 'content.folders', value: r.graph.size, labels: { fixture: name } });
    } finally {
      removeDir(dir);
    }
  }
  measurements.push({ metric: 'content.folders.invalid', value: total });
} catch (e) {
  console.error(`rt-content-folders: ${e.stack}`);
}
writeMetrics('rt-content-folders', measurements);
