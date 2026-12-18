/**
 * The file-based MCP server: the Studio's operations as MCP tools on the
 * files of a local git working copy (no API in between).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { toApiError, type WorkspaceOptions } from '@foligraph/studio-helper';
import { z } from 'zod';
import { createContext, toolDefinitions, type ToolContext, type ToolDefinition } from './tools.js';

export const SERVER_NAME = 'foligraph';
export const SERVER_VERSION = '0.1.0';

function result(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value ?? null, null, 2) }] };
}

function errorResult(e: unknown): CallToolResult {
  const body = e instanceof z.ZodError ? { error: 'Invalid arguments', code: 'invalid-request', detail: e.message } : toApiError(e).body;
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(body, null, 2) }] };
}

/** Runs a tool's handler and turns its value or error into an MCP tool result. */
export async function callTool(ctx: ToolContext, def: ToolDefinition, args: unknown): Promise<CallToolResult> {
  try {
    return result(await def.handler(ctx, z.object(def.input).parse(args ?? {})));
  } catch (e) {
    return errorResult(e);
  }
}

export interface CreateServerOptions extends WorkspaceOptions {}

/** An McpServer with every tool, working on the folder `root`. */
export function createServer(options: CreateServerOptions): McpServer {
  const ctx = createContext(options);
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Tools of Foligraph, a git-based headless CMS, working on the local working copy. Edit content, the metamodel and views on a change branch ' +
        '(start_change first: main changes only through a review request), check the returned findings, commit_changes, then submit_change.',
    },
  );
  for (const [name, def] of Object.entries(toolDefinitions) as [string, ToolDefinition][]) {
    // The SDK's generic types are too deep for a loop over every tool; the handler validates its arguments itself.
    (server.registerTool as (n: string, c: object, cb: (args: unknown) => Promise<CallToolResult>) => unknown)(
      name,
      { description: def.description, inputSchema: def.input },
      (args) => callTool(ctx, def, args),
    );
  }
  return server;
}
