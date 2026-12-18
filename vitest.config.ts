import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // JSX as Next compiles it (the automatic runtime: no React import in components).
  oxc: { jsx: { runtime: 'automatic' } },
  // The Studio's own alias, so that its components can be drawn in a test.
  resolve: { alias: { '@/': fileURLToPath(new URL('./apps/studio/', import.meta.url)) } },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'],
    // Tests reach no host but loopback (ADR "A test pyramid").
    setupFiles: ['scripts/vitest/loopback-only.ts'],
    // npx vitest run --coverage: the packages' code, with floors that may rise but not fall (ADR "A test pyramid").
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['packages/*/src/**/*.d.ts'],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'reports/coverage',
      reportOnFailure: true,
      thresholds: { lines: 84, statements: 81, functions: 85, branches: 71 },
    },
  },
});
