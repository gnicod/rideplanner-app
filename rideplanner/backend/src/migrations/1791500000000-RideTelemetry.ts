import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Ride telemetry batches (RT1). Additive only, safe to run twice; matches
 * ride-telemetry/entities/ride-telemetry-batch.entity.ts (rows are deleted after 30 days)
 */
export class RideTelemetry1791500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS ride_telemetry_batches (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_sub varchar(128) NOT NULL,
        ride_key varchar(128) NOT NULL,
        app_version varchar(32) NOT NULL,
        device varchar(200) NOT NULL,
        world varchar(8) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        samples jsonb NOT NULL,
        events jsonb NOT NULL,
        marks jsonb NOT NULL
      )`)
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_ride_telemetry_user_sub" ON ride_telemetry_batches (user_sub)`,
    )
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_ride_telemetry_created_at" ON ride_telemetry_batches (created_at)`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS ride_telemetry_batches`)
  }
}
