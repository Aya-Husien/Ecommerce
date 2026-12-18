import { HttpException, type HttpStatus } from '@nestjs/common';
import type { ErrorDetail } from './api-response.types.js';

export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message, status);
  }
}
