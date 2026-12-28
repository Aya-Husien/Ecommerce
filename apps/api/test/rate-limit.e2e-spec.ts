import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { User } from './../src/users/user.entity.js';

describe('Rate limit (e2e)', () => {
  let app: NestExpressApplication;
  let users: Repository<User>;

  const password = 'correct-password';
  const email = 'user@example.com';
  const otherEmail = 'other@example.com';

  const post = (path: string, body: object, ip = '203.0.113.1') =>
    request(app.getHttpServer())
      .post(`/api/v1/auth/${path}`)
      .set('X-Forwarded-For', ip)
      .send(body);
  const useUpAttempts = async () => {
    for (let attempt = 1; attempt <= 5; attempt++) {
      await post('login', { email, password: 'wrong' }).expect(401);
    }
  };

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', true);
    configureApp(app);
    await app.init();

    users = app.get(DataSource).getRepository(User);
    await users.clear({ cascade: true });
    await post('register', { name: 'User', email, password }).expect(201);
  });

  afterEach(async () => {
    await users.clear({ cascade: true });
    await app.close();
  });

  it('refuses the sixth login, even with the correct password', async () => {
    await useUpAttempts();

    const res = await post('login', { email, password }).expect(429);

    expect(res.body.error).toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_ATTEMPTS',
      details: [],
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(14 * 60);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
  });

  it('counts the same email in any case', async () => {
    await useUpAttempts();

    await post('login', { email: email.toUpperCase(), password }).expect(429);
  });

  it('leaves other accounts and other addresses alone', async () => {
    await post('register', { name: 'Other', email: otherEmail, password });
    await useUpAttempts();

    await post('login', { email: otherEmail, password }).expect(200);
    await post('login', { email, password }, '203.0.113.2').expect(200);
  });

  it('refuses an address that tries many accounts', async () => {
    for (let attempt = 1; attempt <= 30; attempt++) {
      await post('login', { email: `user${attempt}@example.com` }).expect(400);
    }

    await post('login', { email, password }).expect(429);
    await post('login', { email, password }, '203.0.113.2').expect(200);
  });

  it('limits change-password per user, from any address', async () => {
    const res = await post('login', { email, password }).expect(200);
    const changePassword = (currentPassword: string, ip: string) =>
      post(
        'change-password',
        { currentPassword, newPassword: 'a-new-password' },
        ip,
      ).set('Authorization', `Bearer ${res.body.data.accessToken}`);

    for (let attempt = 1; attempt <= 5; attempt++) {
      await changePassword('wrong', `203.0.113.${attempt}`).expect(400);
    }

    await changePassword(password, '203.0.113.9').expect(429);
  });

  it('answers 400 when the email is not a string', async () => {
    for (const value of [{ toString: 1 }, ['a'], null]) {
      await post('login', { email: value, password }).expect(400);
    }
  });
});
