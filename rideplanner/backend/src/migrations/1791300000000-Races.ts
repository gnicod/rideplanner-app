import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Races (ride-app-plan.md A2): one row per one-day or stage race against AI riders. Additive
 * only (a new table and its index), safe to run twice; the columns match entities/race.entity.ts
 */
export class Races1791300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS races (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id character varying NOT NULL,
        client_id character varying(64) NOT NULL,
        name character varying(80) NOT NULL,
        kind character varying(16) NOT NULL,
        status character varying(16) NOT NULL DEFAULT 'active',
        config jsonb NOT NULL,
        stages jsonb NOT NULL,
        state jsonb NOT NULL,
        results jsonb NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_races_user_client" UNIQUE (user_id, client_id)
      )
    `)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_races_user_id" ON races (user_id)`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS races`)
  }
}
