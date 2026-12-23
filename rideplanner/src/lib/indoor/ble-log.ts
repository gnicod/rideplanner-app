// Raw Bluetooth log for the first real-trainer tests (?w3dble=log). Every notification (as
// hex), Control Point write and answer, inclination range, link event and error goes into a
// ring buffer, printed with console.debug, readable as window.__w3dbleLog and downloadable as
// JSON from the ride options. Without the switch only the last RECENT_MAX events are kept (no
// console output), for the Garage's "Copy BLE log" (a rider pastes it to us).
// No personal data beyond what the sensors send (heart rate included, on this device only).

export interface BleLogEntry {
  /** ms since the page loaded */
  t: number
  kind: string
  [k: string]: unknown
}

const MAX_ENTRIES = 20_000
/** Always kept, switch or not: the Garage's "Copy BLE log" */
export const RECENT_MAX = 200
const recent: BleLogEntry[] = []

function readSwitch(): boolean {
  try {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('w3dble') === 'log'
  } catch {
    return false
  }
}

export const BLE_LOG_ON = readSwitch()

const entries: BleLogEntry[] = []
if (BLE_LOG_ON && typeof window !== 'undefined') (window as unknown as { __w3dbleLog: BleLogEntry[] }).__w3dbleLog = entries

/** Bytes as "21 00 c4 09 …" */
export function hex(bytes: DataView | Uint8Array | ArrayBuffer): string {
  const u = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return Array.from(u, (b) => b.toString(16).padStart(2, '0')).join(' ')
}

export function bleLog(kind: string, data: Record<string, unknown> = {}): void {
  const e: BleLogEntry = { t: Math.round(typeof performance !== 'undefined' ? performance.now() : Date.now()), ...data, kind }
  recent.push(e)
  if (recent.length > RECENT_MAX) recent.splice(0, recent.length - RECENT_MAX)
  if (!BLE_LOG_ON) return
  entries.push(e)
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES)
  console.debug('[w3dble]', kind, data)
}

export function bleLogEntries(): readonly BleLogEntry[] {
  return entries
}

/** Save the log as a JSON file (ride options, only with ?w3dble=log) */
export function downloadBleLog(): void {
  const meta = { userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '', at: new Date().toISOString() }
  const url = URL.createObjectURL(new Blob([JSON.stringify({ meta, entries }, null, 1)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `rideplanner-ble-${meta.at.replace(/[:.]/g, '-')}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** The last RECENT_MAX events (connects, handshake bytes, raw notifications in hex), oldest first */
export function recentBleLog(): readonly BleLogEntry[] {
  return recent
}

/** The recent log as text to paste: one JSON line per event, with the browser first */
export function recentBleLogText(): string {
  const head = JSON.stringify({ userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '', at: new Date().toISOString(), events: recent.length })
  return [head, ...recent.map((e) => JSON.stringify(e))].join('\n')
}
