import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { PaginatedResult } from './paginated-result.js';
import { ResponseEnvelopeInterceptor } from './response-envelope.interceptor.js';

describe('ResponseEnvelopeInterceptor', () => {
  const interceptor = new ResponseEnvelopeInterceptor();
  const httpContext = {
    getType: () => 'http',
  } as unknown as ExecutionContext;

  function run(result: unknown): Promise<unknown> {
    const next: CallHandler = { handle: () => of(result) };
    return lastValueFrom(interceptor.intercept(httpContext, next));
  }

  it('wraps a value in data', async () => {
    await expect(run({ id: 1 })).resolves.toEqual({ data: { id: 1 } });
  });

  it('wraps undefined as null', async () => {
    await expect(run(undefined)).resolves.toEqual({ data: null });
  });

  it('puts pagination info in meta', async () => {
    const page = new PaginatedResult([{ id: 1 }], 45, 2, 20);

    await expect(run(page)).resolves.toEqual({
      data: [{ id: 1 }],
      meta: { page: 2, limit: 20, total: 45, totalPages: 3 },
    });
  });
});
