import { createHash } from 'crypto'
import type { Redis } from 'ioredis'
import type { PresenceEntry } from './presence-aggregate'

/** A tab not heard from for 90 s is gone (beats come every 30 s while it is visible) */
export const PRESENCE_TTL_MS = 90_000
/** New tabs beyond this many live ones are ignored */
export const PRESENCE_MAX_LIVE = 5000
/** One beat per tab per 5 s (the client debounces screen changes by 2 s, beats every 30 s) */
export const PRESENCE_SID_INTERVAL_MS = 5_000
/** Beats per IP per minute: a family or an office behind one address, not a script */
export const PRESENCE_IP_PER_MIN = 60

export interface PresenceStore {
  /** False when the beat is dropped (rate limit or cap): the caller still answers 204 */
  beat(sid: string, entry: PresenceEntry, ip: string, now: number): Promise<boolean>
  /** The tabs heard from in the last 90 s */
  list(now: number): Promise<PresenceEntry[]>
}

/** Per pod, when Redis is not there (dev, tests) */
export class MemoryPresenceStore implements PresenceStore {
  private readonly live = new Map<string, { entry: PresenceEntry; at: number }>()
  private readonly ips = new Map<string, { count: number; reset: number }>()

  constructor(private readonly maxLive = PRESENCE_MAX_LIVE) {}

  beat(sid: string, entry: PresenceEntry, ip: string, now: number): Promise<boolean> {
    return Promise.resolve(this.beatNow(sid, entry, ip, now))
  }

  list(now: number): Promise<PresenceEntry[]> {
    this.prune(now)
    return Promise.resolve([...this.live.values()].map((v) => v.entry))
  }

  private beatNow(sid: string, entry: PresenceEntry, ip: string, now: number): boolean {
    this.prune(now)
    const prev = this.live.get(sid)
    if (prev && now - prev.at < PRESENCE_SID_INTERVAL_MS) return false
    const slot = this.ips.get(ip)
    if (!slot || slot.reset <= now) this.ips.set(ip, { count: 1, reset: now + 60_000 })
    else if (++slot.count > PRESENCE_IP_PER_MIN) return false
    if (!prev && this.live.size >= this.maxLive) return false
    this.live.set(sid, { entry, at: now })
    return true
  }

  private prune(now: number) {
    for (const [sid, v] of this.live) if (now - v.at >= PRESENCE_TTL_MS) this.live.delete(sid)
    if (this.ips.size > 10_000) for (const [ip, v] of this.ips) if (v.reset <= now) this.ips.delete(ip)
  }
}

const LIVE = 'presence:live'
const entryKey = (sid: string) => `presence:s:${sid}`
// The IP is only a rate-limit bucket: hashed, kept 60 s
const ipKey = (ip: string) => `presence:ip:${createHash('sha1').update(ip).digest('hex').slice(0, 16)}`

/** Shared by every replica: one key per tab (90 s TTL) plus a sorted set of last-seen times */
export class RedisPresenceStore implements PresenceStore {
  constructor(
    private readonly redis: Redis,
    private readonly maxLive = PRESENCE_MAX_LIVE,
  ) {}

  async beat(sid: string, entry: PresenceEntry, ip: string, now: number): Promise<boolean> {
    const first = await this.redis.set(`presence:rl:${sid}`, '1', 'PX', PRESENCE_SID_INTERVAL_MS, 'NX')
    if (first !== 'OK') return false
    const key = ipKey(ip)
    const count = await this.redis.incr(key)
    if (count === 1) await this.redis.expire(key, 60)
    if (count > PRESENCE_IP_PER_MIN) return false
    await this.redis.zremrangebyscore(LIVE, '-inf', now - PRESENCE_TTL_MS)
    const known = await this.redis.zscore(LIVE, sid)
    if (known === null && (await this.redis.zcard(LIVE)) >= this.maxLive) return false
    await this.redis
      .multi()
      .set(entryKey(sid), JSON.stringify(entry), 'PX', PRESENCE_TTL_MS)
      .zadd(LIVE, now, sid)
      .pexpire(LIVE, PRESENCE_TTL_MS * 2)
      .exec()
    return true
  }

  async list(now: number): Promise<PresenceEntry[]> {
    const sids = await this.redis.zrangebyscore(LIVE, now - PRESENCE_TTL_MS, '+inf')
    const out: PresenceEntry[] = []
    for (let i = 0; i < sids.length; i += 500) {
      const values = await this.redis.mget(sids.slice(i, i + 500).map(entryKey))
      for (const v of values) {
        if (!v) continue
        try {
          out.push(JSON.parse(v) as PresenceEntry)
        } catch {
          // A broken value is one tab less, never a failed scrape
        }
      }
    }
    return out
  }
}
