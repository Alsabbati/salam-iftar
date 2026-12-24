import path from 'node:path';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: { fileParallelism: false, testTimeout: 20_000, env: {
    APP_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://iftar:iftar@localhost:5433/iftar_test',
  } },
});
