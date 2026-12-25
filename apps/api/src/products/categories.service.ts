import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { throwIfDuplicate } from '@app/common';
import { Category } from './category.entity.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
  ) {}

  async create(dto: CreateCategoryDto): Promise<Category> {
    try {
      const { identifiers } = await this.categories.insert({
        name: dto.name,
        slug: dto.slug,
      });
      return await this.categories.findOneByOrFail({ id: identifiers[0].id });
    } catch (error) {
      throwIfDuplicate(
        error,
        'CATEGORY_SLUG_TAKEN',
        'A category with this slug already exists',
      );
      throw error;
    }
  }

  list(): Promise<Category[]> {
    return this.categories.find({ order: { name: 'ASC', id: 'ASC' } });
  }

  exists(id: string): Promise<boolean> {
    return this.categories.existsBy({ id });
  }
}
