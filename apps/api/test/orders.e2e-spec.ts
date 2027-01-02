import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { InventoryService } from './../src/inventory/inventory.service.js';
import { OrderItem } from './../src/orders/order-item.entity.js';
import { Order, OrderStatus } from './../src/orders/order.entity.js';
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
    })
      .overrideProvider(InventoryService)
      .useValue({ reserve: async () => [], release: async () => {} })
      .compile();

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

  describe('listing orders', () => {
    const list = (query: string, token = buyer.token) =>
      request(app.getHttpServer())
        .get(`/api/v1/orders${query}`)
        .set('Authorization', `Bearer ${token}`);
    const ids = (res: request.Response): string[] =>
      res.body.data.map((order: Order) => order.id);
    const addOrders = async (userId: string, count: number) => {
      const added: string[] = [];
      for (let i = 0; i < count; i++) {
        const { identifiers } = await orders.insert({ userId, total: '1.00' });
        added.unshift(identifiers[0].id as string);
      }
      return added;
    };

    it('shows customers their own orders only, and admins every order', async () => {
      const own = await addOrders(buyer.id, 2);
      const others = await addOrders(otherCustomer.id, 1);

      expect(ids(await list('').expect(200))).toEqual(own);
      expect(ids(await list('', otherCustomer.token))).toEqual(others);
      expect(ids(await list('', admin.token))).toEqual([...others, ...own]);
    });

    it('returns a summary without the items', async () => {
      const id = await placeOne();

      const res = await list('').expect(200);

      expect(res.body).toEqual({
        data: [
          {
            id,
            userId: buyer.id,
            status: 'pending',
            total: '100.10',
            createdAt: expect.any(String),
            updatedAt: expect.any(String),
          },
        ],
        meta: { limit: 20, nextCursor: null },
      });
    });

    it('follows the cursor to the end without repeating an order', async () => {
      const all = await addOrders(buyer.id, 5);

      const first = await list('?limit=2').expect(200);
      expect(ids(first)).toEqual(all.slice(0, 2));
      expect(first.body.meta).toEqual({ limit: 2, nextCursor: all[1] });

      await addOrders(buyer.id, 1);

      const second = await list(`?limit=2&cursor=${all[1]}`).expect(200);
      expect(ids(second)).toEqual(all.slice(2, 4));

      const last = await list(`?limit=2&cursor=${all[3]}`).expect(200);
      expect(ids(last)).toEqual(all.slice(4));
      expect(last.body.meta.nextCursor).toBeNull();
    });

    it('keeps orders private when the cursor is from another customer', async () => {
      const own = await addOrders(buyer.id, 1);
      const [newest] = await addOrders(otherCustomer.id, 2);

      const res = await list(`?cursor=${newest}`).expect(200);

      expect(ids(res)).toEqual(own);
    });

    it.each(['cursor=abc', 'cursor=', 'limit=0', 'limit=101', 'userId=1'])(
      'rejects ?%s',
      async (query) => {
        const res = await list(`?${query}`).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      },
    );

    it('needs a token', async () => {
      await request(app.getHttpServer()).get('/api/v1/orders').expect(401);
    });
  });

  describe('changing the status', () => {
    const change = (id: string, status: unknown, token = admin.token) =>
      request(app.getHttpServer())
        .patch(`/api/v1/orders/${id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status });
    const history = (id: string, token = admin.token) =>
      request(app.getHttpServer())
        .get(`/api/v1/orders/${id}/status-history`)
        .set('Authorization', `Bearer ${token}`);
    const steps = async (id: string): Promise<string[]> =>
      (await history(id).expect(200)).body.data.map(
        (step: { fromStatus: string; toStatus: string }) =>
          `${step.fromStatus} -> ${step.toStatus}`,
      );

    it('takes an order to delivered and records who did each step', async () => {
      const id = await placeOne();
      const secondAdmin = await addUser('second-admin', UserRole.Admin);

      const confirmed = await change(id, 'confirmed').expect(200);
      expect(confirmed.body.data).toMatchObject({ id, status: 'confirmed' });
      await change(id, 'shipped', secondAdmin.token).expect(200);
      await change(id, 'delivered').expect(200);

      expect((await read(id, buyer.token)).body.data.status).toBe('delivered');
      const byAdmin = { id: admin.id, name: 'admin' };
      const bySecond = { id: secondAdmin.id, name: 'second-admin' };
      const createdAt = expect.any(String);
      expect((await history(id).expect(200)).body.data).toEqual([
        {
          fromStatus: 'pending',
          toStatus: 'confirmed',
          changedBy: byAdmin,
          createdAt,
        },
        {
          fromStatus: 'confirmed',
          toStatus: 'shipped',
          changedBy: bySecond,
          createdAt,
        },
        {
          fromStatus: 'shipped',
          toStatus: 'delivered',
          changedBy: byAdmin,
          createdAt,
        },
      ]);
    });

    it.each(['pending', 'shipped', 'delivered'])(
      'refuses to take a new order to %s and records nothing',
      async (status) => {
        const id = await placeOne();

        const res = await change(id, status).expect(409);

        expect(res.body.error.code).toBe('INVALID_STATUS_CHANGE');
        expect((await read(id, admin.token)).body.data.status).toBe('pending');
        expect(await steps(id)).toEqual([]);
      },
    );

    it('refuses to change a cancelled order', async () => {
      const id = await placeOne();
      await change(id, 'cancelled').expect(200);

      await change(id, 'confirmed').expect(409);

      expect(await steps(id)).toEqual(['pending -> cancelled']);
    });

    it('lets only one of two simultaneous changes win', async () => {
      const id = await placeOne();
      await change(id, 'confirmed').expect(200);

      const results = await Promise.all([
        change(id, 'shipped'),
        change(id, 'cancelled'),
      ]);

      expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      const winner = results.find((res) => res.status === 200);
      const { status } = (await read(id, admin.token)).body.data;
      expect(status).toBe(winner?.body.data.status);
      expect(await steps(id)).toEqual([
        'pending -> confirmed',
        `confirmed -> ${status}`,
      ]);
    });

    it('refuses a change that was checked against an outdated status', async () => {
      const id = await placeOne();
      const other = app.get(DataSource).createQueryRunner();
      try {
        await other.startTransaction();
        await other.manager.update(
          Order,
          { id },
          { status: OrderStatus.Cancelled },
        );

        const waiting = change(id, 'confirmed').then((res) => res);
        await vi.waitFor(async () => {
          const blocked = await orders.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
          );
          expect(blocked).toHaveLength(1);
        });
        await other.commitTransaction();

        const res = await waiting;
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('ORDER_STATUS_CHANGED');
      } finally {
        if (other.isTransactionActive) await other.rollbackTransaction();
        await other.release();
      }

      expect((await read(id, admin.token)).body.data.status).toBe('cancelled');
      expect(await steps(id)).toEqual([]);
    });

    it('is for admins only, even on your own order', async () => {
      const id = await placeOne();

      await change(id, 'cancelled', buyer.token).expect(403);
      await history(id, buyer.token).expect(403);

      expect((await read(id, buyer.token)).body.data.status).toBe('pending');
    });

    it('rejects an unknown status and an unknown order', async () => {
      const id = await placeOne();

      for (const status of ['abc', null, undefined, ['confirmed']]) {
        const res = await change(id, status).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      }
      await change(randomUUID(), 'confirmed').expect(404);
      await history(randomUUID()).expect(404);
    });
  });
});
