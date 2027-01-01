import type { CallOptions } from '@grpc/grpc-js';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { firstValueFrom, type Observable } from 'rxjs';
import { AppException } from '@app/common';

export const INVENTORY_CLIENT = Symbol('INVENTORY_CLIENT');

const DEADLINE_MS = 2000;

interface StockItem {
  productId: string;
  available: number;
}

interface InventoryClient {
  getStock(
    request: { productIds: string[] },
    options: CallOptions,
  ): Observable<{ items: StockItem[] }>;
  setStock(
    request: StockItem,
    options: CallOptions,
  ): Observable<{ item: StockItem }>;
}

@Injectable()
export class InventoryService implements OnModuleInit {
  private readonly logger = new Logger(InventoryService.name);
  private client: InventoryClient;

  constructor(@Inject(INVENTORY_CLIENT) private readonly grpc: ClientGrpc) {}

  onModuleInit(): void {
    this.client = this.grpc.getService<InventoryClient>('InventoryService');
  }

  async findAvailable(productId: string): Promise<number | null> {
    try {
      const { items } = await this.call((options) =>
        this.client.getStock({ productIds: [productId] }, options),
      );
      return items[0].available;
    } catch {
      return null;
    }
  }

  async setAvailable(productId: string, available: number): Promise<number> {
    const { item } = await this.call((options) =>
      this.client.setStock({ productId, available }, options),
    );
    return item.available;
  }

  private async call<T>(
    send: (options: CallOptions) => Observable<T>,
  ): Promise<T> {
    try {
      return await firstValueFrom(send({ deadline: Date.now() + DEADLINE_MS }));
    } catch (error) {
      this.logger.warn(`The inventory call failed: ${String(error)}`);
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INVENTORY_UNAVAILABLE',
        'The inventory is not available now, try again later',
      );
    }
  }
}
