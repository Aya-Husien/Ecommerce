import { canChange } from './order-transitions.js';
import { OrderStatus } from './order.entity.js';

describe('canChange', () => {
  it('allows these five changes and no other', () => {
    const statuses = Object.values(OrderStatus);
    const allowed = statuses.flatMap((from) =>
      statuses
        .filter((to) => canChange(from, to))
        .map((to) => `${from} -> ${to}`),
    );

    expect(allowed).toEqual([
      'pending -> confirmed',
      'pending -> cancelled',
      'confirmed -> shipped',
      'confirmed -> cancelled',
      'shipped -> delivered',
    ]);
  });
});
