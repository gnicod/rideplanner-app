import { MigrationInterface, QueryRunner } from 'typeorm'

export class StravaLinkChallenges1792200000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`CREATE TABLE strava_link_challenges (
      user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      state_hash varchar NOT NULL,
      state_until timestamptz NOT NULL
    )`)
  }

  async down(db: QueryRunner) {
    await db.query('DROP TABLE strava_link_challenges')
  }
}
