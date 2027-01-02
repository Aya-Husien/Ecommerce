import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { CursorResult } from '@app/common';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiCursorResponse } from '../core/swagger/api-cursor-response.decorator.js';
import { ApiDataResponse } from '../core/swagger/api-data-response.decorator.js';
import { UserRole } from '../users/user.entity.js';
import { ChangeOrderStatusDto } from './dto/change-order-status.dto.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto.js';
import {
  OrderResponseDto,
  OrderSummaryResponseDto,
} from './dto/order-response.dto.js';
import { OrderStatusChangeResponseDto } from './dto/order-status-change-response.dto.js';
import { IdempotencyKey } from './idempotency-key.decorator.js';
import { OrdersService } from './orders.service.js';

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Roles(UserRole.Customer)
  @Post()
  @ApiOperation({ summary: 'Place an order (customer only)' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Send the same UUID again to retry without a second order',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiDataResponse(OrderResponseDto, HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
    @IdempotencyKey() key?: string,
  ): Promise<OrderResponseDto> {
    return OrderResponseDto.from(await this.orders.create(user.id, dto, key));
  }

  @Get()
  @ApiOperation({
    summary: 'List your orders, or every order as an admin, newest first',
  })
  @ApiCursorResponse(OrderSummaryResponseDto)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListOrdersQueryDto,
  ): Promise<CursorResult<OrderSummaryResponseDto>> {
    const page = await this.orders.listFor(user, query);
    return page.map(OrderSummaryResponseDto.from);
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

  @Roles(UserRole.Admin)
  @Patch(':id/status')
  @ApiOperation({ summary: 'Change the status of an order (admin only)' })
  @ApiDataResponse(OrderResponseDto)
  async changeStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeOrderStatusDto,
  ): Promise<OrderResponseDto> {
    return OrderResponseDto.from(
      await this.orders.changeStatus(admin.id, id, dto.status),
    );
  }

  @Roles(UserRole.Admin)
  @Get(':id/status-history')
  @ApiOperation({
    summary: 'See who changed the status of an order, and when (admin only)',
  })
  @ApiDataResponse(OrderStatusChangeResponseDto, HttpStatus.OK, {
    isArray: true,
  })
  async statusHistory(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrderStatusChangeResponseDto[]> {
    const changes = await this.orders.statusHistory(id);
    return changes.map(OrderStatusChangeResponseDto.from);
  }
}
