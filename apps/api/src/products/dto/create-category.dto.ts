import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ type: String, example: 'Home Appliances' })
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({ type: String, example: 'home-appliances' })
  @Length(1, 100)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'slug must look like "home-appliances"',
  })
  slug: string;
}
