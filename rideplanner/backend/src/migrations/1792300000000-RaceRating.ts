import { MigrationInterface, QueryRunner } from 'typeorm'

export class RaceRating1792300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS race_efforts jsonb')
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE ride_settings DROP COLUMN IF EXISTS race_efforts')
  }
}
