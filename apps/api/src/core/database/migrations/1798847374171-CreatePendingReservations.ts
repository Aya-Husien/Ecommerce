import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePendingReservations1798847374171 implements MigrationInterface {
  name = 'CreatePendingReservations1798847374171';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "pending_reservations" ("order_id" uuid NOT NULL DEFAULT uuidv7(), "release_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_e9f86812eaefce9e2f0fffc4e22" PRIMARY KEY ("order_id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "pending_reservations"`);
  }
}
