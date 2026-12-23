import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { User } from '../users/entities/user.entity'
import { Route } from '../routes/entities/route.entity'
import { Ride } from '../rides/entities/ride.entity'
import { Race } from '../races/entities/race.entity'
import { PresenceService } from '../presence/presence.service'
import { aggregatePresence } from '../presence/presence-aggregate'
import { METRICS, registry } from './metrics'

/** The DB totals are counted at most once a minute, whatever the scrape rate */
export const DB_COUNTS_TTL_MS = 60_000

@Injectable()
export class MetricsService {
  private readonly logger = new Logger('Metrics')
  private countedAt = 0
  private counting: Promise<void> | null = null

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Route) private readonly routes: Repository<Route>,
    @InjectRepository(Ride) private readonly rides: Repository<Ride>,
    @InjectRepository(Race) private readonly races: Repository<Race>,
    private readonly presence: PresenceService,
  ) {}

  /** The Prometheus text: refreshes the DB totals (cached 60 s) and the live presence first */
  async render(now = Date.now()): Promise<string> {
    await Promise.all([this.refreshCounts(now), this.refreshPresence(now)])
    return registry.metrics()
  }

  get contentType(): string {
    return registry.contentType
  }

  private async refreshCounts(now: number): Promise<void> {
    if (now - this.countedAt < DB_COUNTS_TTL_MS) return
    this.counting ??= this.count(now).finally(() => (this.counting = null))
    await this.counting
  }

  private async count(now: number): Promise<void> {
    try {
      const [users, routes, rides, races] = await Promise.all([
        this.users.count(),
        this.routes.count(),
        this.rides.count(),
        this.races.count(),
      ])
      METRICS.usersTotal.set(users)
      METRICS.routesTotal.set(routes)
      METRICS.ridesTotal.set(rides)
      METRICS.racesTotal.set(races)
      this.countedAt = now
    } catch (err) {
      // Keep the last values: a DB blip must not fail the scrape
      this.logger.warn(`DB counts failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  private async refreshPresence(now: number): Promise<void> {
    const agg = aggregatePresence(await this.presence.list(now))
    // Reset first: a screen nobody is on any more must drop out, not stay at its last value
    METRICS.liveSessions.reset()
    METRICS.liveTier.reset()
    METRICS.liveGeo.reset()
    for (const s of agg.sessions) METRICS.liveSessions.set(s.labels, s.value)
    for (const t of agg.tiers) METRICS.liveTier.set(t.labels, t.value)
    for (const g of agg.geo) METRICS.liveGeo.set(g.labels, g.value)
  }
}
