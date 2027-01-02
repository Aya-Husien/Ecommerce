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

export interface StockItem {
  productId: string;
  available: number;
}

export interface ReservationItem {
  productId: string;
  quantity: number;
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
  reserve(
    request: { orderId: string; items: ReservationItem[] },
    options: CallOptions,
  ): Observable<{ reserved: boolean; insufficient: StockItem[] }>;
  release(
    request: { orderId: string },
    options: CallOptions,
  ): Observable<object>;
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

  async reserve(
    orderId: string,
    items: ReservationItem[],
  ): Promise<StockItem[]> {
    const { insufficient } = await this.call((options) =>
      this.client.reserve({ orderId, items }, options),
    );
    return insufficient;
  }

  async release(orderId: string): Promise<void> {
    await this.call((options) => this.client.release({ orderId }, options));
  }

  private async call<T>(
    send: (options: CallOptions) => Observable<T>,
  ): Promise<T> {
    try {
      return await firstValueFrom(send({ deadline: Date.now() + DEADLINE_MS }));
    } catch (error) {
      this.logger.warn(`The inventory call failed: ${String(error)}`);
      throw inventoryUnavailable();
    }
  }
}

export function inventoryUnavailable(): AppException {
  return new AppException(
    HttpStatus.SERVICE_UNAVAILABLE,
    'INVENTORY_UNAVAILABLE',
    'The inventory is not available now, try again later',
  );
}
