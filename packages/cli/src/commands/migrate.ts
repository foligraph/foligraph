/** "foligraph migrate relations": converts the format before relation types (reference fields, children lists) into relation types and edges. */
import { planRelationMigration, readRepository, relationMigrationNeeded, writeRelationMigration, type RelationMigrationPlan } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';

export interface RelationMigrationResult {
  plan: RelationMigrationPlan;
  /** Files written (none on a dry run or when there is nothing to do). */
  files: string[];
  needed: boolean;
}

export async function migrateRelationsCommand(options: { root: string; dryRun?: boolean }): Promise<RelationMigrationResult> {
  const fs = new NodeFileSystem(options.root);
  const repo = await readRepository(fs);
  const plan = planRelationMigration(repo.metamodel, repo.graph, repo.views);
  const needed = relationMigrationNeeded(plan);
  const files = needed && !options.dryRun ? await writeRelationMigration(fs, repo.config, plan) : [];
  return { plan, files, needed };
}

/** The plan, as the command prints it. */
export function describePlan(plan: RelationMigrationPlan): string {
  const lines: string[] = [];
  for (const r of plan.relations) {
    const pairs = r.allow.map((p) => `${p.from.join('|')} → ${p.to.join('|')}`).join(', ');
    const flags = [r.kind, r.many && 'many', r.required && 'required'].filter(Boolean).join(', ');
    lines.push(`relation ${r.name}${flags ? ` (${flags})` : ''}: ${pairs}`);
  }
  for (const t of plan.types) lines.push(`type ${t.name}: reference fields and children list removed`);
  for (const e of plan.entries) {
    const edges = Object.entries(e.relations).map(([n, list]) => `${n} → ${list.map((x) => x.to).join(', ')}`);
    lines.push(`entry ${e.path}: ${edges.join('; ') || 'references removed'}`);
  }
  for (const v of plan.views) lines.push(`view ${v.name}: follows ${(v.relations ?? []).join(', ')}`);
  return lines.join('\n');
}
