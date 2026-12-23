import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { DEFAULT_LINK_LABEL } from './share-links.service'

/**
 * Copies every routes.share_token into route_share_links at boot, so links sent before
 * named links existed keep working (and get counters). Idempotent: a token already copied
 * (revoked or not) hits the unique index and is skipped, so a revoked link never comes back.
 * The old column is kept, nothing is dropped
 */
@Injectable()
export class LegacyShareTokenMigration implements OnApplicationBootstrap {
  private readonly logger = new Logger(LegacyShareTokenMigration.name)

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const rows: unknown[] = await this.dataSource.query(
        `INSERT INTO route_share_links (route_id, token, label)
         SELECT id, share_token, $1 FROM routes WHERE share_token IS NOT NULL
         ON CONFLICT (token) DO NOTHING
         RETURNING id`,
        [DEFAULT_LINK_LABEL],
      )
      if (rows.length > 0) this.logger.log(`Copied ${rows.length} legacy share token(s) into route_share_links`)
    } catch (err) {
      // Never block the boot: the links stay in routes.share_token and the next boot retries
      this.logger.error(`Legacy share token copy failed: ${(err as Error).message}`)
    }
  }
}
