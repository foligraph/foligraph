// Fitness function "Static delivery only": each fixture is published by `foligraph publish` (packages/cli/dist)
// from a git commit to a folder target, and the SDK (packages/sdk/dist) reads it from a static server over
// that folder, which answers GET and HEAD only:
//   publication.non_static_files  files of the target that are not JSON documents (.json that parses)
//   sdk.requests.non_get          SDK requests whose method is not GET, over every view, variant and fragment
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeMetrics } from './lib.mjs';
import { FIXTURES, dist, filesUnder, fixtureDir, gitRepo, readsOf, removeDir, staticServer, tempDir } from './lib-rt.mjs';

const measurements = [];
try {
  const { publish } = await dist('cli', 'commands/publish.js');
  const { FolderStore } = await dist('cli', 'store.js');
  const { createClient } = await dist('sdk');
  let nonStatic = 0;
  let nonGet = 0;
  let requests = 0;
  let published = 0;
  for (const name of FIXTURES) {
    const dir = tempDir('static');
    try {
      const repo = gitRepo(join(dir, name), fixtureDir(name));
      const target = join(dir, 'target');
      await publish({ root: repo, store: new FolderStore(target) });
      const files = new Map();
      for (const f of filesUnder(target)) {
        const text = readFileSync(join(target, f), 'utf8');
        let json = f.endsWith('.json');
        try {
          JSON.parse(text);
        } catch {
          json = false;
        }
        if (!json) {
          nonStatic++;
          console.error(`${name}: ${f} is not a JSON document`);
        }
        files.set(f, text);
        published++;
      }
      const pointer = JSON.parse(files.get('main/current.json'));
      const manifests = new Map(Object.entries(pointer.views).map(([v, e]) => [v, JSON.parse(files.get(`main/${e.manifest}`))]));
      const server = staticServer(files);
      const client = createClient({ baseUrl: server.baseUrl, fetch: server.fetch });
      await client.publication();
      for (const read of readsOf(pointer, manifests)) {
        if (read.kind === 'manifest') await client.manifest(read.view);
        else if (read.kind === 'variant') await client.view(read.view, read.variant);
        else await client.select(read.view, read.selection);
      }
      requests += server.log.length;
      nonGet += server.log.filter((r) => r.method !== 'GET').length;
    } finally {
      removeDir(dir);
    }
  }
  measurements.push(
    { metric: 'publication.non_static_files', value: nonStatic },
    { metric: 'publication.files', value: published },
    { metric: 'sdk.requests.non_get', value: nonGet },
    { metric: 'sdk.requests', value: requests, labels: { read: 'all' } },
  );
} catch (e) {
  console.error(`rt-static-delivery: ${e.stack}`);
}
writeMetrics('rt-static-delivery', measurements);
