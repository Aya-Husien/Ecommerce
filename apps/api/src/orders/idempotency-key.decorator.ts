import {
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppException } from '@app/common';

const readHeader = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<Request>().get('Idempotency-Key'),
);

export const IdempotencyKey = () =>
  readHeader(
    new ParseUUIDPipe({
      optional: true,
      exceptionFactory: () =>
        new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_IDEMPOTENCY_KEY',
          'The Idempotency-Key header must be a UUID',
        ),
    }),
  );
