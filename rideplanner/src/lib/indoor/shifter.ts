import { trackDevice, type ConnectionSource } from '../analytics'
import { chooserFailed, ConnectionAnalytics } from './connection-analytics'
// The Zwift Click (or Zwift Ride) as a shift remote: a thin adapter over Web Bluetooth.
// Decoding is in zwift-click.ts, the encrypted mode in zap-crypto.ts, the connection rules in
// reconnect.ts (the same drop, retry and give-up as the trainer and sensors), so Playwright
// runs this on the fake bluetooth.
// Flow: the chooser (Zwift service, 0xFC82, the Zwift manufacturer id or the names
// "Zwift Click" / "Zwift SF2"), connect, find the service, listen to every characteristic that
// notifies or indicates (qdomyos-zwift does the same), write "RideOn", wait for the answer.
// - no answer, or "RideOn" 02 03: a Click v2 puck, which also gets "RideOn" 02 03 (BikeControl)
// - nothing at all within PLAIN_PROBE_MS, or an answer carrying a key: the encrypted handshake
//   (older Click v1 firmware does not take the plain one)
// - still nothing within SILENT_MS: say so (firmware update, or a Click v2 left puck)
// Each press is one shift. The first LOG_ALL_MS of every connection logs every frame with its
// characteristic and raw bytes (?w3dble=log); the view counts the frames for the debug line.

import { bleLog, hex } from './ble-log'
import { CONNECT_TIMEOUT_MS, chooserError, withTimeout } from './device-manager'
import { IDLE, linkStep, type FailReason, type LinkEvent, type LinkState } from './reconnect'
import { loadRemembered, remember, type RememberedDevice } from './remembered'
import type { BtApi, BtCharacteristic, BtDevice, BtRequestFilter, BtService } from './web-bluetooth'
import { ButtonEdges, PressEdges, RIDE_ON, ZWIFT_ASYNC, ZWIFT_COMPANY_ID, ZWIFT_RIDE_SERVICE, ZWIFT_SERVICE, ZWIFT_SYNC_RX, ZWIFT_SYNC_TX, clickV2ResumeBytes, clickV2StartBytes, parseZwiftMessage, resetBytes, rideOnHelloBytes, sideOfButton, type ButtonId, type ControllerVariant } from './zwift-click'
import { devicePublicKey, encryptedHandshake, zapCryptoAvailable, zapDecrypt, zapKeyPair, zapSession, type ZapSession } from './zap-crypto'

export interface ShifterView {
  kind: 'shifter'
  name: string | null
  link: LinkState
  /** Percent, once the controller reported it */
  battery?: number
  /** What answered "RideOn" */
  variant?: ControllerVariant | null
  /** Frames received since this connection (the "RideOn" answers not counted) */
  frames?: number
  /** Type byte of the last frame (after decryption), null before any */
  lastType?: number | null
  /** Frames that carried button states */
  buttonFrames?: number
  /** The encrypted mode is on */
  encrypted?: boolean
  /** Chrome's id for the device (the Garage keys its mapping on it) */
  id?: string
  /** Left or right puck, once one of its side's buttons was pressed */
  side?: 'left' | 'right' | null
  /** Reconnecting by itself after a drop or while asleep (slow retries after the first 30 s) */
  retrying?: boolean
  /** The advertised device-type byte (Zwift manufacturer data) and its model, when Chrome showed it */
  adType?: number
  model?: string
  /** A Click v2 left puck that Zwift locked (its "stopped" frame): no presses until Zwift unlocks it */
  locked?: boolean
  /** A planned reboot (Zwift's lock workaround) is under way; how many so far */
  refreshing?: boolean
  refreshes?: number
  /** The "stopped" frame came in this connection (even when a reboot followed) */
  stoppedSeen?: boolean
  /** Serials a Click v2 puck announced at connect (its own and its partner's) */
  serials?: string[]
  /** The mapping's key (controllers.ts): the id, or the pair's key for two Click v2 pucks */
  mapKey?: string
}

export interface ShifterOptions {
  advertisedModel?(): string | undefined
  now?: () => number
  /** One press: +1 harder, -1 easier (when no onButton is given) */
  onShift(delta: number): void
  /** One press of any button (the hub maps it to an action); replaces onShift */
  onButton?(id: ButtonId): void
  /** The view changed */
  onChange(): void
  /** A dropped controller came back by itself */
  onBack?(name: string): void
  /** A dropped controller didn't come back (30 s) */
  onGone?(name: string): void
  /** Connected, but no frame at all after both handshakes */
  onSilent?(name: string): void
  /** A Click v2 that stopped sending (Zwift's lock) */
  onStopped?(name: string): void
  /**
   * "Keep left puck awake" (experimental, off by default): a Click v2 puck that Zwift locks is
   * rebooted (RESET) and reconnected, unseen by the rider. Off: it is shown locked
   */
  autoRefresh?: boolean
  /** Test hooks: the waits below */
  refreshEveryMs?: number
  handshakeMs?: number
  probeMs?: number
  silentMs?: number
}

/** The controller answers "RideOn" within this, or we carry on without the answer */
export const HANDSHAKE_TIMEOUT_MS = 3000
/** No frame this long after the plain "RideOn": try the encrypted handshake */
export const PLAIN_PROBE_MS = 5000
/** No frame this long after connecting: tell the rider (a working Click sends idle frames) */
export const SILENT_MS = 12_000
/** Every frame goes to the BLE log for this long after each connection */
export const LOG_ALL_MS = 60_000
/**
 * After the first 30 s of a drop (or when a remembered puck is asleep), keep trying this often:
 * a Click sleeps after a few minutes and wakes on a press, and must come back without a tap
 */
export const SLOW_RETRY_MS = 5000
/** A locking puck is rebooted this long after each connection (its window is about 60 s) */
export const REFRESH_EVERY_MS = 50_000
/** A reboot not back within this is an ordinary drop again (the rider is told) */
export const REFRESH_GIVEUP_MS = 25_000
/** Stopped again this soon after a reboot: the reboot doesn't help this puck, stop trying */
export const REFRESH_USELESS_MS = 15_000
/** Never a reboot in a connection's first seconds (the puck is still saying hello) */
export const REFRESH_MIN_MS = 10_000
/** The RESET written, the puck should drop by itself within this; else we drop it */
export const REFRESH_DROP_MS = 4000
// v2: v1 also holds pucks wrongly taken for locked (their connect-time vendor frames)
const LOCKS_KEY = 'rideplanner:zwift-locks-v2'
const LOCK_MS_KEY = 'rideplanner:zwift-lock-ms'
/** The button stream silent this long: locked */
export const STREAM_SILENCE_MS = 1500
/** Answered, alive (battery, challenge), but no button frame this long after connecting: locked from the start */
export const LOCKED_START_MS = 3000
const STREAM_CHECK_MS = 500
/** A known-locking puck is rebooted this long after its challenge */
export const CHALLENGE_REFRESH_MS = 4000
/** Proactive reboot at the latest this long after connecting (or 4 s before the learnt lock) */
export const PROACTIVE_MAX_MS = 25_000

function lockMsOf(): Record<string, number> {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(LOCK_MS_KEY)
    const v = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'number')) as Record<string, number>
  } catch {
    return {}
  }
}

/** When a puck locked after connecting (the shortest seen), for the next proactive reboot */
function learnLockMs(id: string, ms: number): void {
  if (!(ms > 0)) return
  try {
    const all = lockMsOf()
    all[id] = Math.min(all[id] ?? Infinity, Math.round(ms))
    window.localStorage.setItem(LOCK_MS_KEY, JSON.stringify(all))
  } catch {
    // storage blocked
  }
}

/** The proactive reboot time for a known-locking puck */
export function proactiveMs(id: string): number {
  const learnt = lockMsOf()[id]
  const t = learnt ? Math.min(PROACTIVE_MAX_MS, learnt - 4000) : PROACTIVE_MAX_MS
  return Math.max(REFRESH_MIN_MS, t)
}

/** Pucks seen locking (their ids), kept on this device: refreshed from their first minute on */
function readLocks(): string[] {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(LOCKS_KEY)
    const v = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function addLock(id: string): void {
  try {
    const all = readLocks()
    if (!all.includes(id)) window.localStorage.setItem(LOCKS_KEY, JSON.stringify([...all, id].slice(-8)))
  } catch {
    // storage blocked: refreshed after its first stop only
  }
}
const OPTIONAL_SERVICES = [ZWIFT_SERVICE, ZWIFT_RIDE_SERVICE]
const BASE_FILTERS: BtRequestFilter[] = [
  { services: [ZWIFT_SERVICE] },
  { services: [ZWIFT_RIDE_SERVICE] },
  { namePrefix: 'Zwift' },
  { namePrefix: 'Zwift SF2' },
]

/** The chooser for a Zwift controller (from the tap: Chrome needs the user gesture); `name` pre-filters it */
export async function chooseController(bt: BtApi, name?: string): Promise<BtDevice> {
  if (name) return bt.requestDevice({ filters: [{ name }], optionalServices: OPTIONAL_SERVICES })
  try {
    return await bt.requestDevice({ filters: [...BASE_FILTERS, { manufacturerData: [{ companyIdentifier: ZWIFT_COMPANY_ID }] }], optionalServices: OPTIONAL_SERVICES })
  } catch (err) {
    // An older Chrome rejects the manufacturer filter itself: ask again without it
    if ((err as { name?: string } | null)?.name !== 'TypeError') throw err
    bleLog('shifter-filter-fallback', { error: String(err) })
    return bt.requestDevice({ filters: BASE_FILTERS, optionalServices: OPTIONAL_SERVICES })
  }
}

const isRideOn = (b: Uint8Array) => b.length >= RIDE_ON.length && RIDE_ON.every((x, i) => b[i] === x)
const short = (u: string | undefined) => (u ? u.replace(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/, '$1').replace(/-19ca-4651-86e5-fa29dcdd09d1$/, '') : '?')

export class ShifterLink {
  private device: BtDevice | null = null
  private link: LinkState = IDLE
  private chars: BtCharacteristic[] = []
  private rx: BtCharacteristic | null = null
  private edges = new ButtonEdges()
  private presses = new PressEdges()
  /** The puck answered with its "stopped" frame (Zwift's lock) in this connection */
  private locked = false
  /** A planned reboot is under way: the drop and the reconnect stay hidden from the rider */
  private refreshing = false
  private refreshAt = 0
  private refreshGiveup: ReturnType<typeof setTimeout> | null = null
  private refreshes = 0
  private autoRefreshOn = true
  private connectedAt = 0
  private lastStreamAt = 0
  private lastBatteryAt = 0
  private challengeAt = 0
  private serials = new Set<string>()
  private lastRaw23: string | null = null
  /** The silence that means Zwift's lock was seen in this connection (one reboot per connection) */
  private silenceSeen = false
  /** Devices that answered "RideOn" on this page: plain controllers, never sent the encrypted handshake */
  private answered = new Set<string>()
  private noAnswerRetried = false
  private stoppedSeen = false
  /** Reboots stopped helping (stopped again right after one): the puck stays locked */
  private refreshUseless = false
  private side: 'left' | 'right' | null = null
  private writables: BtCharacteristic[] = []
  /** The connect attempt in flight: one at a time (two interleaved GATT flows collide) */
  private attaching: Promise<void> | null = null
  private battery: number | undefined
  private variant: ControllerVariant | null | undefined
  private retry: ReturnType<typeof setTimeout> | null = null
  private timers: Array<ReturnType<typeof setTimeout>> = []
  private watched = new WeakSet<BtDevice>()
  private disposed = false
  private remembered: RememberedDevice | null = null
  /** Waiting for a "RideOn" answer (plain or encrypted handshake): gets the raw bytes */
  private rideOnWaiter: ((raw: Uint8Array) => void) | null = null
  private session: ZapSession | null = null
  private frames = 0
  private buttonFrames = 0
  private lastType: number | null = null
  private logAllUntil = 0
  /** Frames are handled in order, decryption is async */
  private queue: Promise<void> = Promise.resolve()
  private snap: ShifterView = { kind: 'shifter', name: null, link: IDLE }
  private readonly bt: BtApi | null
  private readonly opts: ShifterOptions
  private readonly now: () => number

  constructor(bt: BtApi | null, opts: ShifterOptions) {
    this.bt = bt
    this.opts = opts
    this.now = opts.now ?? (() => Date.now())
    this.autoRefreshOn = opts.autoRefresh === true
    void loadRemembered().then((r) => {
      if (this.disposed) return
      this.remembered = r.find((d) => d.kind === 'shifter') ?? null
      this.changed()
    })
  }

  getView(): ShifterView {
    return this.snap
  }

  /** The last paired controller's name, for "Reconnect Zwift Click" */
  rememberedName(): string | null {
    return this.remembered?.name || null
  }

  /**
   * A device already allowed (getDevices, or the hub's chooser): connect it without a tap. A
   * puck that is asleep fails quietly and keeps being retried (SLOW_RETRY_MS)
   */
  async attachDevice(device: BtDevice, source: ConnectionSource = 'automatic'): Promise<void> {
    if (this.device && this.device !== device) this.release()
    this.device = device
    this.clearRetry()
    if (this.link.status !== 'connecting') this.step({ type: 'connect' })
    await this.attach(false, source)
  }

  deviceId(): string | null {
    return this.device?.id ?? null
  }

  /** Open the chooser (from the tap: Chrome needs the user gesture); `name` pre-filters it */
  async connect(name?: string): Promise<void> {
    if (name === undefined) trackDevice('pair_start', 'controller', 'chooser')
    if (!this.bt) return chooserFailed('controller', name, 'unsupported')
    const before = this.link
    this.clearRetry()
    if (this.link.status !== 'connected') this.step({ type: 'connect' })
    let device: BtDevice
    try {
      device = await this.choose(this.bt, name)
    } catch (err) {
      const why = chooserError(err)
      chooserFailed('controller', name, why)
      this.log('chooser', { target: 'shifter', error: String(err), why })
      if (this.link.status === 'connecting') {
        if (why === 'cancel') {
          this.link = before.status === 'connecting' ? IDLE : before
          this.changed()
        } else {
          this.step({ type: 'error', reason: why })
        }
      }
      return
    }
    if (this.disposed) return
    if (this.device && this.device !== device) this.release()
    this.device = device
    if (this.link.status !== 'connecting') this.step({ type: 'connect' })
    await this.attach(false, name === undefined ? 'chooser' : 'manual')
  }

  /** One tap through getDevices() where Chrome allows it, else the chooser on the name */
  async reconnectRemembered(): Promise<void> {
    const r = this.remembered
    if (!r || !this.bt) return
    let dev: BtDevice | undefined
    try {
      dev = (await this.bt.getDevices?.())?.find((d) => d.id === r.id)
    } catch {
      dev = undefined
    }
    if (!dev) return this.connect(r.name)
    if (this.device && this.device !== dev) this.release()
    this.device = dev
    this.clearRetry()
    this.step({ type: 'connect' })
    await this.attach(false)
  }

  async reconnect(source: ConnectionSource = 'manual'): Promise<void> {
    if (!this.device) return this.reconnectRemembered()
    this.clearRetry()
    this.step({ type: 'connect' })
    await this.attach(false, source)
  }

  disconnect(): void {
    this.endRefresh(false)
    this.clearRetry()
    this.step({ type: 'disconnect' })
    this.release()
    this.device = null
    this.battery = undefined
    this.variant = undefined
    this.changed()
  }

  dispose(): void {
    this.disposed = true
    this.endRefresh(false)
    this.clearRetry()
    this.release()
  }

  // --- internals ---

  private choose(bt: BtApi, name?: string): Promise<BtDevice> {
    return chooseController(bt, name)
  }

  /** The Zwift characteristics: every one listed (logged with its properties), else the known three */
  private async characteristics(svc: BtService): Promise<{ listen: BtCharacteristic[]; rx: BtCharacteristic; writables?: BtCharacteristic[] }> {
    if (svc.getCharacteristics) {
      try {
        const all = await svc.getCharacteristics()
        this.log('shifter-chars', { chars: all.map((c) => ({ uuid: c.uuid ?? null, ...(c.properties ? { notify: !!c.properties.notify, indicate: !!c.properties.indicate, write: !!c.properties.write, writeWithoutResponse: !!c.properties.writeWithoutResponse, read: !!c.properties.read } : {}) })) })
        const rx = all.find((c) => c.uuid === ZWIFT_SYNC_RX)
        const listen = all.filter((c) => c.properties ? c.properties.notify || c.properties.indicate : c.uuid === ZWIFT_ASYNC || c.uuid === ZWIFT_SYNC_TX)
        const writables = all.filter((c) => c !== rx && c.properties && (c.properties.write || c.properties.writeWithoutResponse))
        if (rx && listen.length) return { listen, rx, writables }
      } catch (err) {
        this.log('shifter-chars-error', { error: String(err) })
      }
    }
    const async = await svc.getCharacteristic(ZWIFT_ASYNC)
    const rx = await svc.getCharacteristic(ZWIFT_SYNC_RX)
    let tx: BtCharacteristic | null = null
    try {
      tx = await svc.getCharacteristic(ZWIFT_SYNC_TX)
    } catch (err) {
      this.log('shifter-no-sync-tx', { error: String(err) })
    }
    return { listen: tx ? [async, tx] : [async], rx }
  }

  private analytics = new ConnectionAnalytics()

  private attach(auto: boolean, source: ConnectionSource = auto ? 'automatic' : 'manual'): Promise<void> {
    if (this.attaching) return this.attaching
    const device = this.device
    const planned = this.refreshing
    this.attaching = this.attachOnce(auto).then(() => {
      if (!planned && !this.disposed && device && this.device === device) {
        // A silent controller also uses the Click v2 protocol fallback.
        // Only use unambiguous handshakes or the advertised product.
        const known = this.link.status === 'failed' && this.link.reason === 'encrypted' ? 'Play' :
          this.link.status === 'connected' && this.variant === 'click' ? 'Click' : undefined
        this.analytics.result('controller', device.name, this.link, source, this.opts.advertisedModel?.() ?? known)
      }
    }).finally(() => { this.attaching = null })
    return this.attaching
  }

  private async attachOnce(auto: boolean): Promise<void> {
    const device = this.device
    if (!device?.gatt) {
      this.step(auto ? { type: 'retryFailed', now: this.now() } : { type: 'error', reason: 'noAnswer' })
      return
    }
    if (!this.watched.has(device)) {
      this.watched.add(device)
      device.addEventListener('gattserverdisconnected', () => this.onDrop(device))
    }
    const stale = () => this.disposed || this.device !== device
    this.clearTimers()
    try {
      const server = await withTimeout(device.gatt.connect(), CONNECT_TIMEOUT_MS)
      let svc: BtService | null = null
      for (const uuid of [ZWIFT_RIDE_SERVICE, ZWIFT_SERVICE]) {
        try {
          svc = await server.getPrimaryService(uuid)
          this.log('shifter-service', { uuid: typeof uuid === 'number' ? uuid.toString(16) : uuid })
          break
        } catch (err) {
          this.log('shifter-service-missing', { uuid: typeof uuid === 'number' ? uuid.toString(16) : uuid, error: String(err) })
        }
      }
      if (stale()) return
      // A Click v2 / Ride v2 locked to Zwift hides it; any other device never had it
      if (!svc) return this.fail('notController')
      const { listen, rx, writables } = await this.characteristics(svc)
      if (stale()) return
      this.rx = rx
      this.writables = writables ?? []
      this.session = null
      this.frames = 0
      this.buttonFrames = 0
      this.lastType = null
      this.logAllUntil = this.now() + LOG_ALL_MS
      this.listen(listen)
      // Notifications and indications on before the write (qdomyos waits for the descriptor writes).
      // Off first: after a reconnect Chrome hands back the same characteristic objects and takes
      // them for still notifying, so a bare start resolves at once without writing the descriptor
      // and nothing ever arrives (the founder's left puck, 2026-10-11: "subscribed" in 1 ms)
      for (const c of listen) {
        const t0 = this.now()
        try {
          await c.stopNotifications?.().catch(() => {})
          await c.startNotifications()
          this.log('shifter-subscribed', { char: c.uuid ?? null, ms: this.now() - t0 })
        } catch (err) {
          this.log('shifter-subscribe-error', { char: c.uuid ?? null, error: String(err) })
        }
      }
      // "RideOn" 01 01, as the founder's working demo writes it (the answer is the same)
      const raw = await this.handshake(rx, rideOnHelloBytes())
      if (stale()) return
      if (raw) {
        this.answered.add(device.id)
        this.noAnswerRetried = false
      } else if (this.answered.has(device.id) && !this.noAnswerRetried) {
        // This puck answered before: the notifications are not really on. Drop the GATT link
        // and connect afresh once, rather than taking it for a silent or encrypted controller
        this.noAnswerRetried = true
        this.log('shifter-no-answer-retry', { device: device.name ?? null })
        this.release()
        this.step(auto ? { type: 'retryFailed', now: this.now() } : { type: 'error', reason: 'noAnswer' })
        return
      }
      const answer = raw ? parseZwiftMessage(raw) : null
      const variant: ControllerVariant = answer?.type === 'rideOn' ? answer.variant : 'clickV2'
      this.log('shifter-handshake', { answer: raw ? hex(raw) : null, variant, hasKey: answer?.type === 'rideOn' && answer.hasKey })
      // Zwift Play answers with a key and encrypts every press; its buttons are not decoded here
      if (variant === 'play') return this.fail('encrypted')
      // A Click v2 puck (or a silent controller, taken for one): BikeControl's start command too
      if (variant === 'clickV2') {
        await this.write(rx, clickV2StartBytes()).catch((err) => this.log('shifter-write-error', { error: String(err) }))
        // BikeControl's resume: lets a puck Zwift unlocked in the last 24 h send again
        await this.write(rx, clickV2ResumeBytes()).catch((err) => this.log('shifter-write-error', { error: String(err) }))
      }
      if (stale()) return
      this.variant = variant
      this.edges.reset()
      this.presses.reset()
      this.locked = false
      // Back by itself: after a drop (lost) or from the slow retries (failed)
      const fromFailed = auto && this.link.status === 'failed'
      this.connectedAt = this.now()
      this.stoppedSeen = false
      this.silenceSeen = false
      this.lastStreamAt = 0
      this.lastBatteryAt = 0
      this.challengeAt = 0
      const wasRefresh = this.refreshing
      if (wasRefresh) this.endRefresh(true)
      const back = (this.step({ type: 'connected' }) || fromFailed) && !wasRefresh
      const name = device.name || ''
      const entry: RememberedDevice = { kind: 'shifter', id: device.id, name, lastUsed: this.now() }
      this.remembered = entry
      void remember(entry)
      this.changed()
      if (back && name) this.opts.onBack?.(name)
      // A puck known to lock: rebooted before its lock, every connection (learnt per puck)
      if (variant === 'clickV2' && this.autoRefreshOn && !this.refreshUseless && readLocks().includes(device.id)) {
        this.later(this.opts.refreshEveryMs ?? proactiveMs(device.id), () => this.refresh('timer'))
      }
      if (variant === 'clickV2') this.watchStream(device)
      if (answer?.type === 'rideOn' && answer.hasKey) void this.startEncrypted(device)
      // The encrypted probe only for a controller that never answered the plain "RideOn"
      else if (!this.answered.has(device.id)) this.later(this.opts.probeMs ?? PLAIN_PROBE_MS, () => { if (this.frames === 0) void this.startEncrypted(device) })
      this.later(this.opts.silentMs ?? SILENT_MS, () => {
        if (this.frames > 0 || this.link.status !== 'connected') return
        this.log('shifter-silent', { afterMs: this.opts.silentMs ?? SILENT_MS, encrypted: !!this.session })
        this.opts.onSilent?.(name)
      })
    } catch (err) {
      this.log('shifter-error', { error: String(err), auto })
      this.rideOnWaiter = null
      if (stale()) return
      this.step(auto ? { type: 'retryFailed', now: this.now() } : { type: 'error', reason: 'noAnswer' })
    }
  }

  /** Write a handshake and wait for the "RideOn" answer (raw bytes, null without one) */
  private async handshake(rx: BtCharacteristic, bytes: Uint8Array): Promise<Uint8Array | null> {
    const answer = new Promise<Uint8Array>((resolve) => { this.rideOnWaiter = resolve })
    await this.write(rx, bytes)
    // The demo writes it to every writable point: one of them takes it on some firmware
    for (const w of this.writables) await this.write(w, bytes).catch(() => {})
    try {
      return await withTimeout(answer, this.opts.handshakeMs ?? HANDSHAKE_TIMEOUT_MS)
    } catch {
      return null
    } finally {
      this.rideOnWaiter = null
    }
  }

  /** "RideOn" 01 02 + our key; the answer's key gives the session (zap-crypto.ts) */
  private async startEncrypted(device: BtDevice): Promise<void> {
    const rx = this.rx
    if (!rx || this.session || this.device !== device || this.link.status !== 'connected') return
    if (!zapCryptoAvailable()) {
      this.log('shifter-encrypted-unavailable')
      return
    }
    try {
      const mine = await zapKeyPair()
      this.log('shifter-encrypted-start', { publicKey: hex(mine.publicKey) })
      const raw = await this.handshake(rx, encryptedHandshake(mine.publicKey))
      const key = raw ? devicePublicKey(raw) : null
      this.log('shifter-encrypted-answer', { answer: raw ? hex(raw) : null, hasKey: !!key })
      if (!key || this.device !== device) return
      this.session = await zapSession(mine, key)
      this.log('shifter-encrypted-on', { iv: hex(this.session.iv) })
      this.changed()
    } catch (err) {
      this.log('shifter-encrypted-error', { error: String(err) })
    }
  }

  /** A cause no retry fixes: say it, let go of the device */
  private fail(reason: FailReason): void {
    this.log('shifter-fail', { reason })
    this.release()
    this.step({ type: 'error', reason })
  }

  private async write(ch: BtCharacteristic, bytes: Uint8Array): Promise<void> {
    const buf = bytes.slice().buffer as ArrayBuffer
    this.log('shifter-write', { bytes: hex(bytes) })
    // The controllers take "write without response" (BikeControl and qdomyos write it so)
    if (ch.writeValueWithoutResponse) {
      try {
        return await ch.writeValueWithoutResponse(buf)
      } catch (err) {
        this.log('shifter-write-retry', { error: String(err) })
      }
    }
    if (ch.writeValue) return ch.writeValue(buf)
    if (ch.writeValueWithResponse) return ch.writeValueWithResponse(buf)
    throw new Error('sync RX is not writable')
  }

  private listen(chars: BtCharacteristic[]): void {
    for (const c of this.chars) c.removeEventListener('characteristicvaluechanged', this.onValue)
    for (const c of chars) c.addEventListener('characteristicvaluechanged', this.onValue)
    this.chars = chars
  }

  private onValue = (ev: Event): void => {
    const ch = ev.target as BtCharacteristic
    const v = ch.value
    if (!v) return
    const raw = new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))
    const logAll = this.now() < this.logAllUntil
    // Every frame for the first minute, but not the button stream repeating the same state
    // (a Click v2 sends it every few tens of ms: it would push everything else out of the log)
    const same = raw[0] === 0x23 && this.lastRaw23 !== null && hex(raw) === this.lastRaw23
    if (raw[0] === 0x23) this.lastRaw23 = hex(raw)
    if (logAll && !same) this.log('shifter-frame', { char: short(ch.uuid), raw: hex(raw) })
    if (isRideOn(raw)) {
      if (!logAll) this.log('shifter-rideon', { char: short(ch.uuid), raw: hex(raw) })
      this.rideOnWaiter?.(raw)
      return
    }
    this.frames++
    const session = this.session
    this.queue = this.queue.then(async () => {
      let bytes = raw
      if (session) {
        const plain = await zapDecrypt(session, raw)
        if (plain) bytes = plain
        else if (logAll) this.log('shifter-decrypt-failed', { raw: hex(raw) })
      }
      this.handle(bytes, session !== null && bytes !== raw, logAll, ch.uuid)
    }).catch((err) => this.log('shifter-frame-error', { error: String(err) }))
  }

  private handle(bytes: Uint8Array, decrypted: boolean, logAll: boolean, uuid: string | undefined): void {
    const m = parseZwiftMessage(bytes, { bShiftsEasier: this.variant === 'clickV2' })
    this.lastType = bytes[0] ?? null
    if (decrypted && logAll) this.log('shifter-decrypted', { char: short(uuid), plain: hex(bytes) })
    // After the first minute: everything but the idle frames
    if (!logAll && m.type !== 'idle' && !(m.type === 'buttons' && m.pressed.length === 0)) this.log('shifter-data', { char: short(uuid), raw: hex(bytes), msg: m.type })
    if (m.type === 'buttons') {
      this.buttonFrames++
      this.lastStreamAt = this.now()
      // Button frames again: whatever looked like a lock is over
      if (this.locked) {
        this.locked = false
        this.log('shifter-unlocked')
        this.changed()
      }
      if (logAll && m.pressed.length) this.log('shifter-buttons', { ...m.state, pressed: m.pressed, ...(m.map !== undefined ? { map: m.map.toString(16) } : {}) })
      const shifts = this.edges.push(m.state)
      const presses = this.presses.push(m.pressed)
      for (const id of presses) {
        this.log('shifter-press', { button: id })
        if (!this.side && sideOfButton(id)) {
          this.side = sideOfButton(id)
          this.changed()
        }
      }
      if (this.link.status === 'connected') {
        if (this.opts.onButton) for (const id of presses) this.opts.onButton(id)
        else for (const d of shifts) this.opts.onShift(d)
      }
    } else if (m.type === 'battery') {
      this.lastBatteryAt = this.now()
      if (this.battery !== m.percent) {
        this.battery = m.percent
        this.changed()
      }
    } else if (m.type === 'challenge') {
      const since = this.now() - this.connectedAt
      this.challengeAt = this.now()
      this.log('zwift-challenge', { sinceConnectMs: since, bytes: bytes.length })
      // A puck known to lock goes quiet a few seconds after its challenge: reboot first
      if (this.device && readLocks().includes(this.device.id) && this.autoRefreshOn && !this.refreshUseless) {
        this.later(CHALLENGE_REFRESH_MS, () => this.refresh('challenge'))
      }
    } else if (m.type === 'vendor' && m.serials?.length) {
      const before = this.serials.size
      for (const x of m.serials) this.serials.add(x)
      if (this.serials.size !== before) {
        this.log('shifter-serials', { serials: [...this.serials] })
        this.changed()
      }
    } else if (m.type === 'stopped') {
      this.log('shifter-stopped', { refreshing: this.refreshing })
      this.stoppedSeen = true
      if (this.device) addLock(this.device.id)
      const soon = this.refreshes > 0 && this.now() - this.connectedAt < REFRESH_USELESS_MS
      if (soon && !this.refreshUseless) {
        this.refreshUseless = true
        this.log('shifter-refresh-useless', { sinceConnectMs: this.now() - this.connectedAt })
      }
      if (this.autoRefreshOn && !this.refreshUseless) {
        // Not in the first seconds of a connection: then a little later
        const wait = REFRESH_MIN_MS - (this.now() - this.connectedAt)
        if (wait > 0) this.later(wait, () => this.refresh('stopped'))
        else this.refresh('stopped')
      } else {
        if (!this.locked) {
          this.locked = true
          this.changed()
        }
        this.opts.onStopped?.(this.device?.name || '')
      }
    }
    this.changed()
  }

  private onDrop(device: BtDevice): void {
    if (this.disposed || this.device !== device || this.link.status !== 'connected') return
    this.edges.reset()
    this.presses.reset()
    this.clearTimers()
    this.session = null
    this.step({ type: 'drop', now: this.now() })
  }

  /** Apply one event; schedule the retry it asks for. True when the link came back */
  private step(ev: LinkEvent): boolean {
    const res = linkStep(this.link, ev)
    this.log('link', { device: 'shifter', event: ev.type, from: this.link.status, to: res.state.status, ...(res.retryInMs !== undefined ? { retryInMs: res.retryInMs } : {}) })
    const wasLost = this.link.status === 'lost'
    this.link = res.state
    if (res.retryInMs !== undefined) {
      this.clearRetry()
      this.retry = setTimeout(() => {
        this.retry = null
        if (!this.disposed && this.link.status === 'lost') void this.attach(true)
      }, res.retryInMs)
    }
    if (wasLost && res.state.status === 'failed' && res.state.reason === 'reconnectFailed' && !this.refreshing) this.opts.onGone?.(this.device?.name || '')
    this.slowRetry()
    this.changed()
    return !!res.back
  }

  /**
   * Retry forever, slowly, a known puck that is gone or asleep (failed: no answer, or not back
   * within 30 s). A disconnect by the rider (idle) or a cause no retry fixes stops it
   */
  private slowRetry(): void {
    const l = this.link
    if (this.disposed || !this.device || this.retry || l.status !== 'failed' || (l.reason !== 'noAnswer' && l.reason !== 'reconnectFailed')) return
    this.retry = setTimeout(() => {
      this.retry = null
      const now = this.link
      if (this.disposed || now.status !== 'failed' || (now.reason !== 'noAnswer' && now.reason !== 'reconnectFailed')) return
      this.log('shifter-slow-retry', { device: this.device?.name ?? null })
      void this.attach(true).then(() => this.slowRetry())
    }, SLOW_RETRY_MS)
  }

  /**
   * A Click v2 streams its button state (0x23) every few tens of ms while it works. Zwift's lock
   * stops that stream and leaves only battery frames, with no "stopped" frame (the founder's left
   * puck, 2026-10-11, about 30 s after connecting and 7 s after its challenge). A stream silent for
   * STREAM_SILENCE_MS means that lock: learn when it came, reboot
   */
  private watchStream(device: BtDevice): void {
    const tick = () => {
      if (this.device !== device || this.link.status !== 'connected') return
      const now = this.now()
      // Locked from the start: no button frame at all, but other frames (the founder's left
      // puck, 2026-10-11: hello, LOG_DATA, battery and its challenge, never a 0x23)
      const alive = this.lastBatteryAt > 0 || this.challengeAt > 0
      if (!this.silenceSeen && !this.refreshing && this.buttonFrames === 0 && alive && now - this.connectedAt > LOCKED_START_MS) {
        this.silenceSeen = true
        this.log('shifter-locked-at-start', { sinceConnectMs: now - this.connectedAt, sinceChallengeMs: this.challengeAt ? now - this.challengeAt : null })
        addLock(device.id)
        this.stoppedSeen = true
        if (this.refreshes > 0 && now - this.connectedAt < REFRESH_USELESS_MS && !this.refreshUseless) {
          this.refreshUseless = true
          this.log('shifter-refresh-useless', { sinceConnectMs: now - this.connectedAt })
        }
        if (this.autoRefreshOn && !this.refreshUseless) this.refresh('start')
        else if (!this.locked) {
          this.locked = true
          this.changed()
          this.opts.onStopped?.(device.name || '')
        }
      }
      // Quiet, but alive: a battery frame came after the last button frame
      const quiet = this.lastStreamAt > 0 && now - this.lastStreamAt > STREAM_SILENCE_MS && this.lastBatteryAt > this.lastStreamAt
      if (quiet && !this.silenceSeen && !this.refreshing) {
        this.silenceSeen = true
        const since = now - this.connectedAt
        this.log('shifter-lock-silence', { sinceConnectMs: since, sinceChallengeMs: this.challengeAt ? now - this.challengeAt : null, quietMs: now - this.lastStreamAt })
        addLock(device.id)
        learnLockMs(device.id, this.lastStreamAt - this.connectedAt)
        this.stoppedSeen = true
        if (this.refreshes > 0 && since < REFRESH_USELESS_MS) {
          this.refreshUseless = true
          this.log('shifter-refresh-useless', { sinceConnectMs: since })
        }
        if (this.autoRefreshOn && !this.refreshUseless) this.refresh('silence')
        else if (!this.locked) {
          this.locked = true
          this.changed()
          this.opts.onStopped?.(device.name || '')
        }
      }
      this.later(STREAM_CHECK_MS, tick)
    }
    this.later(STREAM_CHECK_MS, tick)
  }

  /**
   * Reboot the puck (RESET) so Zwift's one-minute lock starts over, then reconnect as after any
   * drop. While it runs the view stays "connected": no toast, no flicker in the ride
   */
  refresh(why: 'timer' | 'stopped' | 'test' | 'challenge' | 'silence' | 'start'): void {
    const rx = this.rx
    const device = this.device
    if (!rx || !device || this.refreshing || this.link.status !== 'connected') return
    if (why !== 'test' && why !== 'start' && this.now() - this.connectedAt < REFRESH_MIN_MS) {
      this.log('shifter-refresh-too-soon', { why, sinceConnectMs: this.now() - this.connectedAt })
      return
    }
    this.refreshing = true
    this.refreshAt = this.now()
    this.refreshes++
    this.log('shifter-refresh', { why, n: this.refreshes, device: device.name ?? null })
    this.clearRefreshGiveup()
    this.refreshGiveup = setTimeout(() => {
      this.refreshGiveup = null
      if (!this.refreshing) return
      this.log('shifter-refresh-giveup', { afterMs: this.now() - this.refreshAt })
      this.endRefresh(false)
      this.changed()
    }, REFRESH_GIVEUP_MS)
    void this.write(rx, resetBytes()).catch((err) => this.log('shifter-write-error', { error: String(err) }))
    // Still up after the RESET: drop it ourselves, the reconnect follows as after any drop
    this.later(REFRESH_DROP_MS, () => {
      if (!this.refreshing || this.device !== device || this.link.status !== 'connected') return
      this.log('shifter-refresh-drop')
      try {
        device.gatt?.disconnect()
      } catch {
        // already gone
      }
      // Some stacks fire no event for our own disconnect
      if (this.link.status === 'connected') this.onDrop(device)
    })
    this.changed()
  }

  private endRefresh(ok: boolean): void {
    if (!this.refreshing) return
    this.refreshing = false
    this.clearRefreshGiveup()
    if (ok) this.log('shifter-refreshed', { gapMs: this.now() - this.refreshAt })
  }

  private clearRefreshGiveup(): void {
    if (this.refreshGiveup) clearTimeout(this.refreshGiveup)
    this.refreshGiveup = null
  }

  autoRefresh(): boolean {
    return this.autoRefreshOn
  }

  /** The lock experiment turns the automatic reboots off while it runs */
  setAutoRefresh(on: boolean): void {
    this.autoRefreshOn = on
    if (on) {
      this.refreshUseless = false
      // Switched on while it sits locked: a first reboot now
      if (this.locked) {
        this.locked = false
        this.refresh('test')
      }
    }
  }

  /** The lock experiment's other candidates: the start command again, or a plain reconnect */
  resendStart(): void {
    const rx = this.rx
    if (!rx) return
    this.log('shifter-test-restart')
    void this.write(rx, clickV2StartBytes()).then(() => this.write(rx, clickV2ResumeBytes())).catch((err) => this.log('shifter-write-error', { error: String(err) }))
  }

  plainReconnect(): void {
    const device = this.device
    if (!device || this.link.status !== 'connected') return
    this.log('shifter-test-reconnect')
    try {
      device.gatt?.disconnect()
    } catch {
      // already gone
    }
    if (this.link.status === 'connected') this.onDrop(device)
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(() => { if (!this.disposed) fn() }, ms))
  }

  private clearTimers(): void {
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
  }

  private clearRetry(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
  }

  private release(): void {
    for (const c of this.chars) c.removeEventListener('characteristicvaluechanged', this.onValue)
    this.chars = []
    this.rx = null
    this.rideOnWaiter = null
    this.session = null
    this.clearTimers()
    try {
      if (this.device?.gatt?.connected) this.device.gatt.disconnect()
    } catch {
      // already gone
    }
  }

  /** Every log line says which link it came from: name, the start of Chrome's id, the side */
  private log(kind: string, data: Record<string, unknown> = {}): void {
    const d = this.device
    bleLog(kind, { dev: d ? `${d.name ?? '?'}#${d.id.slice(0, 6)}${this.side ? `/${this.side}` : ''}` : null, ...data })
  }

  private changed(): void {
    // A planned reboot shows as still connected (the last figures kept)
    const masked = this.refreshing && (this.link.status === 'lost' || this.link.status === 'connecting')
    if (masked) {
      this.snap = { ...this.snap, link: { status: 'connected' }, refreshing: true, retrying: false }
      this.opts.onChange()
      return
    }
    const v: ShifterView = { kind: 'shifter', name: this.device?.name || null, link: this.link }
    if (this.refreshes > 0) v.refreshes = this.refreshes
    if (this.device) v.id = this.device.id
    v.side = this.side
    if (this.locked) v.locked = true
    if (this.stoppedSeen) v.stoppedSeen = true
    if (this.serials.size) v.serials = [...this.serials]
    const l = this.link
    v.retrying = l.status === 'lost' || (l.status === 'failed' && (l.reason === 'noAnswer' || l.reason === 'reconnectFailed') && !!this.device)
    if (this.link.status === 'connected') {
      if (this.battery !== undefined) v.battery = this.battery
      v.variant = this.variant ?? null
      v.frames = this.frames
      v.buttonFrames = this.buttonFrames
      v.lastType = this.lastType
      v.encrypted = this.session !== null
    }
    this.snap = v
    this.opts.onChange()
  }
}
