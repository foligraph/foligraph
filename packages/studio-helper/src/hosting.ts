/**
 * HostingClient: the hosting API (hosting-api.ts) called with the token the
 * editor's gh/glab CLI or environment already holds. It never asks for or
 * stores a credential.
 */
import { execFile } from 'node:child_process';
import type { HostingKind } from './api.js';
import { HostingApi, parseRemoteUrl, type HostingApiOptions, type HostingInfo } from './hosting-api.js';

export * from './hosting-api.js';

/** Runs a CLI and returns its stdout (throws or returns "" if it fails). */
export type ExecLike = (command: string, args: string[]) => Promise<string>;

export interface HostingClientOptions extends HostingApiOptions {
  env?: NodeJS.ProcessEnv;
  exec?: ExecLike;
}

// ---------- token ----------

const defaultExec: ExecLike = (command, args) =>
  new Promise((resolve) => {
    execFile(command, args, { timeout: 5000, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_PROMPT: '1' } }, (error, stdout) => {
      resolve(error ? '' : String(stdout));
    });
  });

const looksLikeToken = (s: string) => /^[A-Za-z0-9_\-.:]{8,}$/.test(s);

/**
 * The hosting API token: the environment (GH_TOKEN / GITHUB_TOKEN,
 * GITLAB_TOKEN), else the gh / glab CLI's stored login. null if none.
 */
export async function findHostingToken(
  info: HostingInfo,
  options: { env?: NodeJS.ProcessEnv; exec?: ExecLike } = {},
): Promise<string | null> {
  const env = options.env ?? process.env;
  const exec = options.exec ?? defaultExec;
  const first = (out: string) => {
    const line = out.trim().split('\n').pop()?.trim() ?? '';
    return looksLikeToken(line) ? line : null;
  };
  if (info.kind === 'github') {
    const fromEnv =
      info.host === 'github.com'
        ? env.GH_TOKEN || env.GITHUB_TOKEN
        : env.GH_ENTERPRISE_TOKEN || env.GITHUB_ENTERPRISE_TOKEN || env.GH_TOKEN || env.GITHUB_TOKEN;
    if (fromEnv) return fromEnv;
    try {
      return first(await exec('gh', ['auth', 'token', '--hostname', info.host]));
    } catch {
      return null;
    }
  }
  if (env.GITLAB_TOKEN) return env.GITLAB_TOKEN;
  for (const args of [
    ['auth', 'token', '--hostname', info.host],
    ['config', 'get', 'token', '--host', info.host],
  ]) {
    try {
      const t = first(await exec('glab', args));
      if (t) return t;
    } catch {
      // try the next way
    }
  }
  return null;
}

export class HostingClient extends HostingApi {
  constructor(info: HostingInfo, options: HostingClientOptions = {}) {
    const { env, exec, ...rest } = options;
    super(info, {
      findToken: (i) => findHostingToken(i, { ...(env ? { env } : {}), ...(exec ? { exec } : {}) }),
      ...rest,
    });
  }

  /** A client for a remote URL, or null if it is not on GitHub or GitLab. */
  static fromRemote(url: string, options: HostingClientOptions & { kind?: HostingKind } = {}): HostingClient | null {
    const info = parseRemoteUrl(url, options.kind);
    return info ? new HostingClient(info, options) : null;
  }
}
