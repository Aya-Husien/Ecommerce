import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ type: String })
  @IsString()
  @Length(1, 128)
  refreshToken: string;
}
