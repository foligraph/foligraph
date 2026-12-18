/**
 * Set up before every test file (vitest.config.ts, test.setupFiles): a test may open connections to the
 * loopback interface only (127.0.0.0/8, ::1, localhost) and to local sockets; a connection to any other host
 * fails at once with an error that says so, before anything leaves the machine. Every connection Node opens
 * (http, https, fetch, net, tls) goes through net.Socket.prototype.connect, which is where it is refused.
 * Child processes (git in a temporary folder) are outside it: they only ever reach paths on the disk.
 */
import net from 'node:net';

const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|::1|::ffff:127(?:\.\d{1,3}){3}|0:0:0:0:0:0:0:1)$/i;

export function isLoopback(host: string): boolean {
  return LOOPBACK.test(host.replace(/^\[|\]$/g, ''));
}

/** The host a call of socket.connect(...) aims at, or null for a local socket path. */
function target(args: unknown[]): string | null {
  let first = args[0];
  if (Array.isArray(first)) first = first[0]; // net.connect passes its arguments on normalized: [options, callback]
  if (typeof first === 'string' && !/^\d+$/.test(first)) return null; // a path
  if (typeof first === 'number' || typeof first === 'string') return typeof args[1] === 'string' ? args[1] : 'localhost';
  const options = (first ?? {}) as { path?: string; host?: string };
  if (options.path) return null;
  return options.host ?? 'localhost';
}

const GUARD = Symbol.for('foligraph.loopbackOnly');
const proto = net.Socket.prototype as net.Socket & { [GUARD]?: boolean };
if (!proto[GUARD]) {
  const connect = proto.connect;
  proto.connect = function (this: net.Socket, ...args: unknown[]) {
    const host = target(args);
    if (host !== null && !isLoopback(host)) {
      const error = Object.assign(new Error(`network refused by the test setup: ${host} is not loopback (scripts/vitest/loopback-only.ts)`), {
        code: 'ERR_TEST_NETWORK_REFUSED',
      });
      process.nextTick(() => this.destroy(error));
      return this;
    }
    return (connect as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof proto.connect;
  proto[GUARD] = true;
}
