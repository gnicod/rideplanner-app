import { MigrationInterface, QueryRunner } from 'typeorm'

/** Strava links (dark until Extended Access): one row per rider, tokens sealed by the app */
export class StravaAccounts1791200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS strava_accounts (
        user_id character varying PRIMARY KEY,
        athlete_id bigint NOT NULL,
        athlete_name character varying(120) NOT NULL DEFAULT '',
        access_token character varying NOT NULL,
        refresh_token character varying NOT NULL,
        expires_at bigint NOT NULL,
        scope character varying(200) NOT NULL DEFAULT '',
        updated_at timestamp NOT NULL DEFAULT now()
      )
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS strava_accounts`)
  }
}
