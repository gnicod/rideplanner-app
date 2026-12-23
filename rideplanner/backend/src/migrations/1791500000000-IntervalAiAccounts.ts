import { MigrationInterface, QueryRunner } from 'typeorm'

/** IntervalAI links (today's workout): one row per rider, tokens sealed by the app */
export class IntervalAiAccounts1791500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS intervalai_accounts (
        auth0_id character varying PRIMARY KEY,
        email character varying(320) NOT NULL DEFAULT '',
        refresh_token character varying NOT NULL,
        access_token character varying NOT NULL,
        access_expires_at bigint NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      )
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS intervalai_accounts`)
  }
}
