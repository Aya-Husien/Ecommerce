import { ApiProperty } from '@nestjs/swagger';
import type { Product } from '../product.entity.js';
import { CategoryResponseDto } from './category-response.dto.js';

export class ProductResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string;

  @ApiProperty({ type: String })
  name: string;

  @ApiProperty({ type: String })
  description: string;

  @ApiProperty({ type: String, example: '19.99' })
  price: string;

  @ApiProperty({ type: CategoryResponseDto })
  category: CategoryResponseDto;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/products/image.jpg',
  })
  imageUrl: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  static from(
    this: void,
    product: Product,
    imageUrl: string | null,
  ): ProductResponseDto {
    return {
      id: product.id,
      name: product.name,
      description: product.description,
      price: product.price,
      category: CategoryResponseDto.from(product.category),
      imageUrl,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}
