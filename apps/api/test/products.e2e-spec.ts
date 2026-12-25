import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { CategoriesService } from './../src/products/categories.service.js';
import { Category } from './../src/products/category.entity.js';
import { Product } from './../src/products/product.entity.js';
import { UserRole } from './../src/users/user.entity.js';

describe('Products (e2e)', () => {
  let app: INestApplication<App>;
  let categories: Repository<Category>;
  let products: Repository<Product>;
  let adminToken: string;
  let customerToken: string;

  const phones = { name: 'Phones', slug: 'phones' };

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/api/v1/${path}`);
  const post = (path: string, body: object, token?: string) => {
    const req = request(app.getHttpServer()).post(`/api/v1/${path}`);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req.send(body);
  };
  const addCategory = async (body = phones): Promise<Category> =>
    (await post('categories', body, adminToken).expect(201)).body.data;
  const productIn = (categoryId: string) => ({
    name: 'Test Phone',
    description: 'A phone',
    price: '19.99',
    categoryId,
  });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    const dataSource = app.get(DataSource);
    categories = dataSource.getRepository(Category);
    products = dataSource.getRepository(Product);

    const jwt = app.get(JwtService);
    const sign = (role: UserRole) => jwt.signAsync({ sub: randomUUID(), role });
    adminToken = await sign(UserRole.Admin);
    customerToken = await sign(UserRole.Customer);
  });

  beforeEach(async () => {
    await categories.clear({ cascade: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs against the test database', () => {
    expect(app.get(DataSource).options.database).toMatch(/_test$/);
  });

  describe('categories', () => {
    it('lets an admin add one and everyone list them by name', async () => {
      const added = await addCategory();
      await addCategory({ name: 'Books', slug: 'books' });

      expect(added).toEqual({ id: expect.any(String), ...phones });
      const res = await get('categories').expect(200);
      expect(res.body.data.map((c: Category) => c.slug)).toEqual([
        'books',
        'phones',
      ]);
    });

    it('rejects a slug that is already used', async () => {
      await addCategory();

      const res = await post('categories', phones, adminToken).expect(409);
      expect(res.body.error.code).toBe('CATEGORY_SLUG_TAKEN');
    });

    it.each(['Phones', 'smart phones', '-phones', ''])(
      'rejects the slug "%s"',
      async (slug) => {
        await post('categories', { name: 'X', slug }, adminToken).expect(400);
      },
    );
  });

  describe('products', () => {
    it('lets an admin add one and everyone read it', async () => {
      const category = await addCategory();

      const added = await post(
        'products',
        productIn(category.id),
        adminToken,
      ).expect(201);

      expect(added.body.data).toEqual({
        id: expect.any(String),
        name: 'Test Phone',
        description: 'A phone',
        price: '19.99',
        category,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      const read = await get(`products/${added.body.data.id}`).expect(200);
      expect(read.body.data).toEqual(added.body.data);
    });

    it.each(['0', '0.00', '-5', '1.999', '12345678901', 'abc', 19.99])(
      'rejects the price %j',
      async (price) => {
        const category = await addCategory();

        const res = await post(
          'products',
          { ...productIn(category.id), price },
          adminToken,
        ).expect(400);

        expect(res.body.error.details[0].field).toBe('price');
      },
    );

    it('rejects a category that does not exist', async () => {
      const res = await post(
        'products',
        productIn(randomUUID()),
        adminToken,
      ).expect(400);

      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    });

    it('gives the same answer when only the foreign key catches it', async () => {
      vi.spyOn(app.get(CategoriesService), 'exists').mockResolvedValue(true);

      const res = await post(
        'products',
        productIn(randomUUID()),
        adminToken,
      ).expect(400);

      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
      expect(await products.count()).toBe(0);
    });

    it('returns 404 for an unknown id and 400 for an invalid one', async () => {
      const res = await get(`products/${randomUUID()}`).expect(404);
      expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');

      await get('products/not-a-uuid').expect(400);
    });
  });

  describe('permissions', () => {
    it.each(['categories', 'products'])(
      'keeps POST /%s for admins only',
      async (path) => {
        await post(path, {}).expect(401);
        await post(path, {}, customerToken).expect(403);
        await post(path, {}, adminToken).expect(400);
      },
    );
  });

  describe('database rules', () => {
    it('refuses to delete a category that has products', async () => {
      const category = await addCategory();
      await post('products', productIn(category.id), adminToken).expect(201);

      await expect(categories.delete(category.id)).rejects.toThrow(
        /foreign key/,
      );
    });

    it('refuses a price of zero', async () => {
      const category = await addCategory();

      await expect(
        products.insert({ ...productIn(category.id), price: '0' }),
      ).rejects.toThrow(/check constraint/);
    });
  });
});
