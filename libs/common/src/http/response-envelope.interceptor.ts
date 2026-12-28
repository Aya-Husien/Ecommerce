import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, type Observable } from 'rxjs';
import { CursorResult } from './cursor-result.js';
import { PaginatedResult } from './paginated-result.js';
import { SKIP_ENVELOPE } from './skip-envelope.decorator.js';

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http' || this.isSkipped(context)) {
      return next.handle();
    }
    return next.handle().pipe(map((result: unknown) => this.wrap(result)));
  }

  private isSkipped(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(SKIP_ENVELOPE, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }

  private wrap(result: unknown): unknown {
    if (result instanceof StreamableFile) {
      return result;
    }
    if (result instanceof PaginatedResult || result instanceof CursorResult) {
      return { data: result.items, meta: result.meta };
    }
    return { data: result ?? null };
  }
}
