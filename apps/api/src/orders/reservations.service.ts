import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource, type EntityManager, Raw } from 'typeorm';
import {
  InventoryService,
  inventoryUnavailable,
  type ReservationItem,
  type StockItem,
} from '../inventory/inventory.service.js';
import { PendingReservation } from './pending-reservation.entity.js';

type ReserveResult = { orderId: string; insufficient: StockItem[] };

@Injectable()
export class ReservationsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inventory: InventoryService,
  ) {}

  async reserve(items: ReservationItem[]): Promise<ReserveResult> {
    const { identifiers } = await this.dataSource.manager.insert(
      PendingReservation,
      { releaseAt: () => `now() + interval '1 minute'` },
    );
    const orderId = identifiers[0].orderId as string;
    const insufficient = await this.inventory.reserve(orderId, items);
    if (insufficient.length > 0) {
      await this.dataSource.manager.delete(PendingReservation, { orderId });
    }
    return { orderId, insufficient };
  }

  async complete(manager: EntityManager, orderId: string): Promise<void> {
    const { affected } = await manager.delete(PendingReservation, { orderId });
    if (affected !== 1) throw inventoryUnavailable();
  }

  async scheduleRelease(
    manager: EntityManager,
    orderId: string,
  ): Promise<void> {
    await manager.insert(PendingReservation, {
      orderId,
      releaseAt: () => 'now()',
    });
  }

  @Interval(5000)
  async releaseOverdue(): Promise<void> {
    while (await this.releaseNext());
  }

  private releaseNext(): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const overdue = await manager.findOne(PendingReservation, {
        where: { releaseAt: Raw((column) => `${column} <= now()`) },
        order: { releaseAt: 'ASC' },
        lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
      });
      if (!overdue) return false;

      await this.inventory.release(overdue.orderId);
      await manager.delete(PendingReservation, { orderId: overdue.orderId });
      return true;
    });
  }
}
