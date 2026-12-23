import { MigrationInterface, QueryRunner } from 'typeorm'

/** The around-the-world ride's progress, shared across the rider's browsers. Additive only */
export class AroundJournal1791800000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS around_journal jsonb')
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE ride_settings DROP COLUMN IF EXISTS around_journal')
  }
}
