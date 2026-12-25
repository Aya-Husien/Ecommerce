import type { FindOptionsOrder } from 'typeorm';
import type { Product } from './product.entity.js';

export const PRODUCT_SORTS = {
  newest: { id: 'DESC' },
  price_asc: { price: 'ASC', id: 'DESC' },
  price_desc: { price: 'DESC', id: 'DESC' },
} as const satisfies Record<string, FindOptionsOrder<Product>>;

export type ProductSort = keyof typeof PRODUCT_SORTS;
