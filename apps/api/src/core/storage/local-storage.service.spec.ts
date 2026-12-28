import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalStorageService } from './local-storage.service.js';

describe('LocalStorageService', () => {
  let uploadsDir: string;
  let storage: LocalStorageService;

  beforeEach(async () => {
    uploadsDir = await mkdtemp(join(tmpdir(), 'ecommerce-storage-'));
    storage = new LocalStorageService({ uploadsDir });
  });

  afterEach(async () => {
    await rm(uploadsDir, { recursive: true });
  });

  it('saves a file and creates its folder', async () => {
    await storage.save('products/a.png', Buffer.from('content'));

    const saved = await readFile(join(uploadsDir, 'products', 'a.png'), 'utf8');
    expect(saved).toBe('content');
  });

  it('deletes only the given file', async () => {
    await storage.save('products/a.png', Buffer.from('a'));
    await storage.save('products/b.png', Buffer.from('b'));

    await storage.delete('products/a.png');

    expect(await readdir(join(uploadsDir, 'products'))).toEqual(['b.png']);
  });

  it('accepts deleting a file that does not exist', async () => {
    await expect(storage.delete('products/x.png')).resolves.toBeUndefined();
  });

  it('builds the public URL of a file', () => {
    expect(storage.urlFor('products/a.png')).toBe('/uploads/products/a.png');
  });
});
