import { ApiProperty } from '@nestjs/swagger';
import type { OrderItem } from '../order-item.entity.js';
import { type Order, OrderStatus } from '../order.entity.js';

export class OrderItemResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  productId: string;

  @ApiProperty({ type: String })
  productName: string;

  @ApiProperty({ type: String, example: '19.99' })
  unitPrice: string;

  @ApiProperty({ type: 'integer' })
  quantity: number;

  static from(this: void, item: OrderItem): OrderItemResponseDto {
    return {
      productId: item.productId,
      productName: item.productName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    };
  }
}

export class OrderSummaryResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, format: 'uuid' })
  userId: string;

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;

  @ApiProperty({ type: String, example: '39.98' })
  total: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  static from(this: void, order: Order): OrderSummaryResponseDto {
    return summaryOf(order);
  }
}

export class OrderResponseDto extends OrderSummaryResponseDto {
  @ApiProperty({ type: [OrderItemResponseDto] })
  items: OrderItemResponseDto[];

  static override from(this: void, order: Order): OrderResponseDto {
    return {
      ...summaryOf(order),
      items: order.items.map(OrderItemResponseDto.from),
    };
  }
}

function summaryOf(order: Order) {
  return {
    id: order.id,
    userId: order.userId,
    status: order.status,
    total: order.total,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}
