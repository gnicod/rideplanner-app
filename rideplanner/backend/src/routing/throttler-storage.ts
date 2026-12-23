import { randomUUID } from 'crypto'
import { Logger, OnApplicationShutdown } from '@nestjs/common'
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler'
import { Redis } from 'ioredis'

// Rate-limit counters live in Redis so every backend pod shares them: with in-memory
// counters, N pods would let each client through N times the limit. If Redis can't be
// reached at boot, the counters fall back to memory (right for a single pod, which is
// what we run today) and a warning is logged. A Redis error after boot falls back to
// memory for that request instead of failing the rider's route.

const KEY_PREFIX = 'throttle:'
const CONNECT_TIMEOUT_MS = 2_000
const ERROR_LOG_INTERVAL_MS = 60_000

/**
 * Sliding window, the same rule as @nestjs/throttler's in-memory storage: each hit counts
 * for `ttl` ms. Hit `limit + 1` blocks the key for `blockDuration` ms (when > 0) and resets
 * its hits, or, without a block duration, until the oldest hit expires.
 * Uses the Redis clock, so pods with skewed clocks agree.
 * Returns [totalHits, msToExpire, isBlocked (0/1), msToBlockExpire]
 */
const INCREMENT_SCRIPT = `
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local block = tonumber(ARGV[3])
local member = ARGV[4]
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local blockLeft = redis.call('PTTL', blockKey)
if blockLeft > 0 then
  return {limit + 1, blockLeft, 1, blockLeft}
end

redis.call('ZREMRANGEBYSCORE', hitsKey, '-inf', now)
local hits = redis.call('ZCARD', hitsKey)
if hits >= limit then
  if block > 0 then
    redis.call('SET', blockKey, '1', 'PX', block)
    redis.call('DEL', hitsKey)
    return {hits + 1, block, 1, block}
  end
  local oldest = redis.call('ZRANGE', hitsKey, 0, 0, 'WITHSCORES')
  local left = tonumber(oldest[2]) - now
  return {hits + 1, left, 1, left}
end

redis.call('ZADD', hitsKey, now + ttl, member)
redis.call('PEXPIRE', hitsKey, ttl)
local oldest = redis.call('ZRANGE', hitsKey, 0, 0, 'WITHSCORES')
return {hits + 1, tonumber(oldest[2]) - now, 0, 0}
`

type RedisWithIncrement = Redis & {
  throttleIncrement(
    hitsKey: string,
    blockKey: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    member: string,
  ): Promise<[number, number, number, number]>
}

export class RedisThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly logger = new Logger('RoutingThrottler')
  private readonly fallback = new ThrottlerStorageService()
  private lastErrorLog = 0

  constructor(private readonly client: RedisWithIncrement) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string) {
    const base = `${KEY_PREFIX}${throttlerName}:${key}`
    try {
      const [totalHits, msToExpire, blocked, msToBlockExpire] = await this.client.throttleIncrement(
        `${base}:hits`,
        `${base}:block`,
        ttl,
        limit,
        blockDuration,
        randomUUID(),
      )
      return {
        totalHits,
        timeToExpire: Math.ceil(msToExpire / 1000),
        isBlocked: blocked === 1,
        timeToBlockExpire: Math.ceil(msToBlockExpire / 1000),
      }
    } catch (err) {
      this.logError('Redis rate-limit counter failed, counting in memory for now', err)
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName)
    }
  }

  logError(message: string, err: unknown) {
    const now = Date.now()
    if (now - this.lastErrorLog < ERROR_LOG_INTERVAL_MS) return
    this.lastErrorLog = now
    this.logger.warn(`${message}: ${(err as Error)?.message ?? err}`)
  }

  async onApplicationShutdown() {
    this.fallback.onApplicationShutdown()
    await this.client.quit().catch(() => this.client.disconnect())
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * Redis-backed counters when REDIS_URL answers, in-memory ones otherwise.
 * The in-memory storage is created here (not left to ThrottlerModule) so both paths are
 * shut down the same way by Nest: no timer or socket outlives app.close()
 */
export async function createThrottlerStorage(
  redisUrl = process.env.REDIS_URL,
  keyPrefix = '',
): Promise<ThrottlerStorage> {
  const logger = new Logger('RoutingThrottler')
  if (!redisUrl) {
    logger.warn('REDIS_URL is not set: rate-limit counters are kept in memory (per pod)')
    return new ThrottlerStorageService()
  }

  const client = new Redis(redisUrl, {
    // Tests use a per-run prefix; ioredis applies it to the script's KEYS too
    keyPrefix,
    lazyConnect: true,
    connectTimeout: CONNECT_TIMEOUT_MS,
    // Fail fast instead of queueing: a rider's route must not wait on the rate limiter
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    // No reconnect loop while booting: a failed first connect ends the client cleanly
    // (disconnect() on an already closed socket leaves a 2 s timer behind)
    retryStrategy: () => null,
  }) as RedisWithIncrement
  client.defineCommand('throttleIncrement', { numberOfKeys: 2, lua: INCREMENT_SCRIPT })
  // Without a listener every failed attempt is an unhandled 'error' event
  let onError: ((err: Error) => void) | null = null
  client.on('error', (err: Error) => onError?.(err))

  try {
    await withTimeout(client.connect(), CONNECT_TIMEOUT_MS + 500)
    await withTimeout(client.ping(), CONNECT_TIMEOUT_MS)
  } catch (err) {
    if (client.status !== 'end') client.disconnect()
    logger.warn(
      `Redis unreachable at boot (${(err as Error)?.message ?? err}): rate-limit counters are kept in memory (per pod)`,
    )
    return new ThrottlerStorageService()
  }

  // Up and running: reconnect on its own after a Redis restart
  client.options.retryStrategy = (times) => Math.min(times * 200, 2_000)
  const storage = new RedisThrottlerStorage(client)
  onError = (err) => storage.logError('Redis connection error', err)
  logger.log('Rate-limit counters are kept in Redis')
  return storage
}
