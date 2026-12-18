import type { ApiError } from './api.js';

/**
 * An error the helper reports to the Studio (and the MCP server to an agent)
 * as an `ApiError`: a message, a machine-readable code and, where git or the
 * git hosting refused, their own message as `detail`.
 */
export class HelperError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly detail: string | undefined;
  /** Seconds after which a temporary refusal may be tried again (sent as Retry-After). */
  readonly retryAfter: number | undefined;

  constructor(message: string, options: { status?: number; code?: string; detail?: string; retryAfter?: number } = {}) {
    super(message);
    this.name = 'HelperError';
    this.status = options.status ?? 400;
    this.code = options.code;
    this.detail = options.detail;
    this.retryAfter = options.retryAfter;
  }

  toApiError(): ApiError {
    const out: ApiError = { error: this.message };
    if (this.code) out.code = this.code;
    if (this.detail) out.detail = this.detail;
    if (this.retryAfter !== undefined) out.retryAfter = this.retryAfter;
    return out;
  }
}

export function toApiError(e: unknown): { status: number; body: ApiError } {
  if (e instanceof HelperError) return { status: e.status, body: e.toApiError() };
  const message = e instanceof Error ? e.message : String(e);
  if (e instanceof Error && e.name === 'FsNotFoundError') return { status: 404, body: { error: message, code: 'not-found' } };
  return { status: 500, body: { error: message } };
}
