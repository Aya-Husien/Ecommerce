import { ApiProperty } from '@nestjs/swagger';
import { ProductResponseDto } from './product-response.dto.js';

export class ProductDetailsResponseDto extends ProductResponseDto {
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Null when the inventory service does not answer',
  })
  available: number | null;

  static withStock(
    this: void,
    product: ProductResponseDto,
    available: number | null,
  ): ProductDetailsResponseDto {
    return Object.assign(new ProductDetailsResponseDto(), product, {
      available,
    });
  }
}
