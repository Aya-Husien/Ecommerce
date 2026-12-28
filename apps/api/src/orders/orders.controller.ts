import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiDataResponse } from '../core/swagger/api-data-response.decorator.js';
import { UserRole } from '../users/user.entity.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { OrderResponseDto } from './dto/order-response.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Roles(UserRole.Customer)
  @Post()
  @ApiOperation({ summary: 'Place an order (customer only)' })
  @ApiDataResponse(OrderResponseDto, HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
  ): Promise<OrderResponseDto> {
    return OrderResponseDto.from(await this.orders.create(user.id, dto));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one of your orders, or any order as an admin' })
  @ApiDataResponse(OrderResponseDto)
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrderResponseDto> {
    return OrderResponseDto.from(await this.orders.findOneFor(user, id));
  }
}
