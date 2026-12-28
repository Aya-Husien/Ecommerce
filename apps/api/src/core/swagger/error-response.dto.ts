import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ApiErrorResponse, ErrorDetail } from '@app/common';

class ErrorDetailDto implements ErrorDetail {
  @ApiPropertyOptional({ type: String, example: 'email' })
  field?: string;

  @ApiProperty({ type: String, example: 'email must be an email' })
  message: string;
}

class ErrorDto {
  @ApiProperty({ type: Number, example: 400 })
  statusCode: number;

  @ApiProperty({ type: String, example: 'VALIDATION_FAILED' })
  code: string;

  @ApiProperty({ type: String })
  message: string;

  @ApiProperty({ type: [ErrorDetailDto] })
  details: ErrorDetailDto[];

  @ApiPropertyOptional({ type: String })
  requestId?: string;
}

export class ErrorResponseDto implements ApiErrorResponse {
  @ApiProperty({ type: ErrorDto })
  error: ErrorDto;
}
