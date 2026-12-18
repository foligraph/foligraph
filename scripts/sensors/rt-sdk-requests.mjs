// Fitness function "SDK request count": the SDK as built (packages/sdk/dist) reads every view of every fixture's
// planned Publication from a counting static server, each read with a client that already holds the pointer:
//   sdk.requests{read=variant}            the most requests one variant read cost (1 expected)
//   sdk.requests.excess{read=selective}   requests of selective reads beyond the manifest plus the chosen fragments, summed
import { writeMetrics } from './lib.mjs';
import { FIXTURES, dist, plannedFiles, readsOf, staticServer } from './lib-rt.mjs';

const measurements = [];
try {
  const { createClient } = await dist('sdk');
  let worstVariant = 0;
  let excess = 0;
  let selective = 0;
  let variants = 0;
  for (const name of FIXTURES) {
    const { files, pointer } = await plannedFiles(name);
    const manifests = new Map(Object.entries(pointer.views).map(([v, e]) => [v, JSON.parse(files.get(`main/${e.manifest}`))]));
    for (const read of readsOf(pointer, manifests)) {
      if (read.kind === 'manifest') continue;
      const server = staticServer(files);
      const client = createClient({ baseUrl: server.baseUrl, fetch: server.fetch });
      await client.publication(); // the pointer, shared by every read
      server.log.length = 0;
      if (read.kind === 'variant') {
        await client.view(read.view, read.variant);
        worstVariant = Math.max(worstVariant, server.log.length);
        variants++;
      } else {
        await client.select(read.view, read.selection);
        const extra = server.log.length - (1 + read.fragments);
        if (extra > 0) console.error(`${name} ${read.view} ${JSON.stringify(read.selection)}: ${server.log.length} requests`);
        excess += Math.max(0, extra);
        selective++;
      }
    }
  }
  measurements.push(
    { metric: 'sdk.requests', value: worstVariant, labels: { read: 'variant' } },
    { metric: 'sdk.requests.excess', value: excess, labels: { read: 'selective' } },
    { metric: 'sdk.reads', value: variants, labels: { read: 'variant' } },
    { metric: 'sdk.reads', value: selective, labels: { read: 'selective' } },
  );
} catch (e) {
  console.error(`rt-sdk-requests: ${e.stack}`);
}
writeMetrics('rt-sdk-requests', measurements);
