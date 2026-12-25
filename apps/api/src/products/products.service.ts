import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AppException,
  PaginatedResult,
  throwIfMissingReference,
} from '@app/common';
import { CategoriesService } from './categories.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { ListProductsQueryDto } from './dto/list-products-query.dto.js';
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
  ) {}

  async create(dto: CreateProductDto): Promise<Product> {
    if (!(await this.categories.exists(dto.categoryId))) {
      throw new AppException(HttpStatus.BAD_REQUEST, ...CATEGORY_NOT_FOUND);
    }

    try {
      const { identifiers } = await this.products.insert({
        name: dto.name,
        description: dto.description,
        price: dto.price,
        categoryId: dto.categoryId,
      });
      return await this.findById(identifiers[0].id);
    } catch (error) {
      throwIfMissingReference(error, ...CATEGORY_NOT_FOUND);
      throw error;
    }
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
}
