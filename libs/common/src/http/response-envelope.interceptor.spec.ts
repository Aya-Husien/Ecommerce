import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { CursorResult } from './cursor-result.js';
import { PaginatedResult } from './paginated-result.js';
import { ResponseEnvelopeInterceptor } from './response-envelope.interceptor.js';
import { SkipEnvelope } from './skip-envelope.decorator.js';

class WrappedController {
  handler() {}
}

@SkipEnvelope()
class SkippedController {
  handler() {}
}

describe('ResponseEnvelopeInterceptor', () => {
  const interceptor = new ResponseEnvelopeInterceptor(new Reflector());

  function httpContext(controller: new () => { handler(): void }) {
    return {
      getType: () => 'http',
      getHandler: () => controller.prototype.handler,
      getClass: () => controller,
    } as unknown as ExecutionContext;
  }

  function run(
    result: unknown,
    controller: new () => { handler(): void } = WrappedController,
  ): Promise<unknown> {
    const next: CallHandler = { handle: () => of(result) };
    return lastValueFrom(interceptor.intercept(httpContext(controller), next));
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

  it('puts the next cursor in meta', async () => {
    const page = new CursorResult([{ id: 1 }], 20, 'next');

    await expect(run(page)).resolves.toEqual({
      data: [{ id: 1 }],
      meta: { limit: 20, nextCursor: 'next' },
    });
  });

  it('leaves the result as it is when the controller uses @SkipEnvelope()', async () => {
    await expect(run({ status: 'ok' }, SkippedController)).resolves.toEqual({
      status: 'ok',
    });
  });
});
