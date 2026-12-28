import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// The tests add and delete rows, so they never use the development database.
// `apps/api/test/global-setup.ts` creates this one and runs the migrations.
const testDatabase = `${process.env.DB_NAME}_test`;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: './apps/api/test/global-setup.ts',
    // The test files share one database, so they run one after the other.
    fileParallelism: false,
    env: {
      LOG_LEVEL: 'silent',
      DB_NAME: testDatabase,
      UPLOADS_DIR: join(tmpdir(), 'ecommerce-e2e-uploads'),
      JWT_ACCESS_SECRET: 'a-secret-that-only-the-e2e-tests-use',
    },
  },
});
