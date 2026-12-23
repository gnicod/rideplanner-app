import { MigrationInterface, QueryRunner } from 'typeorm'

export class IntervalsAccounts1791600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS intervals_accounts (
        auth0_id varchar PRIMARY KEY,
        athlete_id varchar,
        personal boolean NOT NULL DEFAULT false,
        access_token text,
        state_hash varchar,
        state_until timestamptz
      )
    `)
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE IF EXISTS intervals_accounts')
  }
}
