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

  it('an unknown route returns the standard error shape', () => {
    return request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .expect(404)
      .expect({
        error: {
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Cannot GET /api/v1/does-not-exist',
          details: [],
        },
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
