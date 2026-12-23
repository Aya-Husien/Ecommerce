import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ type: String, example: 'Test User' })
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({ type: String, example: 'user@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ type: String, minLength: 8, maxLength: 128 })
  @IsString()
  @Length(8, 128)
  password: string;
}
