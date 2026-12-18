// Fitness function "Main always valid": the Check Run of the CLI (packages/cli/dist, the code that gates a
// merge) over each fixture as main holds it (a git repository on main with the fixture committed).
//   checks.errors{branch=main}  findings of severity error, all checks
//   links.broken{branch=main}   links to entries that do not exist (content.broken-link)
//   assets.missing{branch=main} asset fields whose value is no content-hash key, and, where the asset store is a
//                               folder of the repository, keys with no file in it (an S3 store is not read)
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { writeMetrics } from './lib.mjs';
import { FIXTURES, dist, fixtureDir, gitRepo, removeDir, tempDir } from './lib-rt.mjs';

const measurements = [];
try {
  const { check } = await dist('cli', 'commands/check.js');
  const core = await dist('core');
  const { NodeFileSystem } = await dist('core', 'node.js');
  const totals = { errors: 0, links: 0, assets: 0 };
  for (const name of FIXTURES) {
    const dir = tempDir('main');
    try {
      const repo = gitRepo(`${dir}/${name}`, fixtureDir(name));
      const result = await check(repo);
      const errors = result.findings.filter((f) => f.severity === 'error');
      for (const f of errors) console.error(`${name}: ${core.formatFinding(f)}`);
      const links = result.findings.filter((f) => f.code === 'content.broken-link').length;

      const r = await core.readRepository(new NodeFileSystem(repo));
      const store = r.config.assets?.store;
      const folder = store && !/^[a-z][a-z0-9+.-]*:\/\//i.test(store) ? join(repo, store) : null;
      let assets = 0;
      let referenced = 0;
      for (const e of r.graph.values()) {
        for (const field of core.fieldsOf(r.metamodel, e.type)) {
          if (field.type !== 'asset') continue;
          const v = e.fields[field.name];
          if (v === undefined || v === null || v === '') continue;
          referenced++;
          const key = String(v);
          if (!/^[0-9a-f]{64}\.[a-z0-9]+$/.test(key) || (folder && !existsSync(join(folder, key)))) {
            assets++;
            console.error(`${name}: ${e.path} ${field.name}: asset "${key}" is missing`);
          }
        }
      }
      totals.errors += errors.length;
      totals.links += links;
      totals.assets += assets;
      measurements.push(
        { metric: 'checks.errors', value: errors.length, labels: { branch: 'main', fixture: name } },
        { metric: 'links.broken', value: links, labels: { branch: 'main', fixture: name } },
        { metric: 'assets.missing', value: assets, labels: { branch: 'main', fixture: name } },
        { metric: 'assets.referenced', value: referenced, labels: { branch: 'main', fixture: name, store: folder ? 'folder' : store ? 's3' : 'none' } },
      );
    } finally {
      removeDir(dir);
    }
  }
  measurements.push(
    { metric: 'checks.errors', value: totals.errors, labels: { branch: 'main' } },
    { metric: 'links.broken', value: totals.links, labels: { branch: 'main' } },
    { metric: 'assets.missing', value: totals.assets, labels: { branch: 'main' } },
  );
} catch (e) {
  console.error(`rt-main-valid: ${e.stack}`);
}
writeMetrics('rt-main-valid', measurements);
