import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderIdempotencyKey1798851412194 implements MigrationInterface {
  name = 'AddOrderIdempotencyKey1798851412194';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD "idempotency_key" uuid`);
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "UQ_7198248833b8f79e09ffb9138af" UNIQUE ("user_id", "idempotency_key")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "UQ_7198248833b8f79e09ffb9138af"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN "idempotency_key"`,
    );
  }
}
