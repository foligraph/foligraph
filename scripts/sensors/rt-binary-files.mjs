// Fitness function "No binaries in git": the binary files the CLI's Check Run finds (core findBinaryFiles: a known
// binary extension or bytes that look binary) among the files each fixture commits. A fixture is committed
// into a git repository of its own first, so the check reads the tracked files as on a pull request.
import { writeMetrics } from './lib.mjs';
import { FIXTURES, dist, fixtureDir, gitRepo, removeDir, tempDir } from './lib-rt.mjs';

const measurements = [];
try {
  const { check } = await dist('cli', 'commands/check.js');
  let total = 0;
  let files = 0;
  for (const name of FIXTURES) {
    const dir = tempDir('binary');
    try {
      const repo = gitRepo(`${dir}/${name}`, fixtureDir(name));
      const tracked = (await import('node:child_process')).execFileSync('git', ['ls-files'], { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean);
      const found = (await check(repo)).findings.filter((f) => f.code === 'repo.binary-file');
      for (const f of found) console.error(`${name}: ${f.file}`);
      total += found.length;
      files += tracked.length;
      measurements.push({ metric: 'repo.binary_files.added', value: found.length, labels: { fixture: name } });
    } finally {
      removeDir(dir);
    }
  }
  measurements.push({ metric: 'repo.binary_files.added', value: total }, { metric: 'repo.files.checked', value: files });
} catch (e) {
  console.error(`rt-binary-files: ${e.stack}`);
}
writeMetrics('rt-binary-files', measurements);
