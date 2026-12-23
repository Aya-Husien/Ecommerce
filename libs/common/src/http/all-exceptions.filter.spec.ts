import {
  type ArgumentsHost,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { AppException } from './app.exception.js';

describe('AllExceptionsFilter', () => {
  const response = {};
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ id: 'req-123' }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  let reply: ReturnType<typeof vi.fn>;
  let filter: AllExceptionsFilter;

  beforeEach(() => {
    reply = vi.fn();
    filter = new AllExceptionsFilter({
      httpAdapter: { reply },
    } as unknown as HttpAdapterHost);
  });

  it('formats a built-in HttpException', () => {
    filter.catch(new NotFoundException('Product not found'), host);

    expect(reply).toHaveBeenCalledWith(
      response,
      {
        error: {
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Product not found',
          details: [],
          requestId: 'req-123',
        },
      },
      404,
    );
  });

  it('keeps the code and details of an AppException', () => {
    const exception = new AppException(
      HttpStatus.CONFLICT,
      'EMAIL_TAKEN',
      'Email is already registered',
      [{ field: 'email', message: 'already used' }],
    );

    filter.catch(exception, host);

    expect(reply).toHaveBeenCalledWith(
      response,
      {
        error: {
          statusCode: 409,
          code: 'EMAIL_TAKEN',
          message: 'Email is already registered',
          details: [{ field: 'email', message: 'already used' }],
          requestId: 'req-123',
        },
      },
      409,
    );
  });

  it('answers a duplicate that no service handled with a general 409', () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const driverError = Object.assign(
      new Error('duplicate key value violates unique constraint "uq_name"'),
      { code: '23505', detail: 'Key (name)=(private value) already exists.' },
    );

    filter.catch(
      new QueryFailedError('INSERT ...', ['private value'], driverError),
      host,
    );

    expect(reply).toHaveBeenCalledWith(
      response,
      {
        error: {
          statusCode: 409,
          code: 'ALREADY_EXISTS',
          message: 'This resource already exists',
          details: [],
          requestId: 'req-123',
        },
      },
      409,
    );
    expect(logSpy).toHaveBeenCalledOnce();
    expect(logSpy.mock.calls[0][0]).toContain('uq_name');
    expect(logSpy.mock.calls[0][0]).not.toContain('private value');
    logSpy.mockRestore();
  });

  it('hides the details of an unexpected error and logs it', () => {
    const logSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    filter.catch(new Error('password=secret'), host);

    expect(reply).toHaveBeenCalledWith(
      response,
      {
        error: {
          statusCode: 500,
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
          details: [],
          requestId: 'req-123',
        },
      },
      500,
    );
    expect(logSpy).toHaveBeenCalledOnce();
    logSpy.mockRestore();
  });
});
