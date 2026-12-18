import type { ConfigType } from '@nestjs/config';
import type { DataSourceOptions } from 'typeorm';
import databaseConfig from '../config/database.config.js';
import { SnakeNamingStrategy } from './snake-naming.strategy.js';

export function buildTypeOrmOptions(
  db: ConfigType<typeof databaseConfig>,
): DataSourceOptions {
  return {
    type: 'postgres',
    host: db.host,
    port: db.port,
    username: db.username,
    password: db.password,
    database: db.name,
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    migrationsTableName: 'migrations',
  };
}
