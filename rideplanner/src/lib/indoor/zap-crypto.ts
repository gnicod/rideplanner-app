// Zwift's controller encryption ("ZAP"), for a Zwift Click v1 that ignores the plain "RideOn".
// Reverse-engineered by makinolo.com ("Connecting to Zwift Play controllers", 2023-10) and
// ajchellew/zwiftplay (zaplibrary/crypto: ZapCrypto.kt, EncryptionUtils.kt):
// - we write "RideOn" 01 02 + our P-256 public key (64 bytes: X ‖ Y, no 0x04 prefix)
// - the controller answers "RideOn" 01 03 + its public key (64 bytes)
// - shared secret = ECDH x-coordinate (32 bytes); HKDF-SHA256(secret, salt = device key ‖ our
//   key, no info) → 36 bytes: the AES-256 key (32) and a 4-byte IV
// - each packet: counter (4 bytes) ‖ AES-CCM(ciphertext ‖ 4-byte tag), nonce = IV ‖ the
//   counter bytes as sent (8 bytes), no associated data
// WebCrypto has ECDH, HKDF, AES-CBC and AES-CTR but no CCM: aesCcm builds it from those
// (RFC 3610 / NIST SP 800-38C), checked against the NIST examples in the tests.

import { RIDE_ON } from './zwift-click'

const subtle = (): SubtleCrypto | null => (typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null)

export const ZAP_TAG_LENGTH = 4
/** "RideOn" 01 02: the encrypted handshake (zwiftplay sends 00 09: "only the 2-byte header length matters") */
export const ENCRYPTED_REQUEST: readonly number[] = [...RIDE_ON, 0x01, 0x02]

/** True when this browser can run the encrypted handshake (secure context with WebCrypto) */
export function zapCryptoAvailable(): boolean {
  return subtle() !== null
}

function buf(u: Uint8Array): ArrayBuffer {
  return u.slice().buffer as ArrayBuffer
}

/** The 64-byte public key and the private key for one handshake */
export interface ZapKeyPair {
  publicKey: Uint8Array
  privateKey: CryptoKey
}

export async function zapKeyPair(): Promise<ZapKeyPair> {
  const s = subtle()
  if (!s) throw new Error('WebCrypto unavailable')
  const kp = await s.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const raw = new Uint8Array(await s.exportKey('raw', kp.publicKey))
  return { publicKey: raw.slice(1), privateKey: kp.privateKey }
}

/** "RideOn" 01 02 + our public key */
export function encryptedHandshake(publicKey: Uint8Array): Uint8Array {
  return Uint8Array.from([...ENCRYPTED_REQUEST, ...publicKey])
}

/** The controller's public key in its answer ("RideOn" + 2 bytes + 64), or null */
export function devicePublicKey(answer: Uint8Array): Uint8Array | null {
  if (answer.length < RIDE_ON.length + 2 + 64) return null
  return answer.slice(RIDE_ON.length + 2, RIDE_ON.length + 2 + 64)
}

export interface ZapSession {
  key: CryptoKey
  /** 4 bytes */
  iv: Uint8Array
}

/** ECDH + HKDF: the AES key and IV both sides now share */
export async function zapSession(mine: ZapKeyPair, deviceKey: Uint8Array): Promise<ZapSession> {
  const s = subtle()
  if (!s) throw new Error('WebCrypto unavailable')
  const peer = await s.importKey('raw', buf(Uint8Array.from([0x04, ...deviceKey])), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const secret = await s.deriveBits({ name: 'ECDH', public: peer }, mine.privateKey, 256)
  return zapSessionFromSecret(new Uint8Array(secret), deviceKey, mine.publicKey)
}

/** HKDF-SHA256(secret, salt = device key ‖ our key) → key (32) ‖ IV (4) */
export async function zapSessionFromSecret(secret: Uint8Array, deviceKey: Uint8Array, localKey: Uint8Array): Promise<ZapSession> {
  const s = subtle()
  if (!s) throw new Error('WebCrypto unavailable')
  const ikm = await s.importKey('raw', buf(secret), 'HKDF', false, ['deriveBits'])
  const okm = new Uint8Array(await s.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: buf(Uint8Array.from([...deviceKey, ...localKey])), info: new ArrayBuffer(0) }, ikm, 36 * 8))
  const key = await s.importKey('raw', buf(okm.slice(0, 32)), { name: 'AES-CBC' }, false, ['encrypt'])
  return { key: await asCtrToo(okm.slice(0, 32), key), iv: okm.slice(32, 36) }
}

// One raw key, imported for CBC (the MAC) and CTR (the keystream)
const ctrKeys = new WeakMap<CryptoKey, CryptoKey>()
async function asCtrToo(raw: Uint8Array, cbc: CryptoKey): Promise<CryptoKey> {
  const s = subtle()!
  ctrKeys.set(cbc, await s.importKey('raw', buf(raw), { name: 'AES-CTR' }, false, ['encrypt']))
  return cbc
}

/** AES key from raw bytes for aesCcm (tests, the fake controller) */
export async function aesKey(raw: Uint8Array): Promise<CryptoKey> {
  const s = subtle()
  if (!s) throw new Error('WebCrypto unavailable')
  return asCtrToo(raw, await s.importKey('raw', buf(raw), { name: 'AES-CBC' }, false, ['encrypt']))
}

/** CBC-MAC with a zero IV: the last ciphertext block before WebCrypto's padding block */
async function cbcMac(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const out = new Uint8Array(await subtle()!.encrypt({ name: 'AES-CBC', iv: new ArrayBuffer(16) }, key, buf(data)))
  return out.slice(data.length - 16, data.length)
}

/** Counter blocks A_i = (L-1) ‖ nonce ‖ i; AES-CTR from A_start for `len` bytes */
async function keystream(key: CryptoKey, nonce: Uint8Array, start: number, len: number): Promise<Uint8Array> {
  const L = 15 - nonce.length
  const a = new Uint8Array(16)
  a[0] = L - 1
  a.set(nonce, 1)
  let v = start
  for (let i = 15; i > nonce.length; i--) { a[i] = v & 0xff; v = Math.floor(v / 256) }
  const ctr = ctrKeys.get(key)
  if (!ctr) throw new Error('key not imported with aesKey / zapSession')
  return new Uint8Array(await subtle()!.encrypt({ name: 'AES-CTR', counter: buf(a), length: L * 8 }, ctr, new ArrayBuffer(Math.max(16, Math.ceil(len / 16) * 16)))).slice(0, len)
}

function pad16(parts: Uint8Array[]): Uint8Array {
  const out: number[] = []
  for (const p of parts) {
    out.push(...p)
    while (out.length % 16) out.push(0)
  }
  return Uint8Array.from(out)
}

/** The CCM tag (before masking) over B0, the associated data and the payload */
async function ccmTag(key: CryptoKey, nonce: Uint8Array, payload: Uint8Array, aad: Uint8Array, tagLen: number): Promise<Uint8Array> {
  const L = 15 - nonce.length
  const b0 = new Uint8Array(16)
  b0[0] = (aad.length ? 0x40 : 0) | (((tagLen - 2) / 2) << 3) | (L - 1)
  b0.set(nonce, 1)
  let n = payload.length
  for (let i = 15; i > nonce.length; i--) { b0[i] = n & 0xff; n = Math.floor(n / 256) }
  const blocks: Uint8Array[] = [b0]
  // Associated data shorter than 0xFF00 bytes: a 2-byte length prefix
  if (aad.length) blocks.push(Uint8Array.from([aad.length >> 8, aad.length & 0xff, ...aad]))
  blocks.push(payload)
  return (await cbcMac(key, pad16(blocks))).slice(0, tagLen)
}

function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
  return a.map((x, i) => x ^ b[i])
}

/** AES-CCM encrypt: ciphertext ‖ tag */
export async function ccmEncrypt(key: CryptoKey, nonce: Uint8Array, plain: Uint8Array, tagLen = ZAP_TAG_LENGTH, aad = new Uint8Array(0)): Promise<Uint8Array> {
  const t = await ccmTag(key, nonce, plain, aad, tagLen)
  const s0 = await keystream(key, nonce, 0, 16)
  const c = xor(plain, await keystream(key, nonce, 1, plain.length))
  return Uint8Array.from([...c, ...xor(t, s0.slice(0, tagLen))])
}

/** AES-CCM decrypt; null when the tag doesn't match (wrong key, or not an encrypted frame) */
export async function ccmDecrypt(key: CryptoKey, nonce: Uint8Array, sealed: Uint8Array, tagLen = ZAP_TAG_LENGTH, aad = new Uint8Array(0)): Promise<Uint8Array | null> {
  if (sealed.length < tagLen) return null
  const c = sealed.slice(0, sealed.length - tagLen)
  const u = sealed.slice(sealed.length - tagLen)
  const plain = xor(c, await keystream(key, nonce, 1, c.length))
  const s0 = await keystream(key, nonce, 0, 16)
  const want = xor(await ccmTag(key, nonce, plain, aad, tagLen), s0.slice(0, tagLen))
  return want.every((x, i) => x === u[i]) ? plain : null
}

/** One encrypted controller packet → its plain message (type byte first), or null */
export async function zapDecrypt(session: ZapSession, packet: Uint8Array): Promise<Uint8Array | null> {
  if (packet.length < 4 + 1 + ZAP_TAG_LENGTH) return null
  const nonce = Uint8Array.from([...session.iv, ...packet.slice(0, 4)])
  return ccmDecrypt(session.key, nonce, packet.slice(4))
}

/** The controller side (tests, the e2e fake): counter (big-endian, as zwiftplay writes it) ‖ sealed */
export async function zapEncrypt(session: ZapSession, counter: number, message: Uint8Array): Promise<Uint8Array> {
  const c = Uint8Array.from([(counter >>> 24) & 0xff, (counter >>> 16) & 0xff, (counter >>> 8) & 0xff, counter & 0xff])
  return Uint8Array.from([...c, ...(await ccmEncrypt(session.key, Uint8Array.from([...session.iv, ...c]), message))])
}
