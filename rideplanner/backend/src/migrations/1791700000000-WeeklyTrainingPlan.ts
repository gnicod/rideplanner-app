import { MigrationInterface, QueryRunner } from 'typeorm'

export class WeeklyTrainingPlan1791700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS training_plan jsonb')
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE ride_settings DROP COLUMN IF EXISTS training_plan')
  }
}
