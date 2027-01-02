import {
  loadPackageDefinition,
  type sendUnaryData,
  Server,
  ServerCredentials,
  type ServerUnaryCall,
  type ServiceClientConstructor,
} from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';

type Call<T> = ServerUnaryCall<T, object>;
type Reply = sendUnaryData<object>;
type Item = { productId: string; quantity: number };

const definition = loadPackageDefinition(
  loadSync('proto/inventory/v1/inventory.proto', { defaults: true }),
) as unknown as {
  inventory: { v1: { InventoryService: ServiceClientConstructor } };
};

export class FakeInventory {
  readonly stock = new Map<string, number>();
  readonly reserved = new Map<string, Item[]>();
  losesAnswers = false;
  url = 'localhost:0';
  private server?: Server;

  async start(): Promise<void> {
    const server = new Server();
    server.addService(definition.inventory.v1.InventoryService.service, {
      getStock: ({ request }: Call<{ productIds: string[] }>, reply: Reply) =>
        this.answer(reply, { items: request.productIds.map(this.itemOf) }),
      setStock: (
        { request }: Call<{ productId: string; available: number }>,
        reply: Reply,
      ) => {
        this.stock.set(request.productId, request.available);
        this.answer(reply, { item: request });
      },
      reserve: (
        { request }: Call<{ orderId: string; items: Item[] }>,
        reply: Reply,
      ) => {
        const insufficient = request.items
          .filter((item) => this.availableOf(item.productId) < item.quantity)
          .map((item) => this.itemOf(item.productId));
        if (insufficient.length === 0) {
          this.reserved.set(request.orderId, request.items);
          this.move(request.items, -1);
        }
        const reserved = insufficient.length === 0;
        this.answer(reply, { reserved, insufficient });
      },
      release: ({ request }: Call<{ orderId: string }>, reply: Reply) => {
        this.move(this.reserved.get(request.orderId) ?? [], 1);
        this.reserved.delete(request.orderId);
        this.answer(reply, {});
      },
    });
    const port = await new Promise<number>((resolve, reject) =>
      server.bindAsync(
        this.url,
        ServerCredentials.createInsecure(),
        (error, bound) => (error ? reject(error) : resolve(bound)),
      ),
    );
    this.url = `localhost:${port}`;
    this.server = server;
  }

  stop(): void {
    this.server?.forceShutdown();
    this.server = undefined;
  }

  private answer(reply: Reply, response: object): void {
    if (!this.losesAnswers) reply(null, response);
  }

  private availableOf(productId: string): number {
    return this.stock.get(productId) ?? 0;
  }

  private readonly itemOf = (productId: string) => ({
    productId,
    available: this.availableOf(productId),
  });

  private move(items: Item[], direction: 1 | -1): void {
    for (const { productId, quantity } of items) {
      this.stock.set(
        productId,
        this.availableOf(productId) + direction * quantity,
      );
    }
  }
}
