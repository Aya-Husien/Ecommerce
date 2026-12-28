import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOrderStatusChanges1798474832316 implements MigrationInterface {
  name = 'CreateOrderStatusChanges1798474832316';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "order_status_changes" ("id" uuid NOT NULL DEFAULT uuidv7(), "order_id" uuid NOT NULL, "from_status" "public"."orders_status_enum" NOT NULL, "to_status" "public"."orders_status_enum" NOT NULL, "changed_by_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_f48e3dcc44bc80aa0f48d522019" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_status_changes" ADD CONSTRAINT "FK_98fbf25a64a4f488d2289a1b3c8" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_status_changes" ADD CONSTRAINT "FK_41a5e32f438d96a2ad7ebfa865e" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "order_status_changes" DROP CONSTRAINT "FK_41a5e32f438d96a2ad7ebfa865e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_status_changes" DROP CONSTRAINT "FK_98fbf25a64a4f488d2289a1b3c8"`,
    );
    await queryRunner.query(`DROP TABLE "order_status_changes"`);
  }
}
