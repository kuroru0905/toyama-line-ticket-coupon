import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname) } },
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/support/global-setup.ts'],
    setupFiles: ['tests/support/setup.ts'],
    fileParallelism: false, // 1つのデータベースを使うので、順番に動かす
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
