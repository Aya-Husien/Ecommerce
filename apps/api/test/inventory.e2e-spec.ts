import { randomUUID } from 'node:crypto';
import {
  loadPackageDefinition,
  Server,
  ServerCredentials,
  type sendUnaryData,
  type ServerUnaryCall,
  type ServiceClientConstructor,
} from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { Category } from './../src/products/category.entity.js';
import { Product } from './../src/products/product.entity.js';
import { UserRole } from './../src/users/user.entity.js';

type Call = ServerUnaryCall<
  { productIds: string[]; productId: string; available: number },
  object
>;

const ADDRESS = 'localhost:59191';

const definition = loadPackageDefinition(
  loadSync('proto/inventory/v1/inventory.proto', { defaults: true }),
) as unknown as {
  inventory: { v1: { InventoryService: ServiceClientConstructor } };
};

describe('Inventory (e2e)', () => {
  let app: INestApplication<App>;
  let server: Server | undefined;
  let productId: string;
  let adminToken: string;
  const stock = new Map<string, number>();

  const startInventory = async ({ answers = true } = {}) => {
    server = new Server();
    server.addService(definition.inventory.v1.InventoryService.service, {
      getStock: ({ request }: Call, reply: sendUnaryData<object>) => {
        if (!answers) return;
        const items = request.productIds.map((id) => ({
          productId: id,
          available: stock.get(id) ?? 0,
        }));
        reply(null, { items });
      },
      setStock: ({ request }: Call, reply: sendUnaryData<object>) => {
        if (!answers) return;
        stock.set(request.productId, request.available);
        reply(null, { item: request });
      },
    });
    await new Promise<void>((resolve, reject) =>
      server!.bindAsync(ADDRESS, ServerCredentials.createInsecure(), (error) =>
        error ? reject(error) : resolve(),
      ),
    );
  };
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
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
    server?.forceShutdown();
    server = undefined;
    await app.close();
  });

  it('shows the stock that an admin set, zero included', async () => {
    await startInventory();
    expect((await getProduct()).available).toBe(0);

    const res = await setStock(7).expect(200);
    expect(res.body).toEqual({ data: { available: 7 } });
    expect((await getProduct()).available).toBe(7);

    await setStock(0).expect(200);
    expect((await getProduct()).available).toBe(0);
  });

  it('rejects an invalid stock and an unknown product', async () => {
    await startInventory();

    for (const available of [-1, 1.5, 1_000_001, '5', null, undefined]) {
      await setStock(available).expect(400);
    }
    const unknown = randomUUID();
    await setStock(1, unknown).expect(404);
    expect(stock.has(unknown)).toBe(false);
  });

  it('still shows the product when the inventory is down', async () => {
    expect(await getProduct()).toMatchObject({
      name: 'Phone',
      available: null,
    });

    const res = await setStock(5).expect(503);
    expect(res.body.error.code).toBe('INVENTORY_UNAVAILABLE');
  });

  it('stops waiting when the inventory does not answer', async () => {
    await startInventory({ answers: false });
    const start = Date.now();

    expect((await getProduct()).available).toBeNull();

    expect(Date.now() - start).toBeGreaterThan(1500);
    expect(Date.now() - start).toBeLessThan(4000);
  });
});
