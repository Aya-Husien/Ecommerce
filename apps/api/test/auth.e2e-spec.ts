import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { RefreshToken } from './../src/auth/refresh-token.entity.js';
import { setupSwagger } from './../src/core/swagger/setup-swagger.js';
import { User, UserRole } from './../src/users/user.entity.js';

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let users: Repository<User>;
  let refreshTokens: Repository<RefreshToken>;

  const account = {
    name: 'Test User',
    email: 'user@example.com',
    password: 'correct-password',
  };
  const credentials = { email: account.email, password: account.password };

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/v1/auth/${path}`).send(body);
  const me = (accessToken: string) =>
    request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
  const login = async (): Promise<Tokens> =>
    (await post('login', credentials).expect(200)).body.data;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: () => ({ isBlocked: false }) })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();

    const dataSource = app.get(DataSource);
    users = dataSource.getRepository(User);
    refreshTokens = dataSource.getRepository(RefreshToken);
  });

  beforeEach(async () => {
    await users.clear({ cascade: true });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('register', () => {
    it('creates a customer and never returns the password', async () => {
      const res = await post('register', account).expect(201);

      expect(res.body.data).toEqual({
        id: expect.any(String),
        name: account.name,
        email: account.email,
        role: UserRole.Customer,
        createdAt: expect.any(String),
      });
    });

    it('stores a hash, not the password', async () => {
      await post('register', account).expect(201);

      const [{ password_hash: stored }] = await users.query(
        'SELECT password_hash FROM users',
      );
      expect(stored).toMatch(/^\$argon2id\$/);
      expect(stored).not.toContain(account.password);
    });

    it('rejects an email that is already registered', async () => {
      await post('register', account).expect(201);

      const res = await post('register', {
        ...account,
        email: 'USER@example.com',
      }).expect(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
    });

    it('rejects a request that tries to choose its role', async () => {
      const res = await post('register', { ...account, role: 'admin' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(await users.count()).toBe(0);
    });

    it('lists every invalid field', async () => {
      const res = await post('register', {
        name: '',
        email: 'not-an-email',
        password: 'short',
      }).expect(400);

      const fields = res.body.error.details.map(
        (detail: { field: string }) => detail.field,
      );
      expect(new Set(fields)).toEqual(new Set(['name', 'email', 'password']));
    });
  });

  describe('login', () => {
    beforeEach(() => post('register', account).expect(201));

    it('returns an access token that opens a protected route', async () => {
      const { accessToken } = await login();

      const res = await me(accessToken).expect(200);
      expect(res.body.data.email).toBe(account.email);
      expect(res.body.data).not.toHaveProperty('passwordHash');
    });

    it('puts only the id and the role in the access token', async () => {
      const { accessToken } = await login();

      const payload = app.get(JwtService).decode(accessToken);
      expect(payload).toEqual({
        sub: expect.any(String),
        role: UserRole.Customer,
        iat: expect.any(Number),
        exp: payload.iat + 15 * 60,
      });
    });

    it('gives the same answer for a wrong password and an unknown email', async () => {
      const wrongPassword = await post('login', {
        ...credentials,
        password: 'wrong-password',
      }).expect(401);
      const unknownEmail = await post('login', {
        ...credentials,
        email: 'nobody@example.com',
      }).expect(401);

      const { requestId: _first, ...first } = wrongPassword.body.error;
      const { requestId: _second, ...second } = unknownEmail.body.error;
      expect(first.code).toBe('INVALID_CREDENTIALS');
      expect(second).toEqual(first);
    });
  });

  describe('protected routes', () => {
    const payload = { sub: 'some-id', role: UserRole.Admin };

    it('rejects a request without a token', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .expect(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects an expired token', async () => {
      const token = app.get(JwtService).sign(payload, { expiresIn: -10 });
      await me(token).expect(401);
    });

    it('rejects a token signed with another secret', async () => {
      const token = new JwtService().sign(payload, {
        secret: 'another-secret-of-at-least-32-characters',
      });
      await me(token).expect(401);
    });

    it('rejects a token whose content was changed', async () => {
      await post('register', account).expect(201);
      const { accessToken } = await login();
      const [header, body, signature] = accessToken.split('.');
      const changed = {
        ...JSON.parse(Buffer.from(body, 'base64url').toString()),
        role: UserRole.Admin,
      };
      const newBody = Buffer.from(JSON.stringify(changed)).toString(
        'base64url',
      );

      await me([header, newBody, signature].join('.')).expect(401);
    });

    it('rejects an unsigned token', async () => {
      const encode = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url');
      await me(`${encode({ alg: 'none' })}.${encode(payload)}.`).expect(401);
    });

    it('rejects a valid token whose user was deleted', async () => {
      await post('register', account).expect(201);
      const { accessToken } = await login();
      await users.clear({ cascade: true });

      await me(accessToken).expect(401);
    });
  });

  describe('refresh', () => {
    beforeEach(() => post('register', account).expect(201));

    const refresh = (refreshToken: string) => post('refresh', { refreshToken });

    it('returns two new working tokens', async () => {
      const first = await login();

      const res = await refresh(first.refreshToken).expect(200);
      const second: Tokens = res.body.data;

      expect(second.refreshToken).not.toBe(first.refreshToken);
      await me(second.accessToken).expect(200);
      await refresh(second.refreshToken).expect(200);
    });

    it('stores a hash, not the token', async () => {
      const { refreshToken } = await login();

      const [row] = await refreshTokens.find();
      expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.tokenHash).not.toBe(refreshToken);
    });

    it('ends the session when a used token comes back', async () => {
      const first = await login();
      const second: Tokens = (await refresh(first.refreshToken)).body.data;

      const res = await refresh(first.refreshToken).expect(401);
      expect(res.body.error.code).toBe('INVALID_REFRESH_TOKEN');
      await refresh(second.refreshToken).expect(401);
    });

    it('leaves the other sessions of the user alone', async () => {
      const laptop = await login();
      const phone = await login();
      await refresh(laptop.refreshToken).expect(200);
      await refresh(laptop.refreshToken).expect(401);

      await refresh(phone.refreshToken).expect(200);
    });

    it('accepts only one of several simultaneous uses of a token', async () => {
      const { refreshToken } = await login();

      const statuses = await Promise.all(
        Array.from(
          { length: 5 },
          async () => (await refresh(refreshToken)).status,
        ),
      );

      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    });

    it('rejects an expired and an unknown token', async () => {
      const { refreshToken } = await login();
      await refreshTokens.updateAll({ expiresAt: new Date(0) });

      await refresh(refreshToken).expect(401);
      await refresh('unknown-token').expect(401);
    });

    it('puts a changed role in the new access token', async () => {
      const { refreshToken } = await login();
      await users.update({ email: account.email }, { role: UserRole.Admin });

      const res = await refresh(refreshToken).expect(200);
      const payload = app.get(JwtService).decode(res.body.data.accessToken);
      expect(payload.role).toBe(UserRole.Admin);
    });
  });

  describe('logout', () => {
    beforeEach(() => post('register', account).expect(201));

    it('ends the session', async () => {
      const { refreshToken } = await login();

      await post('logout', { refreshToken }).expect(204);
      await post('refresh', { refreshToken }).expect(401);
    });

    it('answers the same for an unknown token', () => {
      return post('logout', { refreshToken: 'unknown-token' }).expect(204);
    });

    it('leaves no live token when a refresh runs at the same moment', async () => {
      for (let round = 0; round < 5; round++) {
        const { refreshToken } = await login();
        await Promise.all([
          post('refresh', { refreshToken }),
          post('logout', { refreshToken }),
        ]);
      }

      expect(await refreshTokens.countBy({ revokedAt: IsNull() })).toBe(0);
    });
  });

  describe('change password and log out everywhere', () => {
    const newPassword = 'a-new-password';
    let userId: string;

    beforeEach(async () => {
      const res = await post('register', account).expect(201);
      userId = res.body.data.id;
    });

    const authorized = (path: string, accessToken: string, body: object = {}) =>
      post(path, body).set('Authorization', `Bearer ${accessToken}`);
    const changePassword = (accessToken: string) =>
      authorized('change-password', accessToken, {
        currentPassword: account.password,
        newPassword,
      });
    const loginStatus = async (password: string) =>
      (await post('login', { ...credentials, password })).status;
    const refreshStatus = async ({ refreshToken }: Tokens) =>
      (await post('refresh', { refreshToken })).status;
    const liveTokens = () => refreshTokens.countBy({ revokedAt: IsNull() });

    it('replaces the password', async () => {
      await changePassword((await login()).accessToken).expect(200);

      expect(await loginStatus(account.password)).toBe(401);
      expect(await loginStatus(newPassword)).toBe(200);
    });

    it('ends every session and gives this device a new one', async () => {
      const laptop = await login();
      const phone = await login();

      const res = await changePassword(laptop.accessToken).expect(200);
      const renewed: Tokens = res.body.data;

      expect(await refreshStatus(phone)).toBe(401);
      expect(await refreshStatus(laptop)).toBe(401);
      await me(renewed.accessToken).expect(200);
      expect(await refreshStatus(renewed)).toBe(200);
    });

    it('changes nothing when the current password is wrong', async () => {
      const session = await login();

      const res = await authorized('change-password', session.accessToken, {
        currentPassword: 'wrong-password',
        newPassword,
      }).expect(400);

      expect(res.body.error.code).toBe('WRONG_CURRENT_PASSWORD');
      expect(await loginStatus(account.password)).toBe(200);
      expect(await refreshStatus(session)).toBe(200);
    });

    it('rejects a new password equal to the current one', async () => {
      const { accessToken } = await login();

      const res = await authorized('change-password', accessToken, {
        currentPassword: account.password,
        newPassword: account.password,
      }).expect(400);

      expect(res.body.error.code).toBe('PASSWORD_UNCHANGED');
    });

    it('needs an access token', async () => {
      await post('change-password', {
        currentPassword: account.password,
        newPassword,
      }).expect(401);
      await post('logout-all', {}).expect(401);
    });

    it('logs out every session of this user only', async () => {
      const other = { email: 'other@example.com', password: account.password };
      await post('register', { ...other, name: 'Other' }).expect(201);
      const otherSession: Tokens = (await post('login', other)).body.data;
      const laptop = await login();
      const phone = await login();

      await authorized('logout-all', laptop.accessToken).expect(204);

      expect(await refreshStatus(laptop)).toBe(401);
      expect(await refreshStatus(phone)).toBe(401);
      expect(await refreshStatus(otherSession)).toBe(200);
    });

    it('ends a session that is refreshed at the same moment', async () => {
      for (let round = 0; round < 10; round++) {
        const { accessToken, refreshToken } = await login();
        await Promise.all([
          post('refresh', { refreshToken }),
          authorized('logout-all', accessToken).expect(204),
        ]);
        expect(await liveTokens()).toBe(0);
      }
    });

    it('rejects a login that verified the old password just before the change', async () => {
      const dataSource = app.get(DataSource);
      const pending = await dataSource.transaction(async (manager) => {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [userId],
        );
        const status = loginStatus(account.password);
        await vi.waitUntil(async () => {
          const waiting: unknown[] = await dataSource.query(
            `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
             AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
          );
          return waiting.length === 1;
        });
        await manager.update(User, { id: userId }, { passwordHash: 'changed' });
        return { status };
      });

      expect(await pending.status).toBe(401);
      expect(await liveTokens()).toBe(0);
    });
  });

  it('serves the documentation without a token', async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(200);
    const res = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    const { responses } = res.body.paths['/api/v1/auth/login'].post;
    expect(Object.keys(responses)).toEqual(['200', 'default']);
    expect(responses.default.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/ErrorResponseDto',
    });
    expect(res.body.components.schemas).toHaveProperty('ErrorResponseDto');
  });
});
