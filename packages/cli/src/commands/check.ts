/** Check Runner: "foligraph check" — the Check Run of a change in CI, the same findings the Studio shows. */
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { findBinaryFiles, formatFinding, readRepository, validateRepository, type Finding } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { isGitRepo, trackedFiles } from '../git.js';

export interface CheckResult {
  passed: boolean;
  findings: Finding[];
}

async function walk(root: string, dir = ''): Promise<string[]> {
  const out: string[] = [];
  for (const i of await fsp.readdir(join(root, dir), { withFileTypes: true })) {
    if (i.name === '.git' || i.name === 'node_modules') continue;
    const p = dir ? `${dir}/${i.name}` : i.name;
    if (i.isDirectory()) out.push(...(await walk(root, p)));
    else if (i.isFile()) out.push(p);
  }
  return out;
}

export async function check(root: string): Promise<CheckResult> {
  const fs = new NodeFileSystem(root);
  const repo = await readRepository(fs);
  const files = (await isGitRepo(root)) ? await trackedFiles(root) : await walk(root);
  const findings = [
    ...validateRepository(repo),
    ...(await findBinaryFiles(files, (f) => fs.readBytes(f))),
  ];
  return { passed: !findings.some((f) => f.severity === 'error'), findings };
}

export type Format = 'text' | 'json' | 'github';

/** Prints findings: plain text, JSON, or GitHub Actions annotations (shown on the pull request). */
export function render(result: CheckResult, format: Format, contentDir = 'content'): string {
  if (format === 'json') return JSON.stringify(result, null, 2);
  const lines = result.findings.map((f) => {
    if (format === 'github') {
      const file = f.file ?? (f.entry ? `${contentDir}/${f.entry}/meta.json` : undefined);
      const level = f.severity === 'error' ? 'error' : 'warning';
      const title = [f.entry, f.field].filter(Boolean).join(' / ') || f.code;
      return `::${level}${file ? ` file=${file}` : ''},title=${escapeGh(title)}::${escapeGh(f.message)}`;
    }
    return formatFinding(f);
  });
  const summary = result.passed
    ? `Check Run passed (${result.findings.length} warning(s))`
    : `Check Run failed: ${result.findings.filter((f) => f.severity === 'error').length} error(s)`;
  return [...lines, summary].join('\n');
}

function escapeGh(s: string) {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/:/g, '%3A').replace(/,/g, '%2C');
}
