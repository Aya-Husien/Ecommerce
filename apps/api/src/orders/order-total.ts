export interface PricedLine {
  unitPrice: string;
  quantity: number;
}

export function totalOf(lines: PricedLine[]): string {
  const cents = lines.reduce(
    (sum, line) => sum + toCents(line.unitPrice) * BigInt(line.quantity),
    0n,
  );
  const digits = cents.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function toCents(amount: string): bigint {
  const [whole, decimals = ''] = amount.split('.');
  return BigInt(whole + decimals.padEnd(2, '0'));
}
