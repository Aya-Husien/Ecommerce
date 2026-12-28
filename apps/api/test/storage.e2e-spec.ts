import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { serveUploads } from './../src/core/storage/serve-uploads.js';
import { StorageService } from './../src/core/storage/storage.service.js';

describe('Storage (e2e)', () => {
  let app: NestExpressApplication;
  let storage: StorageService;
  const key = `tests/${randomUUID()}.png`;

  const get = (path: string) => request(app.getHttpServer()).get(path);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    serveUploads(app);
    await app.init();
    storage = app.get(StorageService);
  });

  afterAll(async () => {
    await storage.delete(key);
    await app.close();
  });

  it('serves a saved file without a token, until it is deleted', async () => {
    const content = Buffer.from('image content');
    await storage.save(key, content);

    const res = await get(storage.urlFor(key)).expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.body).toEqual(content);

    await storage.delete(key);
    await get(storage.urlFor(key)).expect(404);
  });

  it.each(['/uploads', '/uploads/tests', '/uploads/..%2fpackage.json'])(
    'does not expose %s',
    async (path) => {
      const res = await get(path);
      expect([403, 404]).toContain(res.status);
    },
  );
});
