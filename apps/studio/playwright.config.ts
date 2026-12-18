import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const reports = fileURLToPath(new URL('../../reports/', import.meta.url));

/**
 * End-to-end tests of the Studio: its static build (apps/studio/out, "pnpm --filter @foligraph/studio build")
 * served by the real Studio helper on a temporary content repository, in the Chrome installed on the machine.
 * The JSON report is what radical check reads (--report reports/e2e.json).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  reporter: [['list'], ['json', { outputFile: `${reports}e2e.json` }]],
  use: {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  outputDir: `${reports}e2e-results`,
});
