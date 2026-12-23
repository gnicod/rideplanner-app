import { MigrationInterface, QueryRunner } from 'typeorm'

/** Indoor rides (step 2, B3): one row per uploaded ride, and the per-rider heart-rate opt-in */
export class IndoorRides1791100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS rides (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id character varying NOT NULL,
        client_id character varying(64) NOT NULL,
        route_key character varying(64) NOT NULL,
        route_id uuid,
        started_at timestamptz NOT NULL,
        moving_s double precision NOT NULL,
        distance_m double precision NOT NULL,
        start_dist double precision NOT NULL DEFAULT 0,
        difficulty double precision NOT NULL DEFAULT 1,
        erg boolean NOT NULL DEFAULT false,
        has_hr boolean NOT NULL DEFAULT false,
        track jsonb NOT NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_rides_user_client" UNIQUE (user_id, client_id)
      )
    `)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_rides_user_id" ON rides (user_id)`)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_rides_route_key" ON rides (route_key)`)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS ride_settings (
        user_id character varying PRIMARY KEY,
        save_hr boolean NOT NULL DEFAULT false,
        updated_at timestamp NOT NULL DEFAULT now()
      )
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS ride_settings`)
    await queryRunner.query(`DROP TABLE IF EXISTS rides`)
  }
}
