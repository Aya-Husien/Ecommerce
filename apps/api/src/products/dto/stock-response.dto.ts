import { ApiProperty } from '@nestjs/swagger';

export class StockResponseDto {
  @ApiProperty({ type: 'integer' })
  available: number;
}
