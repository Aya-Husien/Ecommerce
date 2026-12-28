import { ApiProperty } from '@nestjs/swagger';
import type { OrderStatusChange } from '../order-status-change.entity.js';
import { OrderStatus } from '../order.entity.js';

export class ChangedByResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string;

  @ApiProperty({ type: String })
  name: string;
}

export class OrderStatusChangeResponseDto {
  @ApiProperty({ enum: OrderStatus })
  fromStatus: OrderStatus;

  @ApiProperty({ enum: OrderStatus })
  toStatus: OrderStatus;

  @ApiProperty({ type: ChangedByResponseDto })
  changedBy: ChangedByResponseDto;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  static from(
    this: void,
    change: OrderStatusChange,
  ): OrderStatusChangeResponseDto {
    return {
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      changedBy: { id: change.changedBy.id, name: change.changedBy.name },
      createdAt: change.createdAt,
    };
  }
}
