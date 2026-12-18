import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const reports = fileURLToPath(new URL('../../reports/', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 4329;

/** A phone as Playwright describes it, emulated in the Chrome installed on the machine (not in WebKit). */
const phone = (name: 'iPhone 15' | 'Pixel 7') => {
  const { defaultBrowserType: _engine, ...device } = devices[name];
  return { ...device, browserName: 'chromium' as const, channel: 'chrome' };
};

/**
 * End-to-end tests of the website: its static export (apps/website/out, "pnpm --filter @foligraph/website build")
 * served gzipped on loopback as a static host serves it, in the Chrome installed on the machine. The JSON
 * report is what radical check reads (--report reports/e2e-website.json).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
  fullyParallel: true,
  reporter: [['list'], ['json', { outputFile: `${reports}e2e-website.json` }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  outputDir: `${reports}e2e-website-results`,
  webServer: {
    command: `node scripts/serve-out.mjs apps/website/out ${PORT}`,
    cwd: root,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: true,
  },
  projects: [
    { name: 'chrome', testIgnore: /screens\.spec\.ts/, use: { viewport: { width: 1280, height: 800 } } },
    // The approved screenshots are taken on these two phones only.
    { name: 'iphone-15', testMatch: /screens\.spec\.ts/, use: phone('iPhone 15') },
    { name: 'pixel-7', testMatch: /screens\.spec\.ts/, use: phone('Pixel 7') },
  ],
});
