import { trackDevice, type ConnectionSource } from '../analytics'
import { chooserFailed } from './connection-analytics'
// Every Zwift controller at once (founder request): a Click v2 is two pucks, each its own
// Bluetooth device, and a rider may have a Ride too. One ShifterLink per device (shifter.ts:
// handshake, decryption, drop and slow retries), keyed on Chrome's device id, so the pucks
// connect, drop and come back independently. Remembered devices are re-acquired on open
// through getDevices() (no chooser), and woken by watchAdvertisements() where Chrome has it.
// Each press goes through the rider's button mapping (controller-map.ts) to an action.

import { bleLog } from './ble-log'
import { chooserError } from './device-manager'
import { actionFor, mapStorage, readControllerMap, readLabels, type ControllerAction } from './controller-map'
import { IDLE, type FailReason, type LinkState } from './reconnect'
import { loadRemembered } from './remembered'
import { ShifterLink, chooseController, type ShifterView } from './shifter'
import type { BtApi, BtDevice } from './web-bluetooth'
import { ZWIFT_COMPANY_ID, type ButtonId, type ControllerVariant } from './zwift-click'

export interface ControllerPress {
  deviceId: string
  name: string
  button: ButtonId
  action: ControllerAction
  variant: ControllerVariant | null
  side: 'left' | 'right' | null
  /** The mapping's key: the device id, or both pucks' ids for a Click v2 pair (one mapping) */
  mapKey: string
}

/**
 * The two pucks of a Click v2 relay each other's buttons: one press can arrive on both links a
 * few tens of ms apart (the founder's log, 2026-10-11). The second copy within this is dropped
 */
export const DUP_PRESS_MS = 150

export type LockPhase = 'baseline' | 'restart' | 'reconnect' | 'reset' | 'done'

/** Presses counted in each phase of the lock experiment */
export interface LockTestResult {
  baseline: number
  restart: number
  reconnect: number
  reset: number
  /** ms after connecting when the puck sent its "stopped" frame, null if it never did */
  stoppedAfterMs: number | null
}

/** Phase lengths of the lock experiment (test hook) */
export const LOCK_TEST_MS = { baseline: 75_000, restart: 15_000, reconnectWait: 20_000, count: 15_000 }

export interface HubOptions {
  now?: () => number
  onPress(p: ControllerPress): void
  onChange(): void
  onBack?(name: string): void
  onGone?(name: string): void
  onSilent?(name: string): void
  onStopped?(name: string): void
  /** Test hooks, passed to each link */
  handshakeMs?: number
  probeMs?: number
  silentMs?: number
}

interface Known {
  id: string
  name: string
}

const LIST_KEY = 'rideplanner:zwift-controllers'
const KEEP_AWAKE_KEY = 'rideplanner:zwift-keep-awake'

/** "Keep left puck awake (experimental)": off unless the rider turned it on on this device */
export function readKeepAwake(): boolean {
  try {
    return mapStorage()?.getItem(KEEP_AWAKE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * The device-type byte of a Zwift advertisement (manufacturer data of company 0x094A, first byte):
 * which controller and which side. Values from OpenBikeControl/bikecontrol's ZwiftConstants
 * (non-commercial licence: the protocol facts only, no code taken). A Click v2 is two Bluetooth
 * devices: the right puck (0x0A: A B Y Z and +) works on its own; the left puck (0x0B: d-pad and
 * −) stops sending after about a minute unless the Zwift app unlocked it in the last 24 h
 */
export const ZWIFT_TYPES: Record<number, { model: string; side: 'left' | 'right' | null }> = {
  0x09: { model: 'Click', side: null },
  0x0a: { model: 'Click v2', side: 'right' },
  0x0b: { model: 'Click v2', side: 'left' },
  0x02: { model: 'Play', side: 'right' },
  0x03: { model: 'Play', side: 'left' },
  0x0e: { model: 'Play', side: null },
  0x07: { model: 'Ride', side: 'right' },
  0x08: { model: 'Ride', side: 'left' },
}

/** The type byte from an advertisement's manufacturer data, null when there is none */
export function zwiftTypeByte(mfr: Map<number, DataView> | undefined): number | null {
  const d = mfr?.get(ZWIFT_COMPANY_ID)
  return d && d.byteLength > 0 ? d.getUint8(0) : null
}

function readKnown(): Known[] {
  try {
    const raw = mapStorage()?.getItem(LIST_KEY)
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(list) ? list.filter((k): k is Known => !!k && typeof k.id === 'string' && typeof k.name === 'string') : []
  } catch {
    return []
  }
}

function writeKnown(list: Known[]): void {
  try {
    mapStorage()?.setItem(LIST_KEY, JSON.stringify(list))
  } catch {
    // storage blocked: remembered for this visit only
  }
}

export class ControllerHub {
  private links = new Map<string, ShifterLink>()
  private known: Known[] = readKnown()
  private chooser: LinkState = IDLE
  private disposed = false
  private watching = new WeakSet<BtDevice>()
  /** Device-type byte per device id, from its advertisements */
  private types = new Map<string, number>()
  /** Presses per device (the lock experiment counts them) */
  private pressCount = new Map<string, number>()
  /** The last press of each button, any link: the relayed copy is dropped */
  private lastPress = new Map<ButtonId, { t: number; id: string }>()
  private keepAwakeNow = readKeepAwake()
  private readonly bt: BtApi | null
  private readonly opts: HubOptions

  constructor(bt: BtApi | null, opts: HubOptions) {
    this.bt = bt
    this.opts = opts
    // A controller paired before the hub existed (the one-slot "shifter" record)
    if (this.known.length === 0) {
      void loadRemembered().then((r) => {
        const old = r.find((d) => d.kind === 'shifter')
        if (old && !this.disposed && this.known.length === 0) {
          this.known = [{ id: old.id, name: old.name }]
          this.opts.onChange()
        }
      })
    }
  }

  /** Every controller with a link (connected, connecting, dropped or retrying) */
  views(): ShifterView[] {
    return [...this.links.values()].map((l) => this.withType(l.getView()))
  }

  keepAwake(): boolean {
    return readKeepAwake()
  }

  /** The experimental reboot cycle for locked pucks, on every link now and later */
  setKeepAwake(on: boolean): void {
    try {
      if (on) mapStorage()?.setItem(KEEP_AWAKE_KEY, '1')
      else mapStorage()?.removeItem(KEEP_AWAKE_KEY)
    } catch {
      // storage blocked: for this visit
    }
    this.keepAwakeNow = on
    bleLog('controller-keep-awake', { on })
    for (const l of this.links.values()) l.setAutoRefresh(on)
    this.opts.onChange()
  }

  /** One mapping for a Click v2 pair: two links that announced a common serial share a key */
  mapKeyOf(id: string): string {
    const mine = this.links.get(id)?.getView().serials ?? []
    if (!mine.length) return id
    for (const [other, l] of this.links) {
      if (other === id) continue
      const theirs = l.getView().serials ?? []
      if (theirs.some((x) => mine.includes(x))) {
        // A mapping the rider already saved on one of the two pucks stays the pair's
        const st = mapStorage()
        const saved = [id, other].sort().find((k) => Object.keys(readControllerMap(st, k)).length > 0 || Object.keys(readLabels(st, k)).length > 0)
        return saved ?? `pair:${[id, other].sort().join('+')}`
      }
    }
    return id
  }

  /** The side and model from the advertised type byte, when Chrome showed one */
  private withType(v0: ShifterView): ShifterView {
    const v = v0.id ? { ...v0, mapKey: this.mapKeyOf(v0.id) } : v0
    const type = v.id ? this.types.get(v.id) : undefined
    if (type === undefined) return v
    const t = ZWIFT_TYPES[type]
    return { ...v, adType: type, model: t?.model, side: t?.side ?? v.side ?? null }
  }

  /** One view for the ride's one-slot UI: a connected controller first, else any, else the chooser's state */
  getView(): ShifterView {
    const all = this.views()
    return all.find((v) => v.link.status === 'connected') ?? all[0] ?? { kind: 'shifter', name: null, link: this.chooser }
  }

  /** Remembered controllers (id and name), newest first */
  rememberedList(): Known[] {
    return this.known
  }

  rememberedName(): string | null {
    return this.known[0]?.name || null
  }

  /** The chooser for a new controller (from a tap); an already linked device just reconnects */
  async connect(name?: string): Promise<void> {
    if (name === undefined) trackDevice('pair_start', 'controller', 'chooser')
    if (!this.bt) return chooserFailed('controller', name, 'unsupported')
    this.chooser = { status: 'connecting' }
    this.opts.onChange()
    let device: BtDevice
    try {
      device = await chooseController(this.bt, name)
    } catch (err) {
      const why = chooserError(err)
      chooserFailed('controller', name, why)
      bleLog('chooser', { target: 'controller', error: String(err), why })
      this.chooser = why === 'cancel' ? IDLE : { status: 'failed', reason: why as FailReason }
      this.opts.onChange()
      return
    }
    this.chooser = IDLE
    if (this.disposed) return
    bleLog('controller-picked', { device: device.name ?? null, id: device.id, known: this.links.has(device.id) })
    await this.adopt(device, name === undefined ? 'chooser' : 'manual')
  }

  /**
   * Re-acquire the remembered controllers without a chooser: getDevices() lists the devices this
   * site may use; each remembered one connects. Called on open (no gesture needed) and from
   * "Reconnect". `fallbackChooser`: from a tap, when none is listed, the chooser on the name
   */
  async acquire(fallbackChooser = false): Promise<number> {
    if (!this.bt) return 0
    let devices: BtDevice[] = []
    try {
      devices = (await this.bt.getDevices?.()) ?? []
    } catch (err) {
      bleLog('controllers-getdevices-error', { error: String(err) })
    }
    const ids = new Set(this.known.map((k) => k.id))
    const found = devices.filter((d) => ids.has(d.id))
    bleLog('controllers-acquire', { remembered: this.known.map((k) => `${k.name}#${k.id.slice(0, 6)}`), listed: devices.map((d) => `${d.name ?? '?'}#${d.id.slice(0, 6)}`), found: found.length })
    // Every allowed Zwift device is watched (logged), the remembered ones connect
    for (const d of devices) if ((d.name ?? '').startsWith('Zwift')) this.watch(d)
    await Promise.all(found.map((d) => this.adopt(d, fallbackChooser ? 'manual' : 'automatic')))
    if (found.length === 0 && fallbackChooser && this.known.length) await this.connect(this.known[0].name)
    return found.length
  }

  async reconnectRemembered(): Promise<void> {
    await this.acquire(true)
  }

  /** Reconnect every controller that is not connected (the same device objects, no chooser) */
  async reconnect(): Promise<void> {
    const down = [...this.links.values()].filter((l) => l.getView().link.status !== 'connected')
    if (down.length === 0) return this.reconnectRemembered()
    await Promise.all(down.map((l) => l.reconnect()))
  }

  /** × on one controller (stays remembered for a later Reconnect) */
  disconnectOne(id: string): void {
    const l = this.links.get(id)
    if (!l) return
    l.disconnect()
    l.dispose()
    this.links.delete(id)
    this.opts.onChange()
  }

  /** × in the ride's one-slot UI: every controller */
  disconnect(): void {
    for (const id of [...this.links.keys()]) this.disconnectOne(id)
  }

  /** Forget a controller: disconnected and off the remembered list */
  forget(id: string): void {
    this.disconnectOne(id)
    this.known = this.known.filter((k) => k.id !== id)
    writeKnown(this.known)
    this.opts.onChange()
  }

  /**
   * The lock experiment on one puck (the founder's left puck): the rider presses one of its
   * buttons every 2-3 s while we try, in turn, nothing (until its minute runs out), the start
   * command again, a plain reconnect, and a reboot (RESET). Each phase's presses go to the log
   */
  async runLockTest(id: string, onPhase: (p: LockPhase, r?: LockTestResult) => void, ms = LOCK_TEST_MS): Promise<LockTestResult | null> {
    const link = this.links.get(id)
    if (!link || link.getView().link.status !== 'connected') return null
    const wait = (t: number) => new Promise((r) => setTimeout(r, t))
    const count = () => this.pressCount.get(id) ?? 0
    const up = async (limit: number) => {
      const until = Date.now() + limit
      while (Date.now() < until && link.getView().link.status !== 'connected') await wait(250)
    }
    const startedAt = Date.now()
    let stoppedAt: number | null = null
    const stopWatch = setInterval(() => { if (stoppedAt === null && link.getView().stoppedSeen) stoppedAt = Date.now() }, 250)
    const before = link.autoRefresh()
    link.setAutoRefresh(false)
    const phase = async (p: LockPhase, act: () => void | Promise<void>, t: number) => {
      onPhase(p)
      bleLog('lock-test-phase', { phase: p })
      await act()
      const c0 = count()
      await wait(t)
      return count() - c0
    }
    try {
      const baseline = await phase('baseline', () => {}, ms.baseline)
      const restart = await phase('restart', () => link.resendStart(), ms.restart)
      const reconnect = await phase('reconnect', async () => { link.plainReconnect(); await wait(500); await up(ms.reconnectWait) }, ms.count)
      const reset = await phase('reset', async () => { link.refresh('test'); await wait(1000); await up(ms.reconnectWait) }, ms.count)
      const r: LockTestResult = { baseline, restart, reconnect, reset, stoppedAfterMs: stoppedAt === null ? null : stoppedAt - startedAt }
      bleLog('lock-test-result', { ...r })
      onPhase('done', r)
      return r
    } finally {
      clearInterval(stopWatch)
      link.setAutoRefresh(before)
    }
  }

  dispose(): void {
    this.disposed = true
    for (const l of this.links.values()) l.dispose()
    this.links.clear()
  }

  // --- internals ---

  private async adopt(device: BtDevice, source: ConnectionSource): Promise<void> {
    let link = this.links.get(device.id)
    if (!link) {
      link = this.makeLink(device.id)
      this.links.set(device.id, link)
    }
    this.remember(device)
    this.watch(device)
    this.opts.onChange()
    // Already up (the chooser picked a connected puck): nothing to redo
    if (link.getView().link.status === 'connected' && link.deviceId() === device.id) return
    await link.attachDevice(device, source)
  }

  private makeLink(id: string): ShifterLink {
    const link: ShifterLink = new ShifterLink(this.bt, {
      now: this.opts.now,
      advertisedModel: () => ZWIFT_TYPES[this.types.get(id) ?? -1]?.model,
      onShift: () => {},
      onButton: (button) => {
        this.pressCount.set(id, (this.pressCount.get(id) ?? 0) + 1)
        const v = link.getView()
        const now = this.opts.now?.() ?? Date.now()
        const last = this.lastPress.get(button)
        if (last && last.id !== id && now - last.t < DUP_PRESS_MS) {
          bleLog('controller-press-dup', { dev: `${v.name ?? '?'}#${id.slice(0, 6)}`, button, firstOn: last.id.slice(0, 6), afterMs: now - last.t })
          return
        }
        this.lastPress.set(button, { t: now, id })
        const mapKey = this.mapKeyOf(id)
        const action = actionFor(button, readControllerMap(mapStorage(), mapKey), v.variant)
        bleLog('controller-press', { dev: `${v.name ?? '?'}#${id.slice(0, 6)}`, button, action, mapKey: mapKey.slice(0, 20) })
        this.opts.onPress({ deviceId: id, name: v.name || '', button, action, variant: v.variant ?? null, side: v.side ?? null, mapKey })
      },
      onChange: () => this.opts.onChange(),
      onBack: (n) => this.opts.onBack?.(n),
      onGone: (n) => this.opts.onGone?.(n),
      onSilent: (n) => this.opts.onSilent?.(n),
      onStopped: (n) => this.opts.onStopped?.(n),
      autoRefresh: this.keepAwakeNow,
      handshakeMs: this.opts.handshakeMs,
      probeMs: this.opts.probeMs,
      silentMs: this.opts.silentMs,
    })
    return link
  }

  private remember(device: BtDevice): void {
    const name = device.name || ''
    this.known = [{ id: device.id, name }, ...this.known.filter((k) => k.id !== device.id)]
    writeKnown(this.known)
  }

  /** Chrome's advertisement watch: a puck waking up (a press) reconnects at once */
  private watch(device: BtDevice): void {
    if (this.watching.has(device)) return
    this.watching.add(device)
    if (!device.watchAdvertisements) {
      // Chrome without chrome://flags/#enable-experimental-web-platform-features: no advertisements
      bleLog('controller-watch-unsupported', { device: device.name ?? null, id: device.id })
      return
    }
    device.addEventListener('advertisementreceived', (e) => {
      // Every advertisement goes to the log (which puck is awake, its signal, its data)
      const ad = e as Event & { rssi?: number; name?: string; manufacturerData?: Map<number, DataView>; uuids?: string[] }
      const mfr = ad.manufacturerData ? [...ad.manufacturerData].map(([k, v]) => `${k.toString(16)}:${[...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)].map((x) => x.toString(16).padStart(2, '0')).join(' ')}`) : []
      // The link of the moment: none after the rider's × (no reconnect then)
      const link = this.links.get(device.id)
      const st = link?.getView().link.status ?? 'none'
      const type = zwiftTypeByte(ad.manufacturerData)
      bleLog('controller-advertisement', { device: device.name ?? null, id: device.id, rssi: ad.rssi ?? null, type: type === null ? null : `0x${type.toString(16).padStart(2, '0')}`, model: type === null ? null : ZWIFT_TYPES[type] ?? 'unknown', mfr, uuids: ad.uuids ?? [], link: st })
      if (type !== null && this.types.get(device.id) !== type) {
        this.types.set(device.id, type)
        this.opts.onChange()
      }
      if (this.disposed || !link) return
      if (st === 'connected' || st === 'connecting') return
      void link.reconnect('automatic')
    })
    device.watchAdvertisements()
      .then(() => bleLog('controller-watch', { device: device.name ?? null, id: device.id }))
      .catch((err) => bleLog('controller-watch-error', { device: device.name ?? null, error: String(err) }))
  }
}
