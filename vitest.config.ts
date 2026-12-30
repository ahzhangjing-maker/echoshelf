import { defineConfig } from 'vitest/config';

// DOM-dependent tests opt into happy-dom per file via `// @vitest-environment happy-dom`
// so storage tests (fake-indexeddb + Node Blob) keep the default node environment.
export default defineConfig({
  test: {
    // Playwright browser specs live in e2e/ and are run by `npm run test:e2e`.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    // Keep isolate: true — disabling it lets vi.mock state leak across files
    // (nativeTts.test.ts and one UI test fail when workers are reused).
    // Zip-bomb fixtures use small compressible data with custom budgets to stay fast.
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
        lines: 40,
        statements: 38,
        functions: 30,
        branches: 30,
        'src/ai/**': { lines: 88, statements: 88, functions: 82, branches: 70 },
        'src/hooks/**': { lines: 90, statements: 90, functions: 95, branches: 75 },
        'src/reader/**': { lines: 80, statements: 80, functions: 82, branches: 68 },
        'src/music/**': { lines: 70, statements: 70, functions: 70, branches: 56 },
        'src/sources/**': { lines: 72, statements: 72, functions: 76, branches: 56 },
        'src/storage/**': { lines: 82, statements: 82, functions: 78, branches: 70 },
        'src/context/**': { lines: 42, statements: 40, functions: 35, branches: 25 },
      },
    },
  },
});
