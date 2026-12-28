import { totalOf } from './order-total.js';

describe('totalOf', () => {
  it.each([
    [[{ unitPrice: '19.99', quantity: 3 }], '59.97'],
    [
      [
        { unitPrice: '0.10', quantity: 1 },
        { unitPrice: '0.20', quantity: 1 },
      ],
      '0.30',
    ],
    [[{ unitPrice: '0.01', quantity: 1 }], '0.01'],
    [[{ unitPrice: '5', quantity: 2 }], '10.00'],
    [[{ unitPrice: '1.5', quantity: 1 }], '1.50'],
    [[{ unitPrice: '9999999999.99', quantity: 1000 }], '9999999999990.00'],
    [[], '0.00'],
  ])('adds up %j to %s', (lines, expected) => {
    expect(totalOf(lines)).toBe(expected);
  });
});
