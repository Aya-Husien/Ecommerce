import { PartialType } from '@nestjs/swagger';
import {
  CreateProductDto,
  CreateProductFormDto,
} from './create-product.dto.js';

export class UpdateProductDto extends PartialType(CreateProductDto, {
  skipNullProperties: false,
}) {}

export class UpdateProductFormDto extends PartialType(CreateProductFormDto) {}
