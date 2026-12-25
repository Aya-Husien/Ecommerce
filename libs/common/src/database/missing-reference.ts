import { HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AppException } from '../http/app.exception.js';

const POSTGRES_FOREIGN_KEY_VIOLATION = '23503';

export function throwIfMissingReference(
  error: unknown,
  code: string,
  message: string,
): void {
  if (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code ===
      POSTGRES_FOREIGN_KEY_VIOLATION
  ) {
    throw new AppException(HttpStatus.BAD_REQUEST, code, message);
  }
}
