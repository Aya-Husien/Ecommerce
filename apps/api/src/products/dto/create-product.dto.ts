import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';

export class CreateProductDto {
  @ApiProperty({ type: String, example: 'Wireless Mouse' })
  @IsString()
  @Length(1, 200)
  name: string;

  @ApiProperty({ type: String, maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  description: string;

  @ApiProperty({ type: String, example: '19.99' })
  @Matches(/^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,2})?$/, {
    message: 'price must be a positive amount in a string, such as "19.99"',
  })
  price: string;

  @ApiProperty({ type: String, format: 'uuid' })
  @IsUUID()
  categoryId: string;
}

export class CreateProductFormDto extends CreateProductDto {
  @ApiProperty({ type: 'string', format: 'binary', required: false })
  image?: unknown;
}
