import { MigrationInterface, QueryRunner } from 'typeorm'

export class StravaUploads1791900000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query('ALTER TABLE rides ADD COLUMN finished_trainer boolean NOT NULL DEFAULT false')
    await db.query(`CREATE TABLE strava_uploads (
      ride_id uuid PRIMARY KEY REFERENCES rides(id) ON DELETE CASCADE,
      phase varchar NOT NULL DEFAULT 'ready',
      upload_id varchar, activity_id varchar,
      state_hash varchar, state_until timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`)
  }

  async down(db: QueryRunner) {
    await db.query('DROP TABLE strava_uploads')
    await db.query('ALTER TABLE rides DROP COLUMN finished_trainer')
  }
}
