import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@acp/contracts': resolve(import.meta.dirname, '../../packages/contracts/src/index.ts') },
  },
  test: { include: ['src/**/*.test.ts'] },
});
