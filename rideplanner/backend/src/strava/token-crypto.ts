import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'crypto'

/** AES-256-GCM: "iv.tag.ciphertext", base64url parts. Tokens never sit in the database in clear */
export function seal(key: Buffer, plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}

export function unseal(key: Buffer, sealed: string): string {
  const [iv, tag, body] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'))
  const d = createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(body), d.final()]).toString('utf8')
}

/** OAuth state: the user and an expiry, signed, so a callback can't be replayed for another rider */
export function signState(key: Buffer, userId: string, now: number, ttlMs = 10 * 60_000): string {
  const payload = Buffer.from(
    JSON.stringify({ u: userId, e: now + ttlMs, n: randomBytes(8).toString('hex') }),
  ).toString('base64url')
  const mac = createHmac('sha256', key).update(payload).digest('base64url')
  return `${payload}.${mac}`
}

export function verifyState(key: Buffer, state: string, userId: string, now: number): boolean {
  const [payload, mac] = state.split('.')
  if (!payload || !mac) return false
  const want = createHmac('sha256', key).update(payload).digest()
  const got = Buffer.from(mac, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return false
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { u?: string; e?: number }
    return p.u === userId && typeof p.e === 'number' && p.e > now
  } catch {
    return false
  }
}
