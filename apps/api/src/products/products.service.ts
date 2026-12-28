import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  AppException,
  PaginatedResult,
  throwIfMissingReference,
} from '@app/common';
import { StorageService } from '../core/storage/storage.service.js';
import { CategoriesService } from './categories.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import { extensionOf, type ProductImage } from './product-image.js';
import { PRODUCT_SORTS } from './product-sort.js';
import { Product } from './product.entity.js';

const CATEGORY_NOT_FOUND = [
  'CATEGORY_NOT_FOUND',
  'This category does not exist',
] as const;

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly categories: CategoriesService,
    private readonly storage: StorageService,
  ) {}

  async create(dto: CreateProductDto, image?: ProductImage): Promise<Product> {
    await this.assertCategoryExists(dto.categoryId);

    const id = await this.withSavedImage(image, async (imageKey) => {
      const { identifiers } = await this.products.insert({
        name: dto.name,
        description: dto.description,
        price: dto.price,
        categoryId: dto.categoryId,
        imageKey,
      });
      return identifiers[0].id as string;
    });
    return this.findById(id);
  }

  async update(
    id: string,
    dto: UpdateProductDto,
    image?: ProductImage,
  ): Promise<Product> {
    const { name, description, price, categoryId } = dto;
    const changes = { name, description, price, categoryId };
    if (!image && Object.values(changes).every((v) => v === undefined)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'NOTHING_TO_UPDATE',
        'Send at least one field to change',
      );
    }

    const { imageKey: oldImageKey } = await this.findById(id);
    if (categoryId !== undefined) {
      await this.assertCategoryExists(categoryId);
    }

    await this.withSavedImage(image, (imageKey) =>
      this.products.update({ id }, { ...changes, imageKey }),
    );
    if (image && oldImageKey) {
      await this.deleteUnusedImage(oldImageKey);
    }
    return this.findById(id);
  }

  async removeImage(id: string): Promise<void> {
    const { imageKey } = await this.findById(id);
    if (!imageKey) return;

    await this.products.update({ id }, { imageKey: null });
    await this.deleteUnusedImage(imageKey);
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

  findByIds(ids: string[]): Promise<Product[]> {
    return this.products.findBy({ id: In(ids) });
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

  private async assertCategoryExists(id: string): Promise<void> {
    if (!(await this.categories.exists(id))) {
      throw new AppException(HttpStatus.BAD_REQUEST, ...CATEGORY_NOT_FOUND);
    }
  }

  private async withSavedImage<T>(
    image: ProductImage | undefined,
    saveProduct: (imageKey?: string) => Promise<T>,
  ): Promise<T> {
    const imageKey = image && (await this.saveImage(image));
    try {
      return await saveProduct(imageKey);
    } catch (error) {
      if (imageKey) await this.deleteUnusedImage(imageKey);
      throwIfMissingReference(error, ...CATEGORY_NOT_FOUND);
      throw error;
    }
  }

  private async saveImage(image: ProductImage): Promise<string> {
    const key = `products/${randomUUID()}.${extensionOf(image)}`;
    await this.storage.save(key, image.buffer);
    return key;
  }

  private async deleteUnusedImage(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (error) {
      this.logger.warn(`Could not delete the image ${key}: ${String(error)}`);
    }
  }
}
