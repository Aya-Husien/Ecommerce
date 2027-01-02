import { Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { buildLoggerOptions } from '@app/common';
import appConfig from './config/app.config.js';
import authConfig from './config/auth.config.js';
import databaseConfig from './config/database.config.js';
import inventoryConfig from './config/inventory.config.js';
import storageConfig from './config/storage.config.js';
import { envValidationSchema } from './config/env.validation.js';
import { buildTypeOrmOptions } from './database/typeorm.options.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [
        appConfig,
        authConfig,
        databaseConfig,
        inventoryConfig,
        storageConfig,
      ],
      validationSchema: envValidationSchema,
    }),
    LoggerModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (app: ConfigType<typeof appConfig>) =>
        buildLoggerOptions({
          service: 'api',
          level: app.logLevel,
          pretty: app.nodeEnv === 'development',
        }),
    }),
    TypeOrmModule.forRootAsync({
      inject: [databaseConfig.KEY],
      useFactory: (db: ConfigType<typeof databaseConfig>) => ({
        ...buildTypeOrmOptions(db),
        autoLoadEntities: true,
      }),
    }),
    ScheduleModule.forRoot(),
  ],
})
export class CoreModule {}
