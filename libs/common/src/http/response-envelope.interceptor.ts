import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { PaginatedResult } from './paginated-result.js';

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }
    return next.handle().pipe(map((result: unknown) => this.wrap(result)));
  }

  private wrap(result: unknown): unknown {
    if (result instanceof StreamableFile) {
      return result;
    }
    if (result instanceof PaginatedResult) {
      return { data: result.items, meta: result.meta };
    }
    return { data: result ?? null };
  }
}
