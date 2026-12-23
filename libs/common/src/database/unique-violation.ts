import { HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AppException } from '../http/app.exception.js';

const POSTGRES_UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown): error is QueryFailedError {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === POSTGRES_UNIQUE_VIOLATION
  );
}

/** Does nothing for any other error, so the caller must rethrow it. */
export function throwIfDuplicate(
  error: unknown,
  code: string,
  message: string,
): void {
  if (isUniqueViolation(error)) {
    throw new AppException(HttpStatus.CONFLICT, code, message);
  }
}
