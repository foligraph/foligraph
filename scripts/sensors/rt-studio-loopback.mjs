// Fitness function "Studio local only": starts what an editor starts and lists the TCP sockets it listens on
// (lsof, else netstat on Linux), counting those not bound to a loopback address:
//   - `foligraph studio --port 0` (packages/cli/dist) on a git copy of the acme fixture: the Studio helper;
//   - the helper asked for a network address (startHelper from packages/studio-helper/dist with host 0.0.0.0,
//     ::, and the machine's own addresses): each one it accepts and binds counts;
//   - `foligraph-mcp` (packages/mcp-server/dist): any socket it listens on counts (its transport is stdio).
// studio.listen.non_loopback sums them. Only the processes this sensor started are stopped.
import { execFileSync, spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { writeMetrics, ROOT } from './lib.mjs';
import { CLI_BIN, dist, fixtureDir, gitRepo, removeDir, tempDir } from './lib-rt.mjs';

const LOOPBACK = (a) => a === 'localhost' || a === '::1' || a === '[::1]' || /^127\./.test(a) || a === '::ffff:127.0.0.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The local addresses a process listens on (TCP). */
function listening(pid) {
  try {
    const out = execFileSync('lsof', ['-nP', '-a', '-iTCP', '-sTCP:LISTEN', '-p', String(pid), '-Fn'], { encoding: 'utf8' });
    return out.split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1).replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1'));
  } catch (e) {
    if (e.status === 1) return []; // lsof: nothing found
    const out = execFileSync('sh', ['-c', `netstat -tlnp 2>/dev/null | grep " ${pid}/" || true`], { encoding: 'utf8' });
    return out.split('\n').filter(Boolean).map((l) => l.trim().split(/\s+/)[3].replace(/:\d+$/, ''));
  }
}

async function started(args, cwd, ready) {
  const child = spawn('node', args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 100 && !ready(out) && child.exitCode === null; i++) await sleep(100);
  await sleep(300);
  return { child, out };
}

const measurements = [];
const dir = tempDir('loopback');
const children = [];
try {
  const repo = gitRepo(join(dir, 'acme'), fixtureDir('acme-content'));
  let nonLoopback = 0;

  // 1. The Studio as an editor starts it.
  const studio = await started([CLI_BIN, 'studio', '--port', '0', '--root', repo], repo, (o) => /Studio: http/.test(o));
  children.push(studio.child);
  const studioAddrs = listening(studio.child.pid);
  const studioBad = studioAddrs.filter((a) => !LOOPBACK(a));
  for (const a of studioBad) console.error(`foligraph studio listens on ${a}`);
  if (!studioAddrs.length) console.error(`foligraph studio did not listen: ${studio.out.slice(0, 500)}`);
  nonLoopback += studioBad.length;
  measurements.push({ metric: 'studio.listen.sockets', value: studioAddrs.length, labels: { process: 'foligraph-studio' } });

  // 2. The helper asked to listen on the network.
  const { startHelper } = await dist('studio-helper');
  const own = Object.values(networkInterfaces()).flat().filter((i) => i && !i.internal).map((i) => i.address);
  let accepted = 0;
  for (const host of ['0.0.0.0', '::', ...own.slice(0, 4)]) {
    try {
      const h = await startHelper({ root: repo, host, port: 0, hosting: null });
      accepted++;
      console.error(`the helper accepted host ${host} and listens on ${h.host}`);
      await h.close();
    } catch {
      // refused: as it should be
    }
  }
  nonLoopback += accepted;
  measurements.push({ metric: 'studio.listen.network_hosts_accepted', value: accepted });

  // 3. The MCP server.
  const mcp = await started([resolve(ROOT, 'packages/mcp-server/dist/bin.js'), '--folder', repo], repo, (o) => /serving/.test(o));
  children.push(mcp.child);
  const mcpAddrs = listening(mcp.child.pid);
  for (const a of mcpAddrs.filter((x) => !LOOPBACK(x))) console.error(`foligraph-mcp listens on ${a}`);
  nonLoopback += mcpAddrs.filter((a) => !LOOPBACK(a)).length;
  measurements.push({ metric: 'studio.listen.sockets', value: mcpAddrs.length, labels: { process: 'foligraph-mcp' } });

  measurements.push({ metric: 'studio.listen.non_loopback', value: nonLoopback });
} catch (e) {
  console.error(`rt-studio-loopback: ${e.stack}`);
} finally {
  for (const c of children) if (c.exitCode === null) c.kill();
  await sleep(200);
  removeDir(dir);
}
writeMetrics('rt-studio-loopback', measurements);
