import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ApiErrorResponse } from './api-response.types.js';
import { AppException } from './app.exception.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<{ id?: unknown }>();
    const response: unknown = ctx.getResponse();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body = this.toErrorResponse(exception, status);
    if (typeof request.id === 'string') {
      body.error.requestId = request.id;
    }
    httpAdapter.reply(response, body, status);
  }

  private toErrorResponse(
    exception: unknown,
    status: number,
  ): ApiErrorResponse {
    if (exception instanceof AppException) {
      return {
        error: {
          statusCode: status,
          code: exception.code,
          message: exception.message,
          details: exception.details,
        },
      };
    }

    if (exception instanceof HttpException && status < 500) {
      return {
        error: {
          statusCode: status,
          code: HttpStatus[status] ?? 'HTTP_ERROR',
          message: this.messageOf(exception),
          details: [],
        },
      };
    }

    return {
      error: {
        statusCode: status,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
        details: [],
      },
    };
  }

  private messageOf(exception: HttpException): string {
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return response;
    }
    const { message } = response as { message?: unknown };
    if (Array.isArray(message)) {
      return message.join(', ');
    }
    return typeof message === 'string' ? message : exception.message;
  }
}
