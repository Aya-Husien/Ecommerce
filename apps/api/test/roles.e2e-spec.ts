import { Controller, Get, INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { Public } from './../src/auth/public.decorator.js';
import { Roles } from './../src/auth/roles.decorator.js';
import { UserRole } from './../src/users/user.entity.js';

@Controller('roles-test')
class RolesTestController {
  @Get('any')
  any() {
    return 'ok';
  }

  @Roles(UserRole.Admin)
  @Get('admin')
  admin() {
    return 'ok';
  }

  @Public()
  @Roles(UserRole.Admin)
  @Get('public-admin')
  publicAdmin() {
    return 'ok';
  }
}

describe('Roles (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [RolesTestController],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    { path: 'any', role: undefined, status: 401 },
    { path: 'any', role: UserRole.Customer, status: 200 },
    { path: 'admin', role: undefined, status: 401 },
    { path: 'admin', role: UserRole.Customer, status: 403 },
    { path: 'admin', role: UserRole.Admin, status: 200 },
    { path: 'public-admin', role: undefined, status: 403 },
  ])('$path as $role returns $status', async ({ path, role, status }) => {
    const req = request(app.getHttpServer()).get(`/api/v1/roles-test/${path}`);
    if (role) {
      const token = await app
        .get(JwtService)
        .signAsync({ sub: 'test-user', role });
      req.set('Authorization', `Bearer ${token}`);
    }
    await req.expect(status);
  });
});
