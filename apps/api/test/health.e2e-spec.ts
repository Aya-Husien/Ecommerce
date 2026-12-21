import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/health/live answers without the envelope or a version', () => {
    return request(app.getHttpServer())
      .get('/api/health/live')
      .expect(200)
      .expect({ status: 'ok', info: {}, error: {}, details: {} });
  });

  it('GET /api/health/ready reports the database as up', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.info.database.status).toBe('up');
  });

  it('GET /api/health/ready returns 503 when the database is gone', async () => {
    await app.get(DataSource).destroy();

    const res = await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(503);

    expect(res.body.status).toBe('error');
    expect(res.body.error.database.status).toBe('down');
  });

  it('GET /api/health/live stays 200 when the database is gone', async () => {
    await app.get(DataSource).destroy();

    await request(app.getHttpServer()).get('/api/health/live').expect(200);
  });

  it('is not under /api/v1', () => {
    return request(app.getHttpServer()).get('/api/v1/health/live').expect(404);
  });
});
