import { resolve } from 'node:path';
import type { ConfigType } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import storageConfig from '../config/storage.config.js';
import { UPLOADS_URL } from './local-storage.service.js';

export function serveUploads(app: NestExpressApplication): void {
  const config = app.get<ConfigType<typeof storageConfig>>(storageConfig.KEY);

  app.useStaticAssets(resolve(config.uploadsDir), {
    prefix: UPLOADS_URL,
    index: false,
    redirect: false,
    setHeaders: (res) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });
}
