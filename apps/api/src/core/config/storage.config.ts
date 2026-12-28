import { registerAs } from '@nestjs/config';

export default registerAs('storage', () => ({
  uploadsDir: process.env.UPLOADS_DIR ?? 'uploads',
}));
