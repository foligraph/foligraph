// Fitness function "Publish within 1 minute": the benchmark's 10,000-entry repository (lib-rt.mjs benchRepo) is
// published by a real `foligraph publish --target <folder>` process (packages/cli/dist/bin.js), first in full, then
// after the typical one-entry change (an article's title fixed, committed). Wall-clock time of each process, start to
// exit, in seconds: publish.duration{entries=10000} is the change's publish (what a merge to main runs), and
// publish.duration{entries=10000,build=full} the first publish of the whole repository.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { writeMetrics } from './lib.mjs';
import { CLI_BIN, benchChange, benchRepo, removeDir, tempDir } from './lib-rt.mjs';

const measurements = [];
const dir = tempDir('publish');
try {
  const repo = benchRepo(join(dir, 'repo'));
  const target = join(dir, 'views');
  const timed = () => {
    const started = process.hrtime.bigint();
    const out = execFileSync('node', [CLI_BIN, 'publish', '--target', target, '--root', repo], { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const seconds = Number(process.hrtime.bigint() - started) / 1e9;
    console.error(out.trim().split('\n').filter((l) => !l.startsWith('publish.duration')).join('\n'));
    return +seconds.toFixed(2);
  };
  const full = timed();
  benchChange(repo, 'title');
  const change = timed();
  measurements.push(
    { metric: 'publish.duration', value: change, unit: 's', labels: { entries: '10000' } },
    { metric: 'publish.duration', value: full, unit: 's', labels: { entries: '10000', build: 'full' } },
  );
} catch (e) {
  console.error(`rt-publish-duration: ${e.stack ?? e}\n${e.stderr ?? ''}`);
} finally {
  removeDir(dir);
}
writeMetrics('rt-publish-duration', measurements);
