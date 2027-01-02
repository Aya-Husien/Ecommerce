import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import inventoryConfig from './../src/core/config/inventory.config.js';
import { OrderItem } from './../src/orders/order-item.entity.js';
import { Order, OrderStatus } from './../src/orders/order.entity.js';
import { PendingReservation } from './../src/orders/pending-reservation.entity.js';
import { ReservationsService } from './../src/orders/reservations.service.js';
import { Category } from './../src/products/category.entity.js';
import { Product } from './../src/products/product.entity.js';
import { User, UserRole } from './../src/users/user.entity.js';
import { FakeInventory } from './fake-inventory.js';

describe('Order stock (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let inventory: FakeInventory;
  let token: string;
  let otherToken: string;
  let adminToken: string;
  let phoneId: string;
  let caseId: string;

  const placeWithKey = (key: string, phones = 1, cases = 1) =>
    place(phones, cases).set('Idempotency-Key', key);
  const place = (phones = 1, cases = 1, buyer = token) =>
    request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${buyer}`)
      .send({
        items: [
          { productId: phoneId, quantity: phones },
          { productId: caseId, quantity: cases },
        ],
      });
  const changeStatus = (id: string, status: OrderStatus) =>
    request(app.getHttpServer())
      .patch(`/api/v1/orders/${id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status });
  const countOrders = () => dataSource.getRepository(Order).count();
  const countPending = () =>
    dataSource.getRepository(PendingReservation).count();
  const releaseOverdue = () => app.get(ReservationsService).releaseOverdue();
  const passOneMinute = () =>
    dataSource.query(
      `UPDATE pending_reservations SET release_at = release_at - interval '1 minute'`,
    );

  beforeEach(async () => {
    inventory = new FakeInventory();
    await inventory.start();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(inventoryConfig.KEY)
      .useValue({ url: inventory.url })
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    const scheduler = app.get(SchedulerRegistry);
    scheduler.getIntervals().forEach((name) => scheduler.deleteInterval(name));

    dataSource = app.get(DataSource);
    const users = dataSource.getRepository(User);
    const categories = dataSource.getRepository(Category);
    await dataSource.getRepository(PendingReservation).clear();
    await users.clear({ cascade: true });
    await categories.clear({ cascade: true });

    const tokenFor = async (role: UserRole, name: string = role) => {
      const { identifiers } = await users.insert({
        name,
        email: `${name}@example.com`,
        passwordHash: 'a-fake-hash',
        role,
      });
      const sub = identifiers[0].id as string;
      return app.get(JwtService).signAsync({ sub, role });
    };
    token = await tokenFor(UserRole.Customer);
    otherToken = await tokenFor(UserRole.Customer, 'other');
    adminToken = await tokenFor(UserRole.Admin);
    const category = await categories.insert({
      name: 'Phones',
      slug: 'phones',
    });
    const categoryId = category.identifiers[0].id as string;
    const added = await dataSource.getRepository(Product).insert([
      { name: 'Phone', description: '', price: '100.00', categoryId },
      { name: 'Case', description: '', price: '5.00', categoryId },
    ]);
    [phoneId, caseId] = added.identifiers.map(({ id }) => id as string);
    inventory.stock.set(phoneId, 5).set(caseId, 5);
  });

  afterEach(async () => {
    await app.close();
    inventory.stop();
  });

  it('reserves the stock under the id of the order', async () => {
    const res = await place(2, 3).expect(201);

    expect([...inventory.reserved.keys()]).toEqual([res.body.data.id]);
    expect(inventory.stock.get(phoneId)).toBe(3);
    expect(inventory.stock.get(caseId)).toBe(2);

    await passOneMinute();
    await releaseOverdue();
    expect(inventory.stock.get(phoneId)).toBe(3);
  });

  it('names every product without enough stock and saves nothing', async () => {
    const res = await place(1, 6).expect(409);

    expect(res.body.error).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: [{ field: 'items.1.quantity', message: 'Only 5 available' }],
    });
    expect(inventory.stock.get(phoneId)).toBe(5);
    expect(await countOrders()).toBe(0);
    expect(await countPending()).toBe(0);
  });

  it('refuses the order when the inventory is down', async () => {
    inventory.stop();

    const res = await place().expect(503);

    expect(res.body.error.code).toBe('INVENTORY_UNAVAILABLE');
    expect(await countOrders()).toBe(0);
  });

  it('gives back the stock of a lost answer, once the inventory is back', async () => {
    inventory.losesAnswers = true;
    await place().expect(503);
    expect(inventory.stock.get(phoneId)).toBe(4);

    await releaseOverdue();
    expect(inventory.stock.get(phoneId)).toBe(4);

    inventory.stop();
    await passOneMinute();
    await expect(releaseOverdue()).rejects.toThrow();
    expect(await countPending()).toBe(1);

    inventory.losesAnswers = false;
    await inventory.start();
    await vi.waitFor(releaseOverdue, { timeout: 15_000, interval: 200 });
    expect(inventory.stock.get(phoneId)).toBe(5);
    expect(await countPending()).toBe(0);
  }, 30_000);

  it('gives back the stock when saving the order fails', async () => {
    const trigger = `CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
      CREATE TRIGGER refuse BEFORE INSERT ON order_items
      FOR EACH ROW EXECUTE FUNCTION refuse()`;
    await dataSource.query(trigger);
    try {
      await place().expect(500);
    } finally {
      await dataSource.query('DROP FUNCTION refuse CASCADE');
    }
    expect(await countOrders()).toBe(0);
    expect(await dataSource.getRepository(OrderItem).count()).toBe(0);
    expect(inventory.stock.get(phoneId)).toBe(4);

    await passOneMinute();
    await releaseOverdue();
    expect(inventory.stock.get(phoneId)).toBe(5);
  });

  it('does not save an order whose stock was already given back', async () => {
    const reservations = app.get(ReservationsService);
    const reserve = reservations.reserve.bind(reservations);
    vi.spyOn(reservations, 'reserve').mockImplementationOnce(async (items) => {
      const result = await reserve(items);
      await passOneMinute();
      await releaseOverdue();
      return result;
    });

    await place().expect(503);

    expect(await countOrders()).toBe(0);
    expect(inventory.stock.get(phoneId)).toBe(5);
  });

  it('gives back the stock of a cancelled order, only once', async () => {
    const { id } = (await place(2, 3).expect(201)).body.data;
    await changeStatus(id, OrderStatus.Confirmed).expect(200);
    await releaseOverdue();
    expect(inventory.stock.get(phoneId)).toBe(3);

    await changeStatus(id, OrderStatus.Cancelled).expect(200);
    await releaseOverdue();
    expect(inventory.stock.get(phoneId)).toBe(5);
    expect(inventory.stock.get(caseId)).toBe(5);
    expect(await countPending()).toBe(0);

    await changeStatus(id, OrderStatus.Cancelled).expect(409);
    expect(await countPending()).toBe(0);
  });

  it('cancels an order while the inventory is down', async () => {
    const { id } = (await place().expect(201)).body.data;
    inventory.stop();

    const res = await changeStatus(id, OrderStatus.Cancelled).expect(200);

    expect(res.body.data.status).toBe('cancelled');
    await expect(releaseOverdue()).rejects.toThrow();
    expect(await countPending()).toBe(1);

    await inventory.start();
    await vi.waitFor(releaseOverdue, { timeout: 15_000, interval: 200 });
    expect(inventory.stock.get(phoneId)).toBe(5);
  }, 30_000);

  it('does not cancel the order when the release cannot be recorded', async () => {
    const { id } = (await place().expect(201)).body.data;
    vi.spyOn(
      app.get(ReservationsService),
      'scheduleRelease',
    ).mockRejectedValueOnce(new Error('refused'));

    await changeStatus(id, OrderStatus.Cancelled).expect(500);

    const order = await dataSource.getRepository(Order).findOneByOrFail({ id });
    expect(order.status).toBe(OrderStatus.Pending);
  });

  describe('with an Idempotency-Key', () => {
    it('returns the first order again instead of placing a second one', async () => {
      const key = randomUUID();

      const first = await placeWithKey(key).expect(201);
      const second = await placeWithKey(key).expect(201);

      expect(second.body).toEqual(first.body);
      expect(await countOrders()).toBe(1);
      expect(inventory.stock.get(phoneId)).toBe(4);
    });

    it('places one order when the same request arrives many times at once', async () => {
      inventory.stock.set(phoneId, 20).set(caseId, 20);
      const key = randomUUID();

      const responses = await Promise.all(
        Array.from({ length: 8 }, () => placeWithKey(key)),
      );

      expect(responses.map((res) => res.status)).toEqual(Array(8).fill(201));
      expect(new Set(responses.map((res) => res.body.data.id)).size).toBe(1);
      expect(await countOrders()).toBe(1);

      await passOneMinute();
      await releaseOverdue();
      expect(inventory.stock.get(phoneId)).toBe(19);
    });

    it('treats other keys, other customers and no key as new orders', async () => {
      const key = randomUUID();
      await placeWithKey(key).expect(201);

      await placeWithKey(randomUUID()).expect(201);
      await place(1, 1, otherToken).set('Idempotency-Key', key).expect(201);
      await place().expect(201);
      await place().expect(201);

      expect(await countOrders()).toBe(5);
    });

    it('refuses the same key with other items', async () => {
      const key = randomUUID();
      await placeWithKey(key, 1).expect(201);

      const res = await placeWithKey(key, 2).expect(422);

      expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
      expect(await countOrders()).toBe(1);
    });

    it('accepts the same key again after a failure', async () => {
      const key = randomUUID();
      await placeWithKey(key, 6).expect(409);
      inventory.stock.set(phoneId, 6);

      await placeWithKey(key, 6).expect(201);
    });

    it('refuses a key that is not a UUID', async () => {
      const res = await placeWithKey('abc').expect(400);

      expect(res.body.error.code).toBe('INVALID_IDEMPOTENCY_KEY');
    });
  });
});
