import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const testDatabase = `${process.env.DB_NAME}_test`;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: './apps/api/test/global-setup.ts',
    fileParallelism: false,
    env: {
      LOG_LEVEL: 'silent',
      DB_NAME: testDatabase,
      INVENTORY_URL: 'localhost:59191',
      UPLOADS_DIR: join(tmpdir(), 'ecommerce-e2e-uploads'),
      JWT_ACCESS_SECRET: 'a-secret-that-only-the-e2e-tests-use',
    },
  },
});
