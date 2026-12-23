import { Logger } from '@nestjs/common'
import { Redis } from 'ioredis'

/**
 * A small JSON cache for the 3D world's data endpoints (landcover, weather, satellite tint):
 * Redis with a TTL when REDIS_URL answers, a bounded in-memory map otherwise (per pod). Identical
 * asks in flight share one computation. Never throws on a cache failure: it only recomputes
 */
export class JsonCache<T> {
  private readonly logger: Logger
  private redis: Redis | null = null
  private readonly memory = new Map<string, { value: T; expires: number }>()
  private readonly inflight = new Map<string, Promise<T>>()

  constructor(
    name: string,
    private readonly ttlS: number,
    private readonly memoryMax = 24,
    redisUrl = process.env.REDIS_URL,
  ) {
    this.logger = new Logger(name)
    if (redisUrl) {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
      })
      this.redis.on('error', () => undefined)
      this.redis
        .connect()
        .catch((err: Error) => this.logger.warn(`Redis unavailable, cache kept in memory: ${err.message}`))
    }
  }

  /** The cached value for `key`, else `compute()` stored for the TTL */
  async get(key: string, compute: () => Promise<T>): Promise<T> {
    const hit = await this.read(key)
    if (hit !== null) return hit
    let p = this.inflight.get(key)
    if (!p) {
      p = compute().finally(() => this.inflight.delete(key))
      this.inflight.set(key, p)
    }
    const value = await p
    await this.write(key, value)
    return value
  }

  close(): void {
    this.redis?.disconnect()
  }

  private async read(key: string): Promise<T | null> {
    const m = this.memory.get(key)
    if (m && m.expires > Date.now()) return m.value
    if (m) this.memory.delete(key)
    if (this.redis?.status !== 'ready') return null
    try {
      const s = await this.redis.get(key)
      return s ? (JSON.parse(s) as T) : null
    } catch {
      return null
    }
  }

  private async write(key: string, value: T): Promise<void> {
    if (this.redis?.status === 'ready') {
      try {
        await this.redis.set(key, JSON.stringify(value), 'EX', this.ttlS)
        return
      } catch {
        // Fall through to memory
      }
    }
    if (this.memory.size >= this.memoryMax) this.memory.delete(this.memory.keys().next().value as string)
    this.memory.set(key, { value, expires: Date.now() + this.ttlS * 1000 })
  }
}
