import { execSync } from 'node:child_process';
import { DataSource } from 'typeorm';

/** Runs once before all e2e tests: creates the test database and its tables. */
export default async function setup(): Promise<void> {
  // The real name from .env: vitest.config.e2e.ts changes it for the tests only.
  const developmentDatabase = process.env.DB_NAME;
  const testDatabase = `${developmentDatabase}_test`;

  const connection = await new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: developmentDatabase,
  }).initialize();

  try {
    const existing: unknown[] = await connection.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [testDatabase],
    );
    if (existing.length === 0) {
      await connection.query(`CREATE DATABASE "${testDatabase}"`);
    }
  } finally {
    await connection.destroy();
  }

  execSync('npm run migration:run', {
    env: { ...process.env, DB_NAME: testDatabase },
    stdio: 'pipe',
  });
}
