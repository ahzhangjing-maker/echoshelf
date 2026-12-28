import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // DOM-based parsers (OPDS Atom XML, RSS, export helpers) are tested against happy-dom.
    environment: 'happy-dom',
  },
});
