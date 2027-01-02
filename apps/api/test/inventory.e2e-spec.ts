import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import inventoryConfig from './../src/core/config/inventory.config.js';
import { Category } from './../src/products/category.entity.js';
import { Product } from './../src/products/product.entity.js';
import { UserRole } from './../src/users/user.entity.js';
import { FakeInventory } from './fake-inventory.js';

describe('Inventory (e2e)', () => {
  let app: INestApplication<App>;
  let inventory: FakeInventory;
  let productId: string;
  let adminToken: string;

  const getProduct = async () =>
    (
      await request(app.getHttpServer())
        .get(`/api/v1/products/${productId}`)
        .expect(200)
    ).body.data;
  const setStock = (available: unknown, id = productId) =>
    request(app.getHttpServer())
      .put(`/api/v1/products/${id}/stock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ available });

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

    const dataSource = app.get(DataSource);
    const categories = dataSource.getRepository(Category);
    await categories.clear({ cascade: true });
    const category = await categories.insert({
      name: 'Phones',
      slug: 'phones',
    });
    const product = await dataSource.getRepository(Product).insert({
      name: 'Phone',
      description: '',
      price: '10.00',
      categoryId: category.identifiers[0].id,
    });
    productId = product.identifiers[0].id;
    adminToken = await app
      .get(JwtService)
      .signAsync({ sub: randomUUID(), role: UserRole.Admin });
  });

  afterEach(async () => {
    await app.close();
    inventory.stop();
  });

  it('shows the stock that an admin set, zero included', async () => {
    expect((await getProduct()).available).toBe(0);

    const res = await setStock(7).expect(200);
    expect(res.body).toEqual({ data: { available: 7 } });
    expect((await getProduct()).available).toBe(7);

    await setStock(0).expect(200);
    expect((await getProduct()).available).toBe(0);
  });

  it('rejects an invalid stock and an unknown product', async () => {
    for (const available of [-1, 1.5, 1_000_001, '5', null, undefined]) {
      await setStock(available).expect(400);
    }
    const unknown = randomUUID();
    await setStock(1, unknown).expect(404);
    expect(inventory.stock.has(unknown)).toBe(false);
  });

  it('still shows the product when the inventory is down', async () => {
    inventory.stop();

    expect(await getProduct()).toMatchObject({
      name: 'Phone',
      available: null,
    });

    const res = await setStock(5).expect(503);
    expect(res.body.error.code).toBe('INVENTORY_UNAVAILABLE');
  });

  it('stops waiting when the inventory does not answer', async () => {
    inventory.losesAnswers = true;
    const start = Date.now();

    expect((await getProduct()).available).toBeNull();

    expect(Date.now() - start).toBeGreaterThan(1500);
    expect(Date.now() - start).toBeLessThan(4000);
  });
});
