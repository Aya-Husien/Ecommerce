import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { setupSwagger } from './../src/core/swagger/setup-swagger.js';
import { User, UserRole } from './../src/users/user.entity.js';

type Statuses = { guest: number; customer: number; admin: number };

const everyone = (status: number): Statuses => ({
  guest: status,
  customer: status,
  admin: status,
});
const loggedIn = (status: number): Statuses => ({
  guest: 401,
  customer: status,
  admin: status,
});
const customerOnly = (status: number): Statuses => ({
  guest: 401,
  customer: status,
  admin: 403,
});
const adminOnly = (status: number): Statuses => ({
  guest: 401,
  customer: 403,
  admin: status,
});

const permissions: Record<string, Statuses> = {
  'GET /api/v1': everyone(200),
  'GET /api/v1/status': everyone(200),
  'GET /api/health/live': everyone(200),
  'GET /api/health/ready': everyone(200),

  'POST /api/v1/auth/register': everyone(400),
  'POST /api/v1/auth/login': everyone(400),
  'POST /api/v1/auth/refresh': everyone(400),
  'POST /api/v1/auth/logout': everyone(400),
  'POST /api/v1/auth/logout-all': loggedIn(204),
  'POST /api/v1/auth/change-password': loggedIn(400),
  'GET /api/v1/auth/me': loggedIn(200),

  'GET /api/v1/categories': everyone(200),
  'POST /api/v1/categories': adminOnly(400),

  'GET /api/v1/products': everyone(200),
  'GET /api/v1/products/{id}': everyone(404),
  'POST /api/v1/products': adminOnly(400),
  'PATCH /api/v1/products/{id}': adminOnly(400),
  'DELETE /api/v1/products/{id}/image': adminOnly(404),

  'GET /api/v1/orders': loggedIn(200),
  'GET /api/v1/orders/{id}': loggedIn(404),
  'POST /api/v1/orders': customerOnly(400),
  'PATCH /api/v1/orders/{id}/status': adminOnly(400),
  'GET /api/v1/orders/{id}/status-history': adminOnly(404),
};

describe('Permissions (e2e)', () => {
  let app: INestApplication<App>;
  let users: Repository<User>;
  let customerToken: string;
  let adminToken: string;

  const addUser = async (role: UserRole): Promise<string> => {
    const { identifiers } = await users.insert({
      name: role,
      email: `${role}@example.com`,
      passwordHash: 'a-fake-hash',
      role,
    });
    return app.get(JwtService).signAsync({ sub: identifiers[0].id, role });
  };
  const statusOf = async (route: string, token?: string): Promise<number> => {
    const [method, path] = route.replace('{id}', randomUUID()).split(' ');
    const req = request(app.getHttpServer())[
      method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete'
    ](path);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return (await (method === 'GET' ? req : req.send({}))).status;
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();

    users = app.get(DataSource).getRepository(User);
    await users.clear({ cascade: true });
    customerToken = await addUser(UserRole.Customer);
    adminToken = await addUser(UserRole.Admin);
  });

  afterAll(async () => {
    await users.clear({ cascade: true });
    await app.close();
  });

  it('covers every route of the API', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json');
    const paths = res.body.paths as Record<string, object>;
    const routes = Object.entries(paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
    );

    expect(routes.sort()).toEqual(Object.keys(permissions).sort());
  });

  it.each(Object.entries(permissions))('%s', async (route, expected) => {
    expect({
      guest: await statusOf(route),
      customer: await statusOf(route, customerToken),
      admin: await statusOf(route, adminToken),
    }).toEqual(expected);
  });
});
