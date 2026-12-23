import { createHash } from 'crypto'
import { Inject, Injectable } from '@nestjs/common'
import type { Redis } from 'ioredis'
import { SAY_THE_RIDE_CONFIG, SayTheRideConfig } from './say-the-ride.config'
import { SayTheRideError } from './say-the-ride-error'

export const CAPS_REDIS = Symbol('SAY_THE_RIDE_CAPS_REDIS')
const KEY_PREFIX = 'say-the-ride:day:'
/** A day's counters outlive the day a little, then Redis drops them */
const KEY_TTL_SECONDS = 2 * 24 * 3600

/**
 * Both counters in one atomic step: nothing is counted when either cap is reached, so a
 * refused request doesn't eat into tomorrow's budget or another rider's share.
 * Returns [1 | 0 (user cap) | -1 (global cap), userCount, globalCount]
 */
const CONSUME_SCRIPT = `
local u = tonumber(redis.call('GET', KEYS[1]) or '0')
local g = tonumber(redis.call('GET', KEYS[2]) or '0')
if u >= tonumber(ARGV[1]) then return {0, u, g} end
if g >= tonumber(ARGV[2]) then return {-1, u, g} end
u = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[3])
g = redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return {1, u, g}
`

/** The counter backend: Redis in prod, a Map in tests */
export interface CapsStore {
  consume(
    userKey: string,
    globalKey: string,
    userLimit: number,
    globalLimit: number,
    ttlSeconds: number,
  ): Promise<[number, number, number]>
}

export class RedisCapsStore implements CapsStore {
  constructor(private readonly client: Redis) {}

  async consume(userKey: string, globalKey: string, userLimit: number, globalLimit: number, ttlSeconds: number) {
    const result = (await this.client.eval(
      CONSUME_SCRIPT,
      2,
      userKey,
      globalKey,
      userLimit,
      globalLimit,
      ttlSeconds,
    )) as [number, number, number]
    return result.map(Number) as [number, number, number]
  }

  async onApplicationShutdown() {
    await this.client.quit().catch(() => this.client.disconnect())
  }
}

/** Same rule as CONSUME_SCRIPT, in memory (tests; one process only) */
export class MemoryCapsStore implements CapsStore {
  readonly counts = new Map<string, number>()

  consume(userKey: string, globalKey: string, userLimit: number, globalLimit: number) {
    const u = this.counts.get(userKey) ?? 0
    const g = this.counts.get(globalKey) ?? 0
    if (u >= userLimit) return Promise.resolve([0, u, g] as [number, number, number])
    if (g >= globalLimit) return Promise.resolve([-1, u, g] as [number, number, number])
    this.counts.set(userKey, u + 1)
    this.counts.set(globalKey, g + 1)
    return Promise.resolve([1, u + 1, g + 1] as [number, number, number])
  }
}

/** UTC day, so every pod agrees on when the counters reset */
export function dayKey(now: Date): string {
  return now.toISOString().slice(0, 10)
}

/** The Auth0 subject never lands in Redis as is: a short hash is enough to count */
export function userKeyOf(auth0Id: string): string {
  return createHash('sha256').update(auth0Id).digest('hex').slice(0, 16)
}

export interface CapsUsage {
  usedToday: number
  limit: number
}

/**
 * Per-user and global daily caps on sentences (each one is a model call plus many batch
 * routes). Fails closed: if the counters can't be read, nothing is spent
 */
@Injectable()
export class DailyCaps {
  constructor(
    @Inject(SAY_THE_RIDE_CONFIG) private readonly config: SayTheRideConfig,
    @Inject(CAPS_REDIS) private readonly store: CapsStore,
  ) {}

  async consume(userKey: string, now = new Date()): Promise<CapsUsage> {
    const day = dayKey(now)
    let result: [number, number, number]
    try {
      result = await this.store.consume(
        `${KEY_PREFIX}${day}:user:${userKey}`,
        `${KEY_PREFIX}${day}:global`,
        this.config.userDailyLimit,
        this.config.globalDailyLimit,
        KEY_TTL_SECONDS,
      )
    } catch (err) {
      throw new SayTheRideError('CAPS_UNAVAILABLE', (err as Error)?.message)
    }
    const [status, userCount] = result
    if (status === 0) throw new SayTheRideError('USER_DAILY_LIMIT')
    if (status === -1) throw new SayTheRideError('GLOBAL_DAILY_LIMIT')
    return { usedToday: userCount, limit: this.config.userDailyLimit }
  }
}
