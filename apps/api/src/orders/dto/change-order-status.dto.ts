import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { OrderStatus } from '../order.entity.js';

export class ChangeOrderStatusDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.Confirmed })
  @IsEnum(OrderStatus)
  status: OrderStatus;
}
