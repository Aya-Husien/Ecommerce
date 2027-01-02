import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  type FindOptionsWhere,
  LessThan,
  Repository,
} from 'typeorm';
import { AppException, CursorResult, type ErrorDetail } from '@app/common';
import type { AuthenticatedUser } from '../auth/current-user.decorator.js';
import { ProductsService } from '../products/products.service.js';
import { UserRole } from '../users/user.entity.js';
import type {
  CreateOrderDto,
  CreateOrderItemDto,
} from './dto/create-order.dto.js';
import type { ListOrdersQueryDto } from './dto/list-orders-query.dto.js';
import { OrderItem } from './order-item.entity.js';
import { OrderStatusChange } from './order-status-change.entity.js';
import { totalOf } from './order-total.js';
import { canChange } from './order-transitions.js';
import { Order, OrderStatus } from './order.entity.js';
import { ReservationsService } from './reservations.service.js';

type PricedItem = Pick<
  OrderItem,
  'productId' | 'productName' | 'unitPrice' | 'quantity'
>;

@Injectable()
export class OrdersService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderStatusChange)
    private readonly statusChanges: Repository<OrderStatusChange>,
    private readonly products: ProductsService,
    private readonly reservations: ReservationsService,
  ) {}

  async create(
    userId: string,
    dto: CreateOrderDto,
    key?: string,
  ): Promise<Order> {
    if (!key) return this.place(userId, dto);

    const earlier = await this.findByKey(userId, key, dto);
    if (earlier) return earlier;
    try {
      return await this.place(userId, dto, key);
    } catch (error) {
      const winner = await this.findByKey(userId, key, dto);
      if (winner) return winner;
      throw error;
    }
  }

  findOneFor(user: AuthenticatedUser, id: string): Promise<Order> {
    return this.findOne({ id, ...ownedBy(user) });
  }

  async listFor(
    user: AuthenticatedUser,
    { cursor, limit }: ListOrdersQueryDto,
  ): Promise<CursorResult<Order>> {
    const rows = await this.orders.find({
      where: { ...ownedBy(user), ...(cursor && { id: LessThan(cursor) }) },
      order: { id: 'DESC' },
      take: limit + 1,
    });
    return CursorResult.fromRows(rows, limit);
  }

  async changeStatus(
    adminId: string,
    id: string,
    status: OrderStatus,
  ): Promise<Order> {
    const { status: oldStatus } = await this.findOne({ id });
    if (!canChange(oldStatus, status)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_CHANGE',
        `An order cannot go from ${oldStatus} to ${status}`,
      );
    }

    await this.dataSource.transaction(async (manager) => {
      const { affected } = await manager.update(
        Order,
        { id, status: oldStatus },
        { status },
      );
      if (affected !== 1) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'ORDER_STATUS_CHANGED',
          'Someone else just changed this order, load it again',
        );
      }
      await manager.insert(OrderStatusChange, {
        orderId: id,
        fromStatus: oldStatus,
        toStatus: status,
        changedById: adminId,
      });
      if (status === OrderStatus.Cancelled) {
        await this.reservations.scheduleRelease(manager, id);
      }
    });
    return this.findOne({ id });
  }

  async statusHistory(id: string): Promise<OrderStatusChange[]> {
    if (!(await this.orders.existsBy({ id }))) throw orderNotFound();

    return this.statusChanges.find({
      where: { orderId: id },
      relations: { changedBy: true },
      select: {
        id: true,
        fromStatus: true,
        toStatus: true,
        createdAt: true,
        changedBy: { id: true, name: true },
      },
      order: { id: 'ASC' },
    });
  }

  private async place(
    userId: string,
    dto: CreateOrderDto,
    key?: string,
  ): Promise<Order> {
    const items = await this.priceItems(dto.items);
    const id = await this.reserve(items);
    await this.save(id, userId, items, key);
    return this.findOne({ id });
  }

  private async findByKey(
    userId: string,
    idempotencyKey: string,
    dto: CreateOrderDto,
  ): Promise<Order | null> {
    const order = await this.orders.findOne({
      where: { userId, idempotencyKey },
      relations: { items: true },
      order: { items: { productId: 'ASC' } },
    });
    if (order && !hasSameItems(order, dto)) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for an order with other items',
      );
    }
    return order;
  }

  private async priceItems(items: CreateOrderItemDto[]): Promise<PricedItem[]> {
    const found = await this.products.findByIds(
      items.map((item) => item.productId),
    );
    const products = new Map(found.map((product) => [product.id, product]));

    const priced: PricedItem[] = [];
    const missing: ErrorDetail[] = [];
    for (const [index, { productId, quantity }] of items.entries()) {
      const product = products.get(productId);
      if (product) {
        const { name: productName, price: unitPrice } = product;
        priced.push({ productId, productName, unitPrice, quantity });
      } else {
        missing.push({
          field: `items.${index}.productId`,
          message: 'This product does not exist',
        });
      }
    }
    if (missing.length > 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'PRODUCT_NOT_FOUND',
        'Some products do not exist',
        missing,
      );
    }

    return priced;
  }

  private async reserve(items: PricedItem[]): Promise<string> {
    const { orderId, insufficient } = await this.reservations.reserve(
      items.map(({ productId, quantity }) => ({ productId, quantity })),
    );
    if (insufficient.length > 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INSUFFICIENT_STOCK',
        'Some products do not have enough stock',
        insufficient.map(({ productId, available }) => ({
          field: `items.${items.findIndex((item) => item.productId === productId)}.quantity`,
          message: `Only ${available} available`,
        })),
      );
    }
    return orderId;
  }

  private save(
    orderId: string,
    userId: string,
    items: PricedItem[],
    idempotencyKey?: string,
  ): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await this.reservations.complete(manager, orderId);
      await manager.insert(Order, {
        id: orderId,
        userId,
        total: totalOf(items),
        idempotencyKey,
      });
      await manager.insert(
        OrderItem,
        items.map((item) => ({ ...item, orderId })),
      );
    });
  }

  private async findOne(where: FindOptionsWhere<Order>): Promise<Order> {
    const order = await this.orders.findOne({
      where,
      relations: { items: true },
      order: { items: { productId: 'ASC' } },
    });
    if (!order) throw orderNotFound();
    return order;
  }
}

function ownedBy(user: AuthenticatedUser): FindOptionsWhere<Order> {
  return user.role === UserRole.Admin ? {} : { userId: user.id };
}

function hasSameItems(order: Order, dto: CreateOrderDto): boolean {
  const quantities = new Map(
    dto.items.map(({ productId, quantity }) => [productId, quantity]),
  );
  return (
    order.items.length === quantities.size &&
    order.items.every(
      (item) => quantities.get(item.productId) === item.quantity,
    )
  );
}

function orderNotFound(): AppException {
  return new AppException(
    HttpStatus.NOT_FOUND,
    'ORDER_NOT_FOUND',
    'This order does not exist',
  );
}
