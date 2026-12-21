import { Module } from '@nestjs/common';
import { CoreModule } from './core/core.module.js';
import { HealthModule } from './health/health.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [CoreModule, HealthModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
