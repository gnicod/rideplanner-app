import { MigrationInterface, QueryRunner } from 'typeorm'

export class InitialSchema1706800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Enable PostGIS extension
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS postgis`)

    // Note: Tables will be created automatically by TypeORM synchronize in dev
    // This migration ensures PostGIS is available
    // In production, set synchronize: false and generate proper migrations
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP EXTENSION IF EXISTS postgis CASCADE`)
  }
}
