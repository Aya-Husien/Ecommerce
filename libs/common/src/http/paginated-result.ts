import type { PaginationMeta } from './api-response.types.js';

export class PaginatedResult<T> {
  readonly meta: PaginationMeta;

  constructor(
    readonly items: T[],
    total: number,
    page: number,
    limit: number,
  ) {
    this.meta = { page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  map<U>(convert: (item: T) => U): PaginatedResult<U> {
    const { total, page, limit } = this.meta;
    return new PaginatedResult(this.items.map(convert), total, page, limit);
  }
}
