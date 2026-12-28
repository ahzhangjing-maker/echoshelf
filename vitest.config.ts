import { defineConfig } from 'vitest/config';

// DOM-dependent tests opt into happy-dom per file via `// @vitest-environment happy-dom`
// so storage tests (fake-indexeddb + Node Blob) keep the default node environment.
export default defineConfig({
  test: {
    // Playwright browser specs live in e2e/ and are run by `npm run test:e2e`.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    // Deflate-heavy zip-bomb fixtures take a few seconds under v8 coverage instrumentation.
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.d.ts',
        'src/vite-env.d.ts',
        'src/main.tsx',
        'src/data/**',
        'src/i18n/index.ts',
      ],
      // Floors set just below today's measured coverage so new code cannot silently
      // regress the well-tested layers. Raise them as tests are added.
      thresholds: {
        lines: 30,
        statements: 30,
        functions: 22,
        branches: 20,
        'src/storage/**': {
          lines: 80,
          statements: 80,
          functions: 70,
          branches: 65,
        },
        'src/context/**': {
          lines: 40,
          statements: 38,
          functions: 30,
          branches: 25,
        },
      },
    },
  },
});
