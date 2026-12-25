import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResult } from '@app/common';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiDataResponse } from '../core/swagger/api-data-response.decorator.js';
import { ApiPaginatedResponse } from '../core/swagger/api-paginated-response.decorator.js';
import { UserRole } from '../users/user.entity.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { ProductResponseDto } from './dto/product-response.dto.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Roles(UserRole.Admin)
  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add a product (admin only)' })
  @ApiDataResponse(ProductResponseDto, HttpStatus.CREATED)
  async create(@Body() dto: CreateProductDto): Promise<ProductResponseDto> {
    return ProductResponseDto.from(await this.products.create(dto));
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'List products with filter, sort and pages' })
  @ApiPaginatedResponse(ProductResponseDto)
  async list(
    @Query() query: ListProductsQueryDto,
  ): Promise<PaginatedResult<ProductResponseDto>> {
    return (await this.products.list(query)).map(ProductResponseDto.from);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get one product' })
  @ApiDataResponse(ProductResponseDto)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductResponseDto> {
    return ProductResponseDto.from(await this.products.findById(id));
  }
}
