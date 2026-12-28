import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductImage1798472462823 implements MigrationInterface {
  name = 'AddProductImage1798472462823';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" ADD "image_key" character varying(255)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "image_key"`);
  }
}
