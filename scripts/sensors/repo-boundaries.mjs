/**
 * Sensor repo-boundaries (ADR "Declared dependencies only"): the boundary violations among the workspace packages,
 * as scripts/check-boundaries.mjs finds them.
 *   boundaries.undeclared    imports of a workspace package the importing package.json does not declare
 *   boundaries.deep_imports  imports of another package past its entry points ("exports"), or by a relative path into it
 *   boundaries.cycles        cycles of dependencies between packages
 *   boundaries.parts         the packages checked
 */
import { checkBoundaries } from '../check-boundaries.mjs';
import { ROOT, writeMetrics } from './lib.mjs';

const r = checkBoundaries(ROOT);
writeMetrics('repo-boundaries', [
  { metric: 'boundaries.undeclared', value: r.undeclared.length },
  { metric: 'boundaries.deep_imports', value: r.deepImports.length },
  { metric: 'boundaries.cycles', value: r.cycles.length },
  { metric: 'boundaries.parts', value: r.parts.length },
]);
