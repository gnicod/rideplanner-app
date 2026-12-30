// The Bluetooth side of the indoor ride: an FTMS smart trainer (data + control), a heart-rate
// strap, a power meter and a cadence sensor. A thin adapter over Web Bluetooth: decoding is in
// ftms.ts / ftms-control.ts / heart-rate.ts / sensors.ts, the connection rules in
// reconnect.ts, so Playwright can run this file on a fake navigator.bluetooth.
// Source priority (spec A4): power from the power meter, else the trainer; cadence from the
// cadence sensor, else the power meter, else the trainer. Trainer speed is never used.

import { trackDevice, type ConnectionSource } from '../analytics'
import { chooserFailed, ConnectionAnalytics } from './connection-analytics'
import { FTMS_SERVICE, HR_MEASUREMENT, HR_SERVICE, INDOOR_BIKE_DATA, cleanPower, mergeBikeData, parseIndoorBikeData, type IndoorBikeData } from './ftms'
import { FALLBACK_RANGE, FTMS_CONTROL_POINT, RESULT_SUCCESS, SUPPORTED_INCLINATION_RANGE, parseControlResponse, parseInclinationRange, requestControl, startResume, type InclinationRange } from './ftms-control'
import { parseHeartRate } from './heart-rate'
import { IDLE, linkStep, type FailReason, type LinkEvent, type LinkState } from './reconnect'
import { loadRemembered, remember, type RememberedDevice } from './remembered'
import { CP_MEASUREMENT, CP_SERVICE, CSC_MEASUREMENT, CSC_SERVICE, CadenceMeter, parseCsc, parseCyclingPower } from './sensors'
import type { BtApi, BtCharacteristic, BtDevice, BtService } from './web-bluetooth'
import { bleLog, hex } from './ble-log'

export type DeviceKind = 'trainer' | 'hr' | 'power' | 'cadence'
export const DEVICE_KINDS: DeviceKind[] = ['trainer', 'hr', 'power', 'cadence']
/** What "Add sensors" opens: one chooser for heart rate, power meters and cadence sensors */
export type ConnectTarget = DeviceKind | 'sensor'

/** Control of the trainer: pending (asking), ok, or refused (another app holds it, or no control point) */
export type TrainerControl = 'pending' | 'ok' | 'refused'

export interface DeviceView {
  powerAt?: number
  cadenceAt?: number
  kind: DeviceKind
  name: string | null
  link: LinkState
  powerW?: number
  cadenceRpm?: number
  bpm?: number
  /** Real watts (over 0) came in since it connected: until then the row shows "–", not 0 W */
  powerSeen?: boolean
  /** Trainer only */
  control?: TrainerControl
  range?: InclinationRange
}

export interface IndoorSnapshot {
  supported: boolean
  trainer: DeviceView
  hr: DeviceView
  power: DeviceView
  cadence: DeviceView
  /** The device whose watts move the rider (A4), null without one */
  powerFrom: 'power' | 'trainer' | null
  /** The device whose cadence is shown */
  cadenceFrom: 'cadence' | 'power' | 'trainer' | null
  /** Effective cadence from that device */
  cadenceRpm?: number
  remembered: RememberedDevice[]
}

export interface DeviceManagerOptions {
  now?: () => number
  /** Real watts from the power source as they arrive; null when the source drops */
  onPower?(watts: number | null, now: number): void
  /** A dropped device came back by itself */
  onBack?(kind: DeviceKind, name: string): void
  /** The trainer (re)gained control: send the current grade */
  onControl?(): void
  /** The remembered devices (tests); default: IndexedDB */
  loadRemembered?: () => Promise<RememberedDevice[]>
  /** Connect remembered devices without a tap (default true) */
  autoConnect?: boolean
}

/** A remembered trainer that is still off: tried again quietly this often, for this long */
export const AUTO_RETRY_MS = 15_000
export const AUTO_WINDOW_MS = 10 * 60_000

const GATT: Record<DeviceKind, { service: number; char: number }> = {
  trainer: { service: FTMS_SERVICE, char: INDOOR_BIKE_DATA },
  hr: { service: HR_SERVICE, char: HR_MEASUREMENT },
  power: { service: CP_SERVICE, char: CP_MEASUREMENT },
  cadence: { service: CSC_SERVICE, char: CSC_MEASUREMENT },
}

/** One GATT connect attempt may hang (asleep trainer): give up on it after this */
export const CONNECT_TIMEOUT_MS = 10_000
/** A control point request without an answer */
export const CONTROL_TIMEOUT_MS = 3000
/** The write went through but no indication came back (some older trainers never answer) */
export const WRITTEN_NO_ANSWER = 0x100
/** After this many unanswered commands, stop waiting for answers (they would back up the queue) */
export const MAX_UNANSWERED = 2
/** A trainer or strap that sends nothing for this long while "connected" is stuck (Android background) */
export const STALL_MS = 10_000
/** Kinds that always stream while connected (power meters and cadence sensors go quiet at rest) */
const STREAMING: DeviceKind[] = ['trainer', 'hr']

interface Slot {
  powerAt?: number
  cadenceAt?: number
  analytics: ConnectionAnalytics
  kind: DeviceKind
  device: BtDevice | null
  char: BtCharacteristic | null
  link: LinkState
  bike: IndoorBikeData | null
  bpm?: number
  powerW?: number
  rpm?: number | null
  powerSeen?: boolean
  meter: CadenceMeter
  retry: ReturnType<typeof setTimeout> | null
  /** Last notification, for the stall watchdog */
  lastDataAt: number
  // trainer control
  cp: BtCharacteristic | null
  /** This trainer never answers Control Point writes: don't wait for it */
  noIndications?: boolean
  unanswered: number
  control?: TrainerControl
  range?: InclinationRange
}

/** What a chooser failure means: the rider closed it (say nothing), or a cause to show */
export function chooserError(err: unknown): FailReason | 'cancel' {
  const e = err as { name?: string; message?: string } | null
  const msg = e?.message ?? ''
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return 'btDenied'
  if (/adapter|powered|turned off|bluetooth is off/i.test(msg)) return 'btOff'
  return 'cancel'
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

function newSlot(kind: DeviceKind): Slot {
  return { analytics: new ConnectionAnalytics(), kind, device: null, char: null, link: IDLE, bike: null, meter: new CadenceMeter(), retry: null, cp: null, lastDataAt: 0, unanswered: 0 }
}

export class DeviceManager {
  private slots: Record<DeviceKind, Slot> = { trainer: newSlot('trainer'), hr: newSlot('hr'), power: newSlot('power'), cadence: newSlot('cadence') }
  private remembered: RememberedDevice[] = []
  private listeners = new Set<() => void>()
  private snap: IndoorSnapshot
  private watched = new WeakSet<BtDevice>()
  private disposed = false
  private cpQueue: Promise<unknown> = Promise.resolve()
  private cpBusy = false
  private cpPending: Uint8Array | null = null
  private watchdog: ReturnType<typeof setInterval> | null = null
  private onVisible = (): void => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
    this.checkStalls()
    // Back in the app (an installed PWA reopened): the trainer switched on meanwhile connects
    this.startAuto()
  }
  /** Kinds the rider took off with × this session: never auto-connected again until a tap */
  private optOut = new Set<DeviceKind>()
  private autoTimer: ReturnType<typeof setTimeout> | null = null
  private autoUntil = 0
  private autoBusy = false
  private cpWaiter: { opcode: number; resolve(result: number): void } | null = null
  private readonly now: () => number
  private readonly bt: BtApi | null
  private readonly opts: DeviceManagerOptions

  constructor(bt: BtApi | null, opts: DeviceManagerOptions = {}) {
    this.bt = bt
    this.opts = opts
    this.now = opts.now ?? (() => Date.now())
    this.snap = this.build()
    this.watchdog = setInterval(() => this.checkStalls(), 2000)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible)
    void (opts.loadRemembered ?? loadRemembered)().then((r) => {
      if (this.disposed) return
      this.remembered = r
      this.changed()
      this.startAuto()
    }).catch(() => {})
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  getSnapshot = (): IndoorSnapshot => this.snap

  /**
   * Open the Chrome chooser (call from the tap itself: Chrome needs the user gesture).
   * 'sensor' lists heart-rate straps, power meters and cadence sensors together. `name`
   * pre-filters it to a remembered device
   */
  async connect(target: ConnectTarget, name?: string): Promise<void> {
    if (name === undefined) trackDevice('pair_start', target, 'chooser')
    if (!this.bt) return chooserFailed(target, name, 'unsupported')
    const kinds: DeviceKind[] = target === 'sensor' ? ['hr', 'power', 'cadence'] : [target]
    for (const k of kinds) this.optOut.delete(k)
    // The slot that shows "Connecting…": the trainer, or the heart-rate row for "Add sensors"
    const shown = this.slots[target === 'sensor' ? 'hr' : target]
    const before = shown.link
    // The shared picker must not interrupt a strap that's already reconnecting.
    const showConnecting = before.status === 'idle' || before.status === 'failed'
    if (showConnecting) this.step(shown, { type: 'connect' })
    let device: BtDevice
    try {
      const filters = kinds.map((k) => (name ? { services: [GATT[k].service], name } : { services: [GATT[k].service] }))
      device = await this.bt.requestDevice({ filters })
    } catch (err) {
      const why = chooserError(err)
      chooserFailed(target, name, why)
      bleLog('chooser', { target, error: String(err), why })
      if (showConnecting && shown.link.status === 'connecting') {
        if (why === 'cancel') this.restore(shown, before)
        else this.step(shown, { type: 'error', reason: why })
      }
      return
    }
    if (this.disposed) return
    let kind: DeviceKind = kinds[0]
    if (kinds.length > 1) {
      const found = await this.classify(device, kinds)
      if (!found) {
        trackDevice(name === undefined ? 'pair_failed' : 'reconnect_failed', target, 'chooser', device.name, 'noAnswer')
        if (showConnecting && shown.link.status === 'connecting') this.step(shown, { type: 'error', reason: 'noAnswer' })
        return
      }
      kind = found
      if (showConnecting && kind !== shown.kind && shown.link.status === 'connecting') this.restore(shown, before)
    }
    const slot = this.slots[kind]
    this.clearRetry(slot)
    if (slot.device && slot.device !== device) this.release(slot)
    slot.device = device
    if (slot.link.status !== 'connecting') this.step(slot, { type: 'connect' })
    await this.attach(slot, false, name === undefined ? 'chooser' : 'manual')
  }

  /**
   * "Reconnect NAME" on a remembered device: one tap through getDevices() where Chrome
   * allows it (no chooser), else the chooser pre-filtered on the name
   */
  async reconnectRemembered(kind: DeviceKind): Promise<void> {
    this.optOut.delete(kind)
    const r = this.remembered.find((d) => d.kind === kind)
    if (!r || !this.bt) return
    const slot = this.slots[kind]
    let dev: BtDevice | undefined
    try {
      dev = (await this.bt.getDevices?.())?.find((d) => d.id === r.id)
    } catch {
      dev = undefined
    }
    if (!dev) return this.connect(kind, r.name)
    if (slot.device && slot.device !== dev) this.release(slot)
    slot.device = dev
    this.clearRetry(slot)
    this.step(slot, { type: 'connect' })
    await this.attach(slot, false)
  }

  /** Companion has no PC user gesture. Only use previously granted devices,
   * and let local pairing, auto-connect and running links take precedence. */
  async connectSaved(): Promise<boolean> {
    if (!this.bt || this.disposed) return false
    let granted: BtDevice[] = []
    try {
      granted = await this.bt.getDevices?.() ?? []
    } catch { /* An existing GATT handle may still work. */ }
    if (this.disposed) return false
    let permitted = true
    await Promise.all(DEVICE_KINDS.map(async kind => {
      const slot = this.slots[kind]
      if (slot.link.status !== 'idle' && slot.link.status !== 'failed') return
      const saved = this.remembered.find(r => r.kind === kind)
      if (!saved) return
      const device = slot.device?.id === saved.id ? slot.device : granted.find(d => d.id === saved.id)
      if (!device) {
        permitted = false
        return
      }
      this.optOut.delete(kind)
      if (slot.device && slot.device !== device) this.release(slot)
      slot.device = device
      this.clearRetry(slot)
      this.step(slot, { type: 'connect' })
      await this.attach(slot, false)
    }))
    return permitted
  }

  /** Reconnect after a failure: the same device object, no chooser; else the remembered one */
  async reconnect(kind: DeviceKind): Promise<void> {
    const slot = this.slots[kind]
    if (!slot.device) {
      // Failed sensor discovery uses the HR row before we know the device kind.
      if (kind === 'hr' && !this.remembered.some((d) => d.kind === kind)) return this.connect('sensor')
      return this.reconnectRemembered(kind)
    }
    this.clearRetry(slot)
    this.step(slot, { type: 'connect' })
    await this.attach(slot, false)
  }

  disconnect(kind: DeviceKind): void {
    this.optOut.add(kind)
    const slot = this.slots[kind]
    this.clearRetry(slot)
    this.step(slot, { type: 'disconnect' })
    this.release(slot)
    slot.device = null
    this.clearData(slot)
    slot.control = undefined
    slot.range = undefined
    this.powerChanged(kind)
    this.changed()
  }

  /**
   * Write one Control Point command to the trainer (grade or target power); resolves with the
   * result code, WRITTEN_NO_ANSWER, or null. While a command is in flight the newest one waits
   * and replaces any older waiting one: a slow trainer never builds a backlog
   */
  async command(bytes: Uint8Array): Promise<number | null> {
    const slot = this.slots.trainer
    if (slot.link.status !== 'connected' || slot.control !== 'ok' || !slot.cp) return null
    if (this.cpBusy) {
      if (this.cpPending) bleLog('cp-dropped', { bytes: hex(this.cpPending) })
      this.cpPending = bytes
      return null
    }
    this.cpBusy = true
    try {
      let result = await this.commandOnce(slot, bytes)
      while (this.cpPending && slot.cp && slot.control === 'ok') {
        const next = this.cpPending
        this.cpPending = null
        result = await this.commandOnce(slot, next)
      }
      return result
    } finally {
      this.cpBusy = false
    }
  }

  private async commandOnce(slot: Slot, bytes: Uint8Array): Promise<number | null> {
    if (!slot.cp) return null
    const result = await this.cpCommand(slot.cp, bytes, slot.noIndications)
    if (result === WRITTEN_NO_ANSWER) {
      slot.unanswered++
      if (slot.unanswered >= MAX_UNANSWERED && !slot.noIndications) {
        slot.noIndications = true
        bleLog('cp-no-indications', { after: slot.unanswered })
      }
    } else if (result !== null) {
      slot.unanswered = 0
    }
    // "Control not permitted" (0x05): another app took it; ask again once
    if (result === 0x05) {
      const again = await this.cpCommand(slot.cp, requestControl())
      if (again === RESULT_SUCCESS) return this.cpCommand(slot.cp, bytes)
      slot.control = 'refused'
      this.changed()
    }
    return result
  }

  /**
   * Remembered trainer and sensors connect with no tap where Chrome still lists them
   * (getDevices: Chrome, Edge, an installed PWA; never Safari). Chrome allows connecting such a
   * device without a gesture. A device still off is tried again quietly, no error shown, for
   * AUTO_WINDOW_MS; a tap or × takes over
   */
  private startAuto(): void {
    if (this.opts.autoConnect === false || !this.bt?.getDevices || this.disposed) return
    this.autoUntil = this.now() + AUTO_WINDOW_MS
    if (this.autoTimer) clearTimeout(this.autoTimer)
    this.autoTimer = null
    void this.autoConnect()
  }

  private async autoConnect(): Promise<void> {
    if (this.autoBusy || this.disposed) return
    this.autoBusy = true
    let waiting = false
    try {
      const wanted = this.remembered.filter((r) => r.kind !== 'shifter' && !this.optOut.has(r.kind as DeviceKind)
        && this.slots[r.kind as DeviceKind].link.status === 'idle')
      if (!wanted.length) return
      let devices: BtDevice[] = []
      try {
        devices = (await this.bt?.getDevices?.()) ?? []
      } catch (err) {
        bleLog('auto-getdevices-error', { error: String(err) })
        return
      }
      for (const r of wanted) {
        const kind = r.kind as DeviceKind
        const slot = this.slots[kind]
        const dev = devices.find((d) => d.id === r.id)
        // Not listed: this browser forgot the permission, only the chooser (a tap) can bring it back
        if (!dev || this.disposed || slot.link.status !== 'idle' || this.optOut.has(kind)) continue
        bleLog('auto-connect', { device: kind, name: r.name })
        slot.device = dev
        this.step(slot, { type: 'connect' })
        await this.attach(slot, false, 'automatic')
        if (slot.device === dev && (slot.link as LinkState).status === 'failed') {
          // Still off or out of range: back to idle without an error, try again later
          this.release(slot)
          slot.device = null
          this.restore(slot, IDLE)
          waiting = true
        }
      }
    } finally {
      this.autoBusy = false
      if (waiting && !this.disposed && this.now() < this.autoUntil) {
        this.autoTimer = setTimeout(() => {
          this.autoTimer = null
          void this.autoConnect()
        }, AUTO_RETRY_MS)
      }
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.autoTimer) clearTimeout(this.autoTimer)
    if (this.watchdog) clearInterval(this.watchdog)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisible)
    for (const slot of Object.values(this.slots)) {
      this.clearRetry(slot)
      this.release(slot)
    }
    this.listeners.clear()
  }

  // --- internals ---

  private async classify(device: BtDevice, kinds: DeviceKind[]): Promise<DeviceKind | null> {
    if (!device.gatt) return null
    try {
      const server = await withTimeout(device.gatt.connect(), CONNECT_TIMEOUT_MS)
      // A power meter often also lists CSC: it is a power meter first
      for (const k of ['power', 'cadence', 'hr'] as DeviceKind[]) {
        if (!kinds.includes(k)) continue
        try {
          await withTimeout(server.getPrimaryService(GATT[k].service), CONNECT_TIMEOUT_MS)
          return k
        } catch {
          // not this one
        }
      }
    } catch {
      return null
    }
    return null
  }

  private restore(slot: Slot, state: LinkState): void {
    slot.link = state.status === 'connecting' ? IDLE : state
    this.changed()
  }

  private async attach(slot: Slot, auto: boolean, source: ConnectionSource = auto ? 'automatic' : 'manual'): Promise<void> {
    const device = slot.device
    await this.attachOnce(slot, auto)
    if (!this.disposed && device && slot.device === device) {
      slot.analytics.result(slot.kind, device.name, slot.link, source)
    }
  }

  private async attachOnce(slot: Slot, auto: boolean): Promise<void> {
    const device = slot.device
    if (!device?.gatt) {
      this.step(slot, auto ? { type: 'retryFailed', now: this.now() } : { type: 'error', reason: 'noAnswer' })
      return
    }
    if (!this.watched.has(device)) {
      this.watched.add(device)
      device.addEventListener('gattserverdisconnected', () => this.onDrop(slot, device))
    }
    try {
      const server = await withTimeout(device.gatt.connect(), CONNECT_TIMEOUT_MS)
      const svc = await withTimeout(server.getPrimaryService(GATT[slot.kind].service), CONNECT_TIMEOUT_MS)
      const ch = await withTimeout(svc.getCharacteristic(GATT[slot.kind].char), CONNECT_TIMEOUT_MS)
      if (this.disposed || slot.device !== device) return
      if (slot.char !== ch) {
        slot.char?.removeEventListener('characteristicvaluechanged', this.onValue)
        ch.addEventListener('characteristicvaluechanged', this.onValue)
        slot.char = ch
      }
      await withTimeout(ch.startNotifications(), CONNECT_TIMEOUT_MS)
      if (this.disposed || slot.device !== device) return
      slot.lastDataAt = this.now()
      const back = this.step(slot, { type: 'connected' })
      const name = device.name || ''
      if (back && name) this.opts.onBack?.(slot.kind, name)
      const entry: RememberedDevice = { kind: slot.kind, id: device.id, name, lastUsed: this.now() }
      this.remembered = [...this.remembered.filter((d) => d.kind !== slot.kind), entry]
      this.changed()
      void remember(entry)
      if (slot.kind === 'trainer') void this.takeControl(slot, svc, device)
    } catch {
      if (this.disposed || slot.device !== device) return
      this.step(slot, auto ? { type: 'retryFailed', now: this.now() } : { type: 'error', reason: 'noAnswer' })
    }
  }

  /** Request Control, read the inclination range, Start (spec B2, A7) */
  private async takeControl(slot: Slot, svc: BtService, device: BtDevice): Promise<void> {
    slot.control = 'pending'
    this.changed()
    let range: InclinationRange = FALLBACK_RANGE
    try {
      const rc = await svc.getCharacteristic(SUPPORTED_INCLINATION_RANGE)
      const v = rc.readValue ? await withTimeout(rc.readValue(), CONTROL_TIMEOUT_MS) : null
      range = (v && parseInclinationRange(v)) || FALLBACK_RANGE
      bleLog('range', { raw: v ? hex(v) : null, range })
    } catch (err) {
      range = FALLBACK_RANGE
      bleLog('range-missing', { error: String(err) })
    }
    let ok = false
    try {
      const cp = await svc.getCharacteristic(FTMS_CONTROL_POINT)
      if (slot.cp !== cp) {
        slot.cp?.removeEventListener('characteristicvaluechanged', this.onIndication)
        cp.addEventListener('characteristicvaluechanged', this.onIndication)
        slot.cp = cp
      }
      await cp.startNotifications()
      const answer = await this.cpCommand(cp, requestControl())
      // Written but never answered: an older trainer that doesn't indicate. A real refusal
      // answers with an error code; treat silence as control and stop waiting for answers
      if (answer === WRITTEN_NO_ANSWER) {
        slot.noIndications = true
        bleLog('control-no-indication')
      }
      ok = answer === RESULT_SUCCESS || answer === WRITTEN_NO_ANSWER
      bleLog('control', { answer })
      // Start: some trainers need it before they follow the grade; "not supported" is fine
      if (ok) bleLog('start', { answer: await this.cpCommand(cp, startResume(), slot.noIndications) })
    } catch (err) {
      ok = false
      bleLog('control-error', { error: String(err) })
    }
    if (this.disposed || slot.device !== device || slot.link.status !== 'connected') return
    slot.range = range
    slot.control = ok ? 'ok' : 'refused'
    this.changed()
    if (ok) this.opts.onControl?.()
  }

  /**
   * One command at a time; the answer is the indication with the same opcode. Null when the
   * write failed, WRITTEN_NO_ANSWER when it went through but nothing answered in time
   * (`noWait`: don't wait at all, for trainers that never answer)
   */
  private cpCommand(cp: BtCharacteristic, bytes: Uint8Array, noWait = false): Promise<number | null> {
    const run = async (): Promise<number | null> => {
      const opcode = bytes[0]
      const answer = new Promise<number>((resolve) => { this.cpWaiter = { opcode, resolve } })
      const buf = bytes.slice().buffer as ArrayBuffer
      bleLog('cp-write', { bytes: hex(bytes) })
      try {
        try {
          if (cp.writeValueWithResponse) await cp.writeValueWithResponse(buf)
          else if (cp.writeValue) await cp.writeValue(buf)
          else return null
        } catch (err) {
          // A stack without write-with-response (seen on some Android builds): plain write
          if ((err as { name?: string })?.name === 'NotSupportedError' && cp.writeValue) await cp.writeValue(buf)
          else throw err
        }
      } catch (err) {
        bleLog('cp-write-error', { bytes: hex(bytes), error: String(err) })
        this.cpWaiter = null
        return null
      }
      if (noWait) {
        this.cpWaiter = null
        return WRITTEN_NO_ANSWER
      }
      try {
        return await withTimeout(answer, CONTROL_TIMEOUT_MS)
      } catch {
        bleLog('cp-no-answer', { bytes: hex(bytes) })
        return WRITTEN_NO_ANSWER
      } finally {
        this.cpWaiter = null
      }
    }
    const p = this.cpQueue.then(run, run)
    this.cpQueue = p
    return p
  }

  private onIndication = (ev: Event): void => {
    const v = (ev.target as BtCharacteristic).value
    if (!v) return
    const r = parseControlResponse(v)
    bleLog('cp-answer', { raw: hex(v), ...(r ?? {}) })
    if (r && this.cpWaiter && this.cpWaiter.opcode === r.opcode) this.cpWaiter.resolve(r.result)
  }

  /**
   * A trainer or strap that stopped streaming while still "connected" (Android Chrome can
   * leave a dead link after the tab was in the background): drop it so the reconnect runs.
   * Only while the page is visible; power meters and cadence sensors go quiet at rest
   */
  private checkStalls(): void {
    if (this.disposed || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
    const now = this.now()
    for (const kind of STREAMING) {
      const slot = this.slots[kind]
      const device = slot.device
      if (!device || slot.link.status !== 'connected' || now - slot.lastDataAt < STALL_MS) continue
      bleLog('stall', { device: kind, silentMs: now - slot.lastDataAt })
      try {
        if (device.gatt?.connected) device.gatt.disconnect()
      } catch {
        // already gone
      }
      // The disconnect event may not come on a dead link: drop it ourselves
      this.onDrop(slot, device)
    }
  }

  private onDrop(slot: Slot, device: BtDevice): void {
    if (this.disposed || slot.device !== device || slot.link.status !== 'connected') return
    this.clearData(slot)
    if (slot.kind === 'trainer') slot.control = undefined
    this.step(slot, { type: 'drop', now: this.now() })
    this.powerChanged(slot.kind)
  }

  private clearData(slot: Slot): void {
    slot.bike = null
    slot.bpm = undefined
    slot.powerAt = slot.cadenceAt = undefined
    slot.powerW = undefined
    slot.rpm = undefined
    slot.powerSeen = false
    slot.meter.reset()
  }

  /** The power source's watts went away or changed source: tell the session */
  private powerChanged(kind: DeviceKind): void {
    if (kind === 'power' || (kind === 'trainer' && !this.connected('power'))) this.opts.onPower?.(null, this.now())
  }

  private connected(kind: DeviceKind): boolean {
    return this.slots[kind].link.status === 'connected'
  }

  private onValue = (ev: Event): void => {
    const ch = ev.target as BtCharacteristic
    const view = ch.value
    if (!view) return
    const now = this.now()
    const slot = Object.values(this.slots).find((s) => s.char === ch)
    if (!slot || slot.link.status !== 'connected') return
    slot.lastDataAt = now
    bleLog('data', { device: slot.kind, raw: hex(view) })
    if (slot.kind === 'trainer') {
      const pkt = parseIndoorBikeData(view)
      slot.bike = mergeBikeData(slot.bike, pkt)
      const w = cleanPower(pkt.powerW)
      if (pkt.cadenceRpm !== undefined) slot.cadenceAt = now
      if (w !== undefined) slot.powerAt = now
      if (w !== undefined && w > 0) slot.powerSeen = true
      if (w !== undefined && !this.connected('power')) this.opts.onPower?.(w, now)
    } else if (slot.kind === 'hr') {
      const hr = parseHeartRate(view)
      if (!hr) return
      // 0 bpm is "no contact" on most straps: show no figure rather than a false 0
      slot.bpm = hr.bpm > 0 && hr.contact !== false ? hr.bpm : undefined
    } else if (slot.kind === 'power') {
      const p = parseCyclingPower(view)
      if (!p) return
      slot.powerAt = now
      if (p.crank) slot.cadenceAt = now
      slot.powerW = p.powerW
      if (p.powerW > 0) slot.powerSeen = true
      if (p.crank) slot.rpm = slot.meter.push(p.crank, now)
      this.opts.onPower?.(p.powerW, now)
    } else {
      const c = parseCsc(view)
      if (c?.crank) slot.cadenceAt = now
      if (c?.crank) slot.rpm = slot.meter.push(c.crank, now)
    }
    this.changed()
  }

  /** Apply one event; schedule the retry it asks for. Returns true when the link came back */
  private step(slot: Slot, ev: LinkEvent): boolean {
    const res = linkStep(slot.link, ev)
    bleLog('link', { device: slot.kind, event: ev.type, from: slot.link.status, to: res.state.status, ...(res.retryInMs !== undefined ? { retryInMs: res.retryInMs } : {}) })
    slot.link = res.state
    if (res.retryInMs !== undefined) {
      this.clearRetry(slot)
      slot.retry = setTimeout(() => {
        slot.retry = null
        if (!this.disposed && slot.link.status === 'lost') void this.attach(slot, true)
      }, res.retryInMs)
    }
    this.changed()
    return !!res.back
  }

  private clearRetry(slot: Slot): void {
    if (slot.retry) clearTimeout(slot.retry)
    slot.retry = null
  }

  private release(slot: Slot): void {
    slot.char?.removeEventListener('characteristicvaluechanged', this.onValue)
    slot.char = null
    slot.cp?.removeEventListener('characteristicvaluechanged', this.onIndication)
    slot.cp = null
    try {
      if (slot.device?.gatt?.connected) slot.device.gatt.disconnect()
    } catch {
      // already gone
    }
  }

  private view(slot: Slot): DeviceView {
    const v: DeviceView = { kind: slot.kind, name: slot.device?.name || null, link: slot.link }
    if (slot.kind === 'trainer' && slot.control) v.control = slot.control
    if (slot.kind === 'trainer' && slot.range) v.range = slot.range
    if (slot.link.status !== 'connected') return v
    if (slot.powerAt !== undefined) v.powerAt = slot.powerAt
    if (slot.cadenceAt !== undefined) v.cadenceAt = slot.cadenceAt
    if (slot.powerSeen) v.powerSeen = true
    if (slot.kind === 'trainer') {
      const w = cleanPower(slot.bike?.powerW)
      if (w !== undefined) v.powerW = w
      if (slot.bike?.cadenceRpm !== undefined) v.cadenceRpm = slot.bike.cadenceRpm
    } else if (slot.kind === 'hr') {
      if (slot.bpm !== undefined) v.bpm = slot.bpm
    } else {
      if (slot.kind === 'power' && slot.powerW !== undefined) v.powerW = slot.powerW
      if (slot.rpm !== undefined && slot.rpm !== null) v.cadenceRpm = slot.rpm
    }
    return v
  }

  private build(): IndoorSnapshot {
    const [trainer, hr, power, cadence] = DEVICE_KINDS.map((k) => this.view(this.slots[k]))
    const powerFrom = this.connected('power') ? 'power' : this.connected('trainer') ? 'trainer' : null
    const cadenceFrom = cadence.cadenceRpm !== undefined ? 'cadence' : power.cadenceRpm !== undefined ? 'power' : trainer.cadenceRpm !== undefined ? 'trainer' : null
    const snap: IndoorSnapshot = { supported: !!this.bt, trainer, hr, power, cadence, powerFrom, cadenceFrom, remembered: this.remembered }
    if (cadenceFrom) snap.cadenceRpm = { cadence, power, trainer }[cadenceFrom].cadenceRpm
    return snap
  }

  private changed(): void {
    this.snap = this.build()
    for (const fn of this.listeners) fn()
  }
}

