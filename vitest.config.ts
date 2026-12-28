import { defineConfig } from 'vitest/config';

// DOM-dependent tests opt into happy-dom per file via `// @vitest-environment happy-dom`
// so storage tests (fake-indexeddb + Node Blob) keep the default node environment.
export default defineConfig({});
