import type { CursorMeta } from './api-response.types.js';

export class CursorResult<T> {
  readonly meta: CursorMeta;

  constructor(
    readonly items: T[],
    limit: number,
    nextCursor: string | null,
  ) {
    this.meta = { limit, nextCursor };
  }

  static fromRows<T extends { id: string }>(
    rows: T[],
    limit: number,
  ): CursorResult<T> {
    const items = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    return new CursorResult(items, limit, hasMore ? items[limit - 1].id : null);
  }

  map<U>(convert: (item: T) => U): CursorResult<U> {
    const { limit, nextCursor } = this.meta;
    return new CursorResult(this.items.map(convert), limit, nextCursor);
  }
}
