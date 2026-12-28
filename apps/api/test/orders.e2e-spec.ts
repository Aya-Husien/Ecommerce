import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { OrderItem } from './../src/orders/order-item.entity.js';
import { Order } from './../src/orders/order.entity.js';
import { Category } from './../src/products/category.entity.js';
import { Product } from './../src/products/product.entity.js';
import { ProductsService } from './../src/products/products.service.js';
import { User, UserRole } from './../src/users/user.entity.js';

describe('Orders (e2e)', () => {
  let app: INestApplication<App>;
  let users: Repository<User>;
  let products: Repository<Product>;
  let orders: Repository<Order>;
  let orderItems: Repository<OrderItem>;

  let buyer: { id: string; token: string };
  let otherCustomer: { id: string; token: string };
  let admin: { id: string; token: string };
  let phoneId: string;
  let caseId: string;

  const addUser = async (name: string, role: UserRole) => {
    const { identifiers } = await users.insert({
      name,
      email: `${name}@example.com`,
      passwordHash: 'a-fake-hash',
      role,
    });
    const id = identifiers[0].id as string;
    return {
      id,
      token: await app.get(JwtService).signAsync({ sub: id, role }),
    };
  };
  const place = (body: object, token = buyer.token) =>
    request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const read = (id: string, token: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/orders/${id}`)
      .set('Authorization', `Bearer ${token}`);
  const placeOne = async (): Promise<string> =>
    (await place({ items: [{ productId: phoneId, quantity: 1 }] }).expect(201))
      .body.data.id;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    const dataSource = app.get(DataSource);
    users = dataSource.getRepository(User);
    products = dataSource.getRepository(Product);
    orders = dataSource.getRepository(Order);
    orderItems = dataSource.getRepository(OrderItem);
  });

  beforeEach(async () => {
    const categories = app.get(DataSource).getRepository(Category);
    await users.clear({ cascade: true });
    await categories.clear({ cascade: true });

    buyer = await addUser('buyer', UserRole.Customer);
    otherCustomer = await addUser('other', UserRole.Customer);
    admin = await addUser('admin', UserRole.Admin);

    const category = await categories.insert({
      name: 'Phones',
      slug: 'phones',
    });
    const categoryId = category.identifiers[0].id as string;
    const added = await products.insert([
      { name: 'Phone', description: '', price: '100.10', categoryId },
      { name: 'Case', description: '', price: '0.20', categoryId },
    ]);
    [phoneId, caseId] = added.identifiers.map(({ id }) => id as string);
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

  describe('placing an order', () => {
    it('takes the prices from the database and the buyer from the token', async () => {
      const res = await place({
        items: [
          { productId: phoneId, quantity: 2 },
          { productId: caseId, quantity: 3 },
        ],
      }).expect(201);

      expect(res.body.data).toEqual({
        id: expect.any(String),
        userId: buyer.id,
        status: 'pending',
        total: '200.80',
        items: [
          {
            productId: phoneId,
            productName: 'Phone',
            unitPrice: '100.10',
            quantity: 2,
          },
          {
            productId: caseId,
            productName: 'Case',
            unitPrice: '0.20',
            quantity: 3,
          },
        ],
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it('keeps the old name and price when the product changes', async () => {
      const id = await placeOne();

      await products.update(phoneId, { name: 'New name', price: '999.00' });

      const { total, items } = (await read(id, buyer.token)).body.data;
      expect(total).toBe('100.10');
      expect(items[0]).toMatchObject({
        productName: 'Phone',
        unitPrice: '100.10',
      });
    });

    it('names the products that do not exist and saves nothing', async () => {
      const res = await place({
        items: [
          { productId: phoneId, quantity: 1 },
          { productId: randomUUID(), quantity: 1 },
        ],
      }).expect(400);

      expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
      expect(res.body.error.details).toEqual([
        { field: 'items.1.productId', message: 'This product does not exist' },
      ]);
      expect(await orders.count()).toBe(0);
    });

    it('saves no order when its items cannot be saved', async () => {
      const missingId = randomUUID();
      vi.spyOn(app.get(ProductsService), 'findByIds').mockResolvedValue([
        { id: missingId, name: 'Gone', price: '1.00' } as Product,
      ]);

      await place({ items: [{ productId: missingId, quantity: 1 }] }).expect(
        500,
      );

      expect(await orders.count()).toBe(0);
      expect(await orderItems.count()).toBe(0);
    });

    it('rejects invalid items', async () => {
      const item = { productId: phoneId, quantity: 1 };
      const bodies = [
        {},
        { items: [] },
        { items: 'text' },
        { items: [null] },
        { items: [{ ...item, quantity: 0 }] },
        { items: [{ ...item, quantity: 1.5 }] },
        { items: [{ ...item, quantity: 1001 }] },
        { items: [{ ...item, unitPrice: '0.01' }] },
        { items: [item, { ...item, productId: phoneId.toUpperCase() }] },
        { items: [item], userId: otherCustomer.id },
        {
          items: Array.from({ length: 101 }, () => ({
            productId: randomUUID(),
            quantity: 1,
          })),
        },
      ];

      for (const body of bodies) {
        const res = await place(body);
        expect([res.status, res.body.error?.code]).toEqual([
          400,
          'VALIDATION_FAILED',
        ]);
      }
      expect(await orders.count()).toBe(0);
    });

    it('is for logged-in customers only', async () => {
      const body = { items: [{ productId: phoneId, quantity: 1 }] };

      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .send(body)
        .expect(401);
      await place(body, admin.token).expect(403);
      expect(await orders.count()).toBe(0);
    });
  });

  describe('reading an order', () => {
    it('shows it to its buyer and to an admin', async () => {
      const id = await placeOne();

      const own = await read(id, buyer.token).expect(200);
      const asAdmin = await read(id, admin.token).expect(200);

      expect(own.body.data.id).toBe(id);
      expect(asAdmin.body.data).toEqual(own.body.data);
    });

    it('answers another customer as if the order did not exist', async () => {
      const id = await placeOne();

      const others = await read(id, otherCustomer.token).expect(404);
      const unknown = await read(randomUUID(), otherCustomer.token).expect(404);

      const { requestId: _a, ...othersError } = others.body.error;
      const { requestId: _b, ...unknownError } = unknown.body.error;
      expect(othersError.code).toBe('ORDER_NOT_FOUND');
      expect(othersError).toEqual(unknownError);
    });

    it('needs a token and a valid id', async () => {
      const id = await placeOne();

      await request(app.getHttpServer())
        .get(`/api/v1/orders/${id}`)
        .expect(401);
      await read('not-a-uuid', buyer.token).expect(400);
    });
  });
});
