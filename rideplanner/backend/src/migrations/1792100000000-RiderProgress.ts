import { MigrationInterface, QueryRunner } from 'typeorm'

export class RiderProgress1792100000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`CREATE TABLE rider_progress (
      user_id uuid REFERENCES users(id) ON DELETE CASCADE,
      section varchar(10) NOT NULL,
      revision integer NOT NULL,
      entries jsonb NOT NULL,
      PRIMARY KEY (user_id, section)
    )`)
    await db.query('ALTER TABLE rides ADD COLUMN achievements jsonb')
  }

  async down(db: QueryRunner) {
    await db.query('ALTER TABLE rides DROP COLUMN achievements')
    await db.query('DROP TABLE rider_progress')
  }
}
