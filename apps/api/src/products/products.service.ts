import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AppException,
  PaginatedResult,
  throwIfMissingReference,
} from '@app/common';
import { StorageService } from '../core/storage/storage.service.js';
import { CategoriesService } from './categories.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { extensionOf, type ProductImage } from './product-image.js';
import { PRODUCT_SORTS } from './product-sort.js';
import { Product } from './product.entity.js';

const CATEGORY_NOT_FOUND = [
  'CATEGORY_NOT_FOUND',
  'This category does not exist',
] as const;

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly categories: CategoriesService,
    private readonly storage: StorageService,
  ) {}

  async create(dto: CreateProductDto, image?: ProductImage): Promise<Product> {
    if (!(await this.categories.exists(dto.categoryId))) {
      throw new AppException(HttpStatus.BAD_REQUEST, ...CATEGORY_NOT_FOUND);
    }

    const imageKey = image ? await this.saveImage(image) : null;
    const id = await this.insert(dto, imageKey);
    return this.findById(id);
  }

  async list(query: ListProductsQueryDto): Promise<PaginatedResult<Product>> {
    const { category, sort, page, limit } = query;
    const [items, total] = await this.products.findAndCount({
      where: category === undefined ? {} : { category: { slug: category } },
      relations: { category: true },
      order: PRODUCT_SORTS[sort],
      skip: (page - 1) * limit,
      take: limit,
    });
    return new PaginatedResult(items, total, page, limit);
  }

  async findById(id: string): Promise<Product> {
    const product = await this.products.findOne({
      where: { id },
      relations: { category: true },
    });
    if (!product) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'PRODUCT_NOT_FOUND',
        'This product does not exist',
      );
    }
    return product;
  }

  private async insert(
    dto: CreateProductDto,
    imageKey: string | null,
  ): Promise<string> {
    try {
      const { identifiers } = await this.products.insert({
        name: dto.name,
        description: dto.description,
        price: dto.price,
        categoryId: dto.categoryId,
        imageKey,
      });
      return identifiers[0].id;
    } catch (error) {
      if (imageKey) await this.storage.delete(imageKey);
      throwIfMissingReference(error, ...CATEGORY_NOT_FOUND);
      throw error;
    }
  }

  private async saveImage(image: ProductImage): Promise<string> {
    const key = `products/${randomUUID()}.${extensionOf(image)}`;
    await this.storage.save(key, image.buffer);
    return key;
  }
}
