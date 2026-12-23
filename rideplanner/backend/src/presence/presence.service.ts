import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { Redis } from 'ioredis'
import { METRICS } from '../metrics/metrics'
import { PresenceBeatDto } from './dto/presence-beat.dto'
import type { PresenceEntry } from './presence-aggregate'
import { MemoryPresenceStore, PresenceStore, RedisPresenceStore } from './presence-store'

/**
 * Live presence: Redis when REDIS_URL answers (shared by every replica), memory otherwise.
 * Never throws: presence must not disturb a rider, nor fail a scrape
 */
@Injectable()
export class PresenceService implements OnModuleDestroy {
  private readonly logger = new Logger('Presence')
  private readonly memory = new MemoryPresenceStore()
  private readonly redis: Redis | null = null
  private readonly redisStore: PresenceStore | null = null

  constructor() {
    const url = process.env.REDIS_URL
    if (!url) return
    this.redis = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
    })
    this.redis.on('error', () => undefined)
    this.redis
      .connect()
      .catch((err: Error) => this.logger.warn(`Redis unavailable, presence kept in memory: ${err.message}`))
    this.redisStore = new RedisPresenceStore(this.redis)
  }

  private get store(): PresenceStore {
    return this.redis?.status === 'ready' && this.redisStore ? this.redisStore : this.memory
  }

  async beat(dto: PresenceBeatDto, signedIn: boolean, ip: string, now = Date.now()): Promise<void> {
    const entry: PresenceEntry = {
      app: dto.app,
      screen: dto.screen,
      device: dto.device,
      signedIn,
      ...(dto.mode ? { mode: dto.mode } : {}),
      ...(dto.tier ? { tier: dto.tier } : {}),
      ...(dto.geohash ? { geohash: dto.geohash } : {}),
    }
    try {
      if (await this.store.beat(dto.sid, entry, ip, now)) METRICS.presenceBeats.inc({ app: dto.app })
    } catch {
      // Dropped beat: the tab sends another one in 30 s
    }
  }

  async list(now = Date.now()): Promise<PresenceEntry[]> {
    try {
      return await this.store.list(now)
    } catch {
      return []
    }
  }

  onModuleDestroy() {
    this.redis?.disconnect()
  }
}
