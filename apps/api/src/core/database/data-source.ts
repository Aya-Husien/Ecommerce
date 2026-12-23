import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import databaseConfig from '../config/database.config.js';
import { databaseEnvValidationSchema } from '../config/env.validation.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const { error } = databaseEnvValidationSchema.validate(process.env, {
  allowUnknown: true,
  abortEarly: false,
});
if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

export default new DataSource({
  ...buildTypeOrmOptions(databaseConfig()),
  entities: ['apps/api/src/**/*.entity.ts'],
  migrations: ['apps/api/src/core/database/migrations/*.ts'],
});
