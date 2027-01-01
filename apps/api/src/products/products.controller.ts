import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { PaginatedResult } from '@app/common';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { StorageService } from '../core/storage/storage.service.js';
import { ApiDataResponse } from '../core/swagger/api-data-response.decorator.js';
import { ApiPaginatedResponse } from '../core/swagger/api-paginated-response.decorator.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { UserRole } from '../users/user.entity.js';
import {
  CreateProductDto,
  CreateProductFormDto,
} from './dto/create-product.dto.js';
import { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { ProductDetailsResponseDto } from './dto/product-details-response.dto.js';
import { ProductResponseDto } from './dto/product-response.dto.js';
import { SetStockDto } from './dto/set-stock.dto.js';
import { StockResponseDto } from './dto/stock-response.dto.js';
import {
  UpdateProductDto,
  UpdateProductFormDto,
} from './dto/update-product.dto.js';
import {
  type ProductImage,
  ProductImageInterceptor,
  productImagePipe,
} from './product-image.js';
import type { Product } from './product.entity.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly storage: StorageService,
    private readonly inventory: InventoryService,
  ) {}

  @Roles(UserRole.Admin)
  @Post()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Add a product, with an image or without (admin only)',
  })
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: CreateProductFormDto })
  @ApiDataResponse(ProductResponseDto, HttpStatus.CREATED)
  @UseInterceptors(ProductImageInterceptor)
  async create(
    @Body() dto: CreateProductDto,
    @UploadedFile(productImagePipe) image?: ProductImage,
  ): Promise<ProductResponseDto> {
    return this.toResponse(await this.products.create(dto, image));
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'List products with filter, sort and pages' })
  @ApiPaginatedResponse(ProductResponseDto)
  async list(
    @Query() query: ListProductsQueryDto,
  ): Promise<PaginatedResult<ProductResponseDto>> {
    const page = await this.products.list(query);
    return page.map((product) => this.toResponse(product));
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get one product and its stock' })
  @ApiDataResponse(ProductDetailsResponseDto)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductDetailsResponseDto> {
    const product = this.toResponse(await this.products.findById(id));
    const available = await this.inventory.findAvailable(id);
    return ProductDetailsResponseDto.withStock(product, available);
  }

  @Roles(UserRole.Admin)
  @Put(':id/stock')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set the stock of a product (admin only)' })
  @ApiDataResponse(StockResponseDto)
  async setStock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetStockDto,
  ): Promise<StockResponseDto> {
    await this.products.findById(id);
    return {
      available: await this.inventory.setAvailable(id, dto.available),
    };
  }

  @Roles(UserRole.Admin)
  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change a product or its image (admin only)' })
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: UpdateProductFormDto })
  @ApiDataResponse(ProductResponseDto)
  @UseInterceptors(ProductImageInterceptor)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @UploadedFile(productImagePipe) image?: ProductImage,
  ): Promise<ProductResponseDto> {
    return this.toResponse(await this.products.update(id, dto, image));
  }

  @Roles(UserRole.Admin)
  @Delete(':id/image')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete the image of a product (admin only)' })
  @ApiNoContentResponse()
  removeImage(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.products.removeImage(id);
  }

  private toResponse(product: Product): ProductResponseDto {
    const { imageKey } = product;
    return ProductResponseDto.from(
      product,
      imageKey ? this.storage.urlFor(imageKey) : null,
    );
  }
}
