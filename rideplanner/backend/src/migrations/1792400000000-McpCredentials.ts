import type { MigrationInterface, QueryRunner } from 'typeorm'

export class McpCredentials1792400000000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`CREATE TABLE mcp_credentials (
      id varchar PRIMARY KEY, kind varchar NOT NULL, owner uuid REFERENCES users(id) ON DELETE CASCADE, access varchar,
      until timestamptz, family varchar, expires timestamptz NOT NULL, data jsonb NOT NULL
    )`)
    for (const column of ['owner', 'access', 'family', 'expires']) {
      await query.query(`CREATE INDEX mcp_by_${column} ON mcp_credentials ("${column}")`)
    }
  }
  async down(query: QueryRunner) {
    await query.query('DROP TABLE mcp_credentials')
  }
}
