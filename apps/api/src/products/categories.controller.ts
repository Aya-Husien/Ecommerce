import { Body, Controller, Get, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiDataResponse } from '../core/swagger/api-data-response.decorator.js';
import { UserRole } from '../users/user.entity.js';
import { CategoriesService } from './categories.service.js';
import { CategoryResponseDto } from './dto/category-response.dto.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Roles(UserRole.Admin)
  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add a category (admin only)' })
  @ApiDataResponse(CategoryResponseDto, HttpStatus.CREATED)
  async create(@Body() dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    return CategoryResponseDto.from(await this.categories.create(dto));
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'List every category' })
  @ApiDataResponse(CategoryResponseDto, HttpStatus.OK, { isArray: true })
  async list(): Promise<CategoryResponseDto[]> {
    return (await this.categories.list()).map(CategoryResponseDto.from);
  }
}
