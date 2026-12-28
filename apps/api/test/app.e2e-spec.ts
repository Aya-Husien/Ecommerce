import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('GET /api/v1 wraps the result in data', () => {
    return request(app.getHttpServer())
      .get('/api/v1')
      .expect(200)
      .expect({ data: 'Hello World!' });
  });

  it('GET /api/v1/status returns the status', () => {
    return request(app.getHttpServer()).get('/api/v1/status').expect(200);
  });

  it('GET / without the prefix returns 404', () => {
    return request(app.getHttpServer()).get('/').expect(404);
  });

  it('an unknown route returns the standard error shape', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .expect(404);

    expect(res.body).toEqual({
      error: {
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Cannot GET /api/v1/does-not-exist',
        details: [],
        requestId: expect.any(String),
      },
    });
  });

  it.each(['/api/v1/status', '/api/v1/does-not-exist'])(
    'sends the security headers on %s',
    async (path) => {
      const { headers } = await request(app.getHttpServer()).get(path);

      expect(headers).toMatchObject({
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'SAMEORIGIN',
        'cross-origin-resource-policy': 'same-origin',
        'strict-transport-security': expect.stringContaining('max-age='),
      });
      expect(headers['content-security-policy']).toContain("script-src 'self'");
      expect(headers['content-security-policy']).not.toContain(
        'upgrade-insecure-requests',
      );
      expect(headers).not.toHaveProperty('x-powered-by');
    },
  );

  it('returns a generated X-Request-Id on every response', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/status');

    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reuses the caller X-Request-Id and puts it in the error body', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .set('X-Request-Id', 'trace-from-client');

    expect(res.headers['x-request-id']).toBe('trace-from-client');
    expect(res.body.error.requestId).toBe('trace-from-client');
  });

  afterEach(async () => {
    await app.close();
  });
});
