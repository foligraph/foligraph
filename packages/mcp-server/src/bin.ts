#!/usr/bin/env node
/** foligraph-mcp --folder <path>: the Foligraph MCP server over stdio on a local working copy (default: the current folder). */
import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

function folderArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--folder' || a === '-f') {
      const v = argv[i + 1];
      if (!v) throw new Error('--folder needs a path');
      return v;
    }
    if (a.startsWith('--folder=')) return a.slice('--folder='.length);
    if (a === '--help' || a === '-h') {
      process.stdout.write('Usage: foligraph-mcp [--folder <working copy>]\n');
      process.exit(0);
    }
  }
  return process.cwd();
}

async function main() {
  const root = resolve(folderArg(process.argv.slice(2)));
  const server = createServer({ root });
  await server.connect(new StdioServerTransport());
  process.stderr.write(`foligraph-mcp: serving ${root}\n`);
}

main().catch((e: unknown) => {
  process.stderr.write(`foligraph-mcp: ${(e as Error).message}\n`);
  process.exit(1);
});
