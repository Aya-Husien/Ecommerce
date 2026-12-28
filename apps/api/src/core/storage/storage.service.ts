export abstract class StorageService {
  abstract save(key: string, content: Buffer): Promise<void>;
  abstract delete(key: string): Promise<void>;
  abstract urlFor(key: string): string;
}
