import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * The rider's FTP and weight (ride-app-plan.md A4, the Ride app's Garage). Additive only: two
 * nullable columns, safe to run twice; they match users/entities/user.entity.ts
 */
export class UserProfile1791400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ftp_w integer`)
    await queryRunner.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS weight_kg double precision`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE users DROP COLUMN IF EXISTS weight_kg`)
    await queryRunner.query(`ALTER TABLE users DROP COLUMN IF EXISTS ftp_w`)
  }
}
