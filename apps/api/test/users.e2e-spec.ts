import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { User, UserRole } from './../src/users/user.entity.js';
import { UsersService } from './../src/users/users.service.js';

describe('Users (e2e)', () => {
  let moduleFixture: TestingModule;
  let service: UsersService;
  let users: Repository<User>;

  const input = {
    name: 'Test User',
    email: 'user@example.com',
    passwordHash: 'a-fake-hash',
  };

  beforeAll(async () => {
    moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleFixture.init();

    service = moduleFixture.get(UsersService);
    users = moduleFixture.get(DataSource).getRepository(User);
  });

  beforeEach(async () => {
    await users.clear({ cascade: true });
  });

  afterAll(async () => {
    await moduleFixture.close();
  });

  it('runs against the test database', () => {
    expect(moduleFixture.get(DataSource).options.database).toMatch(/_test$/);
  });

  it('saves a user as a customer, with values filled in by the database', async () => {
    const user = await service.create(input);

    expect(user).toMatchObject({
      name: 'Test User',
      email: 'user@example.com',
      role: UserRole.Customer,
    });
    expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f-]{17,}$/);
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });

  it('ignores a role passed in by the caller', async () => {
    const withRole = { ...input, role: UserRole.Admin };

    const user = await service.create(withRole);

    expect(user.role).toBe(UserRole.Customer);
  });

  it('stores the email in lower case and finds it in any case', async () => {
    const user = await service.create({
      ...input,
      email: ' User@Example.COM ',
    });

    expect(user.email).toBe('user@example.com');
    expect((await service.findByEmail('USER@example.com'))?.id).toBe(user.id);
  });

  it('returns null for an unknown email', async () => {
    expect(await service.findByEmail('nobody@example.com')).toBeNull();
  });

  it('rejects an email that is already registered', async () => {
    await service.create(input);

    await expect(
      service.create({ ...input, email: 'USER@example.com' }),
    ).rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' });
  });

  it('accepts only one of several simultaneous requests for one email', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => service.create(input)),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await users.count()).toBe(1);
  });

  it('leaves the password hash out unless a query asks for it', async () => {
    const created = await service.create(input);
    const found = await service.findByEmail(input.email);

    expect(created.passwordHash).toBeUndefined();
    expect(found?.passwordHash).toBeUndefined();
    expect(JSON.stringify([created, found])).not.toContain('a-fake-hash');

    const withHash = await users.findOne({
      where: { id: created.id },
      select: { id: true, passwordHash: true },
    });
    expect(withHash?.passwordHash).toBe('a-fake-hash');
  });
});
