#!/usr/bin/env node
/** The "foligraph" command. */
import { existsSync, promises as fsp, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readRepository } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { check, render, type Format } from './commands/check.js';
import { publish, removePreview } from './commands/publish.js';
import { generateTypes } from './commands/types.js';
import { collectAssets } from './commands/assets.js';
import { describePlan, migrateRelationsCommand } from './commands/migrate.js';

const HELP = `foligraph — git-based headless CMS (foligraph.com)

Usage: foligraph <command> [options]   (run in a content repository, or pass --root)

  check [--format text|json|github] [--report <file>]
        Check Run: metamodel and views against their schemas, content against
        the metamodel, links, asset references, folder format, no binaries.
  publish [--target <s3://bucket/prefix|dir>] [--branch <b>] [--commit <sha>] [--full]
        Build the views of the checked-out commit incrementally and publish them under
        the branch's prefix (main, or preview/<change> when live preview is enabled),
        switching the "current" pointer only after every file is uploaded. Refuses
        uncommitted changes and a --commit other than the checked-out one.
  preview remove <change> [--target <url>]
        Delete the preview Publication of a change.
  types [--out <file>]
        Generate the TypeScript types of the content types, relations and views for the SDK.
  migrate relations [--dry-run]
        Convert reference fields and children lists (the format before relation
        types) into model/relations/*.json, the containment "contains", and
        edges in each entry's meta.json; views follow "contains".
  assets gc [--dry-run] [--grace-days <n>]
        Delete stored assets no branch refers to, older than the grace period.
  studio [--port <n>]
        Start the Studio helper on this working copy (loopback only) and print its URL.

Common options: --root <dir> (default: current folder), --help, --version`;

/** The version this command was released as: its package.json, which every tarball of it holds. */
const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      format: { type: 'string' },
      report: { type: 'string' },
      target: { type: 'string' },
      branch: { type: 'string' },
      commit: { type: 'string' },
      full: { type: 'boolean' },
      out: { type: 'string' },
      'dry-run': { type: 'boolean' },
      'grace-days': { type: 'string' },
      port: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  const [command, sub, arg] = positionals;
  const root = resolve(values.root ?? process.cwd());
  if (values.version) {
    console.log(VERSION);
    return 0;
  }
  if (values.help || !command) {
    console.log(HELP);
    return command ? 0 : 1;
  }
  switch (command) {
    case 'check': {
      const result = await check(root);
      const format = (values.format ?? (process.env.GITHUB_ACTIONS ? 'github' : 'text')) as Format;
      console.log(render(result, format));
      if (values.report) await fsp.writeFile(values.report, JSON.stringify(result, null, 2));
      return result.passed ? 0 : 1;
    }
    case 'publish': {
      const r = await publish({
        root,
        target: values.target,
        branch: values.branch,
        commit: values.commit,
        full: values.full,
        log: (l) => console.log(l),
      });
      if (r.skipped) console.log(`Nothing published: ${r.skipped}`);
      return 0;
    }
    case 'preview': {
      if (sub !== 'remove' || !arg) throw new Error('Usage: foligraph preview remove <change>');
      const r = await removePreview({ root, change: arg, target: values.target });
      console.log(`Deleted ${r.deleted} file(s) under ${r.prefix}/`);
      return 0;
    }
    case 'types': {
      const repo = await readRepository(new NodeFileSystem(root));
      const text = generateTypes(repo.metamodel, repo.views);
      if (values.out) await fsp.writeFile(resolve(root, values.out), text);
      else process.stdout.write(text);
      return 0;
    }
    case 'migrate': {
      if (sub !== 'relations') throw new Error('Usage: foligraph migrate relations [--dry-run]');
      const r = await migrateRelationsCommand({ root, dryRun: values['dry-run'] });
      if (!r.needed) {
        console.log('Nothing to migrate: the metamodel already uses relation types.');
        return 0;
      }
      console.log(describePlan(r.plan));
      console.log(values['dry-run'] ? '\n(dry run: nothing written)' : `\nWrote ${r.files.length} file(s). Run "foligraph check", then commit them.`);
      return 0;
    }
    case 'assets': {
      if (sub !== 'gc') throw new Error('Usage: foligraph assets gc [--dry-run]');
      const r = await collectAssets({
        root,
        dryRun: values['dry-run'],
        graceDays: values['grace-days'] ? Number(values['grace-days']) : undefined,
      });
      console.log(
        `${r.stored} stored, ${r.referenced} referenced, ${r.keptFresh} kept (grace period), ` +
          `${values['dry-run'] ? 'would delete' : 'deleted'} ${r.deleted.length}`,
      );
      for (const k of r.deleted) console.log(`  ${k}`);
      return 0;
    }
    case 'studio': {
      const helperModule = '@foligraph/studio-helper';
      const { startHelper } = (await import(helperModule)) as {
        startHelper: (o: { root: string; port?: number; studioDir?: string }) => Promise<{ url: string }>;
      };
      // The Studio's static build: FOLIGRAPH_STUDIO_DIR, else apps/studio/out of this monorepo.
      const monorepoStudio = fileURLToPath(new URL('../../../apps/studio/out', import.meta.url));
      const studioDir = process.env.FOLIGRAPH_STUDIO_DIR ?? (existsSync(monorepoStudio) ? monorepoStudio : undefined);
      const { url } = await startHelper({ root, port: values.port ? Number(values.port) : undefined, studioDir });
      console.log(`Studio: ${url}\n(listening on loopback only; Ctrl+C to stop)`);
      return await new Promise<number>(() => {});
    }
    default:
      console.error(`Unknown command "${command}"\n\n${HELP}`);
      return 1;
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e: Error) => {
    console.error(e.message);
    process.exit(1);
  },
);
