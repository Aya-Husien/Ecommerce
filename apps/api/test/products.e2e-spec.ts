import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { serveUploads } from './../src/core/storage/serve-uploads.js';
import { StorageService } from './../src/core/storage/storage.service.js';
import { CategoriesService } from './../src/products/categories.service.js';
import { Category } from './../src/products/category.entity.js';
import { Product } from './../src/products/product.entity.js';
import { UserRole } from './../src/users/user.entity.js';

describe('Products (e2e)', () => {
  let app: NestExpressApplication;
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

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    serveUploads(app);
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
        imageUrl: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      const read = await get(`products/${added.body.data.id}`).expect(200);
      expect(read.body.data).toEqual({ ...added.body.data, available: null });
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

  describe('product image', () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const folder = join(process.env.UPLOADS_DIR ?? '', 'products');
    const savedFiles = () => (existsSync(folder) ? readdirSync(folder) : []);

    const upload = (
      categoryId: string,
      content: Buffer,
      filename: string,
      token = adminToken,
    ) =>
      request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${token}`)
        .field(productIn(categoryId))
        .attach('image', content, filename);

    let filesBefore: string[];

    beforeEach(() => {
      filesBefore = savedFiles();
    });

    it('saves the image under a new name and serves it to everyone', async () => {
      const category = await addCategory();

      const res = await upload(category.id, png, '../../evil.html').expect(201);

      const { id, imageUrl } = res.body.data;
      expect(imageUrl).toMatch(/^\/uploads\/products\/[0-9a-f-]{36}\.png$/);
      const image = await request(app.getHttpServer()).get(imageUrl);
      expect(image.status).toBe(200);
      expect(image.headers['content-type']).toBe('image/png');
      expect(image.body).toEqual(png);

      const read = await get(`products/${id}`).expect(200);
      expect(read.body.data.imageUrl).toBe(imageUrl);
      const list = await get('products').expect(200);
      expect(list.body.data[0].imageUrl).toBe(imageUrl);

      await app.get(StorageService).delete(imageUrl.replace('/uploads/', ''));
    });

    it.each([
      ['a text file named photo.png', Buffer.from('not an image')],
      ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
      ['a GIF', Buffer.from('R0lGODlhAQABAAAAACw=', 'base64')],
    ])('rejects %s', async (_name, content) => {
      const category = await addCategory();

      const res = await upload(category.id, content, 'photo.png').expect(400);

      expect(res.body.error.code).toBe('INVALID_IMAGE');
      expect(savedFiles()).toEqual(filesBefore);
      expect(await products.count()).toBe(0);
    });

    it('rejects an image above 5 MB', async () => {
      const category = await addCategory();
      const large = Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]);

      const res = await upload(category.id, large, 'photo.png').expect(413);

      expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
      expect(savedFiles()).toEqual(filesBefore);
    });

    it('rejects a customer', async () => {
      const category = await addCategory();

      await upload(category.id, png, 'photo.png', customerToken).expect(403);

      expect(savedFiles()).toEqual(filesBefore);
    });

    it('deletes the saved image when the product cannot be saved', async () => {
      const save = vi.spyOn(app.get(StorageService), 'save');
      vi.spyOn(app.get(CategoriesService), 'exists').mockResolvedValue(true);

      const res = await upload(randomUUID(), png, 'photo.png').expect(400);

      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
      expect(save).toHaveBeenCalledOnce();
      expect(savedFiles()).toEqual(filesBefore);
    });
  });

  describe('product changes', () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const jpg = Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex');

    let product: { id: string; imageUrl: string };
    let otherCategoryId: string;

    const send = (
      method: 'patch' | 'delete',
      path: string,
      token = adminToken,
    ) =>
      request(app.getHttpServer())
        [method](`/api/v1/products/${path}`)
        .set('Authorization', `Bearer ${token}`);
    const patch = (body: object) => send('patch', product.id).send(body);
    const read = async () =>
      (await get(`products/${product.id}`).expect(200)).body.data;
    const imageStatus = async (url: string) =>
      (await request(app.getHttpServer()).get(url)).status;

    beforeEach(async () => {
      const { id: categoryId } = await addCategory();
      otherCategoryId = (await addCategory({ name: 'Books', slug: 'books' }))
        .id;
      const res = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .field(productIn(categoryId))
        .attach('image', png, 'photo.png')
        .expect(201);
      product = res.body.data;
    });

    afterEach(async () => {
      vi.restoreAllMocks();
      await send('delete', `${product.id}/image`).expect(204);
    });

    it('changes only the fields that were sent', async () => {
      const res = await patch({ price: '25.50' }).expect(200);

      expect(res.body.data).toEqual({
        ...product,
        price: '25.50',
        updatedAt: expect.any(String),
      });
      expect(await read()).toEqual({ ...res.body.data, available: null });
      expect(await imageStatus(product.imageUrl)).toBe(200);
    });

    it('moves a product to another category', async () => {
      const res = await patch({ categoryId: otherCategoryId }).expect(200);
      expect(res.body.data.category.slug).toBe('books');
    });

    it('replaces the image together with a field and deletes the old one', async () => {
      const res = await send('patch', product.id)
        .field('name', 'New name')
        .attach('image', jpg, 'photo.jpg')
        .expect(200);

      const { name, price, imageUrl } = res.body.data;
      expect({ name, price }).toEqual({ name: 'New name', price: '19.99' });
      expect(imageUrl).toMatch(/\.jpg$/);
      expect(await imageStatus(imageUrl)).toBe(200);
      expect(await imageStatus(product.imageUrl)).toBe(404);
    });

    it('keeps the old image when the change cannot be saved', async () => {
      const storage = app.get(StorageService);
      const save = vi.spyOn(storage, 'save');
      vi.spyOn(app.get(CategoriesService), 'exists').mockResolvedValue(true);

      const res = await send('patch', product.id)
        .field('categoryId', randomUUID())
        .attach('image', jpg, 'photo.jpg')
        .expect(400);

      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
      const newImageUrl = storage.urlFor(save.mock.calls[0][0]);
      expect(await imageStatus(newImageUrl)).toBe(404);
      expect((await read()).imageUrl).toBe(product.imageUrl);
      expect(await imageStatus(product.imageUrl)).toBe(200);
    });

    it.each([
      [{}, 'NOTHING_TO_UPDATE'],
      [{ price: '0' }, 'VALIDATION_FAILED'],
      [{ price: null }, 'VALIDATION_FAILED'],
      [{ imageKey: 'products/x.png' }, 'VALIDATION_FAILED'],
      [{ categoryId: randomUUID() }, 'CATEGORY_NOT_FOUND'],
    ])('rejects the change %j with %s', async (body, code) => {
      const res = await patch(body).expect(400);

      expect(res.body.error.code).toBe(code);
      expect(await read()).toEqual({ ...product, available: null });
    });

    it('deletes the image, and accepts doing it again', async () => {
      await send('delete', `${product.id}/image`).expect(204);
      await send('delete', `${product.id}/image`).expect(204);

      expect((await read()).imageUrl).toBeNull();
      expect(await imageStatus(product.imageUrl)).toBe(404);
    });

    it('still succeeds when the old file cannot be deleted', async () => {
      const storage = app.get(StorageService);
      const failing = vi
        .spyOn(storage, 'delete')
        .mockRejectedValue(new Error('disk error'));

      await send('delete', `${product.id}/image`).expect(204);

      expect((await read()).imageUrl).toBeNull();
      failing.mockRestore();
      await storage.delete(product.imageUrl.replace('/uploads/', ''));
    });

    it('returns 404 for a product that does not exist', async () => {
      const id = randomUUID();

      await send('patch', id).send({ name: 'X' }).expect(404);
      await send('delete', `${id}/image`).expect(404);
    });

    it('is for admins only', async () => {
      await send('patch', product.id, customerToken).send({}).expect(403);
      await send('delete', `${product.id}/image`, customerToken).expect(403);
      expect(await read()).toEqual({ ...product, available: null });
    });
  });

  describe('product list', () => {
    const names = (res: request.Response) =>
      res.body.data.map((product: Product) => product.name);

    beforeEach(async () => {
      const { id: phonesId } = await addCategory();
      const { id: booksId } = await addCategory({
        name: 'Books',
        slug: 'books',
      });
      const rows = [
        { name: 'A', price: '100.00', categoryId: phonesId },
        { name: 'B', price: '9.50', categoryId: phonesId },
        { name: 'C', price: '20.00', categoryId: booksId },
        { name: 'D', price: '20.00', categoryId: phonesId },
        { name: 'E', price: '20.00', categoryId: phonesId },
      ];
      for (const row of rows) {
        await products.insert({ description: '', ...row });
      }
    });

    it('returns the newest first with default paging and the category', async () => {
      const res = await get('products').expect(200);

      expect(names(res)).toEqual(['E', 'D', 'C', 'B', 'A']);
      expect(res.body.meta).toEqual({
        page: 1,
        limit: 20,
        total: 5,
        totalPages: 1,
      });
      expect(res.body.data[2].category.slug).toBe('books');
    });

    it.each([
      ['newest', ['E', 'D', 'C', 'B', 'A']],
      ['price_asc', ['B', 'E', 'D', 'C', 'A']],
      ['price_desc', ['A', 'E', 'D', 'C', 'B']],
    ])('sorts by %s', async (sort, expected) => {
      const res = await get(`products?sort=${sort}`).expect(200);
      expect(names(res)).toEqual(expected);
    });

    it('shows every product once across pages, even with equal prices', async () => {
      const pages = [];
      for (const page of [1, 2, 3]) {
        const res = await get(
          `products?sort=price_asc&limit=2&page=${page}`,
        ).expect(200);
        expect(res.body.meta).toEqual({
          page,
          limit: 2,
          total: 5,
          totalPages: 3,
        });
        pages.push(names(res));
      }
      expect(pages).toEqual([['B', 'E'], ['D', 'C'], ['A']]);
    });

    it('combines the category filter with sort and pages', async () => {
      const res = await get(
        'products?category=phones&sort=price_desc&limit=3&page=1',
      ).expect(200);

      expect(names(res)).toEqual(['A', 'E', 'D']);
      expect(res.body.meta).toMatchObject({ total: 4, totalPages: 2 });
    });

    it.each([
      ['an unknown category', 'category=nothing', 0],
      ['a page after the last one', 'page=50', 5],
    ])('returns an empty list for %s', async (_name, query, total) => {
      const res = await get(`products?${query}`).expect(200);

      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(total);
    });

    it.each([
      'page=0',
      'page=abc',
      'page=1.5',
      'page=1000000000000000000',
      'limit=0',
      'limit=101',
      'sort=password',
      'category=a&category=b',
      'unknown=1',
    ])('rejects ?%s', async (query) => {
      const res = await get(`products?${query}`).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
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
