import { MigrationInterface, QueryRunner } from 'typeorm'

export class IntervalsCalendarRead1792000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE intervals_accounts ADD COLUMN calendar_read boolean NOT NULL DEFAULT false')
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE intervals_accounts DROP COLUMN calendar_read')
  }
}
