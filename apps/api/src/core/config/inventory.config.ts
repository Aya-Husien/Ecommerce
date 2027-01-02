import { registerAs } from '@nestjs/config';

export default registerAs('inventory', () => ({
  url: process.env.INVENTORY_URL ?? 'localhost:9090',
}));
