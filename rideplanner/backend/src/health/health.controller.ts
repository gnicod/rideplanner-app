import { Controller, Get, Header, Logger, Res } from '@nestjs/common'
import type { Response } from 'express'
import { DataSource } from 'typeorm'

// Readiness probe of the backend Deployment (k8s/backend.yaml). A rolling update only sends
// riders to a new pod once this answers 200, and only then stops the old one.
// Public on purpose: no guard, no throttler (both are per-controller, never global).
// Redis is not checked: the app works without it (rate-limit counters fall back to memory),
// so a Redis blip must not take every pod out of the Service.

export const DB_CHECK_TIMEOUT_MS = 2_000
const FAILURE_LOG_INTERVAL_MS = 60_000

export interface HealthBody {
  status: 'ok' | 'error'
}

@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health')
  private lastFailureLog = 0

  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthBody> {
    try {
      await this.pingDatabase()
      return { status: 'ok' }
    } catch (err) {
      // A 503 rather than a thrown exception: probe failures are not errors for Sentry
      this.logFailure(err)
      res.status(503)
      return { status: 'error' }
    }
  }

  private async pingDatabase(): Promise<void> {
    if (!this.dataSource.isInitialized) throw new Error('database not initialized')
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`database did not answer in ${DB_CHECK_TIMEOUT_MS} ms`)),
        DB_CHECK_TIMEOUT_MS,
      )
    })
    try {
      await Promise.race([this.dataSource.query('SELECT 1'), timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  private logFailure(err: unknown) {
    const now = Date.now()
    if (now - this.lastFailureLog < FAILURE_LOG_INTERVAL_MS) return
    this.lastFailureLog = now
    this.logger.warn(`Health check failed: ${err instanceof Error ? err.message : String(err)}`)
  }
}
