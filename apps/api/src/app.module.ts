import { Module } from '@nestjs/common';
import { CommonModule } from '@app/common';
import { CoreModule } from './core/core.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [CoreModule, CommonModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
