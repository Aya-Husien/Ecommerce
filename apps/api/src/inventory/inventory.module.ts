import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import inventoryConfig from '../core/config/inventory.config.js';
import { INVENTORY_CLIENT, InventoryService } from './inventory.service.js';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: INVENTORY_CLIENT,
        inject: [inventoryConfig.KEY],
        useFactory: (config: ConfigType<typeof inventoryConfig>) => ({
          transport: Transport.GRPC,
          options: {
            url: config.url,
            package: 'inventory.v1',
            protoPath: resolve('proto/inventory/v1/inventory.proto'),
            loader: { defaults: true },
            channelOptions: { 'grpc.max_reconnect_backoff_ms': 5000 },
          },
        }),
      },
    ]),
  ],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
