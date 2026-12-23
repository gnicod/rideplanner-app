// Zwift Click (and Zwift Ride) shift buttons over Bluetooth: pure encoders and decoders.
// Reverse-engineered by the community, not a published spec. Sources: BikeControl (formerly
// SwiftControl, github.com/jonasbark/swiftcontrol, lib/bluetooth/devices/zwift/), ajchellew/
// zwiftplay, and makinolo.com "Zwift Ride protocol" (2024-07) and "Connecting to Zwift Play
// controllers" (2023-10).
//
// - Service: 00000001-19ca-4651-86e5-fa29dcdd09d1, or the 16-bit 0xFC82 on firmware from
//   January 2025 on (same characteristics under both).
// - Characteristics: async 0x…0002 (notify: the buttons), sync RX 0x…0003 (we write),
//   sync TX 0x…0004 (indicate: the answers).
// - Handshake: write "RideOn" (52 69 64 65 4f 6e) to sync RX. A bare "RideOn" back means
//   unencrypted mode (zwiftplay: "Empty RideOn response"; cagnulein's bypass that qdomyos and
//   BikeControl use for the Click v1). "RideOn" + two bytes: 01 03 = Click, 01 04 = Play,
//   02 03 = Click v2, maybe followed by a 64-byte key. A Click v1 that stays silent after the
//   plain "RideOn" gets the encrypted handshake (zap-crypto.ts).
// - Then every notification is one type byte and a protobuf body:
//   0x37 Click: field 1 = Plus, field 2 = Minus, each 0 = pressed (ON), 1 = released (OFF)
//     (qdomyos-zwift reads it as 5 bytes: 37 08 pp 10 mm)
//   0x23 Ride and Click v2: field 1 = a button bitmap, a 0 bit = pressed
//   0x19 battery (field 1 = percent), 0x15 idle, 0x07 Play (encrypted, ignored)
//   0xFF vendor: ff 05 00 ea 05 / ff 05 00 fa 05 = a Click v2 that stopped sending
//   0x3C get response (Click v2 pairing pages), logged only
// - Click v2: two pucks, each its own Bluetooth device, 0x23 frames. The right puck has "+"
//   (bit 13) and B (bit 5, its "−" in BikeControl's right-side-only mode); BikeControl writes
//   "RideOn" 02 03 to start it. The left puck needs Zwift's encryption handshake refreshed
//   every 24 h and otherwise stops after about a minute (bikecontrol.app/blog/zwift-click-v2-
//   with-other-trainer-apps; BikeControl's keep-awake for it is closed source).
// - Click v2 and Ride v2 (firmware 1.3+) can also hide the service until the Zwift app
//   unlocks them: the pairing then finds no Zwift service and says so.
// The controller repeats a button state several times: ButtonEdges turns states into shifts,
// one per press.

export const ZWIFT_SERVICE = '00000001-19ca-4651-86e5-fa29dcdd09d1'
export const ZWIFT_RIDE_SERVICE = 0xfc82
export const ZWIFT_ASYNC = '00000002-19ca-4651-86e5-fa29dcdd09d1'
export const ZWIFT_SYNC_RX = '00000003-19ca-4651-86e5-fa29dcdd09d1'
export const ZWIFT_SYNC_TX = '00000004-19ca-4651-86e5-fa29dcdd09d1'
/** Zwift, Inc. in the advertised manufacturer data */
export const ZWIFT_COMPANY_ID = 0x094a

/** "RideOn" */
export const RIDE_ON: readonly number[] = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]
/** "RideOn" 02 03: BikeControl's start command for a Click v2 puck */
export const CLICK_V2_START: readonly number[] = [...RIDE_ON, 0x02, 0x03]
/**
 * "RideOn" 01 01: the handshake the founder's working demo writes (to every writable
 * characteristic). A controller answers "RideOn" + its two variant bytes, as for the bare one
 */
export const RIDE_ON_HELLO: readonly number[] = [...RIDE_ON, 0x01, 0x01]
/**
 * FF 04 00: what BikeControl writes after the Click v2 start once Zwift unlocked the puck in the
 * last 24 h; harmless when it is locked (it answers with its stopped frame)
 */
export const CLICK_V2_RESUME: readonly number[] = [0xff, 0x04, 0x00]
/**
 * The Zwift protocol's RESET opcode (24), written alone to sync RX: the puck reboots in 2-3 s.
 * A Click v2 left puck that Zwift has not unlocked stops sending about a minute after it
 * connects; after a reboot it sends for another minute (SwiftControl 2.6.1's workaround, issue
 * jonasbark/swiftcontrol#68; opcode value from the Zwift protocol enums BikeControl shipped)
 */
export const ZWIFT_RESET: readonly number[] = [0x18]

export const MSG = {
  PLAY: 0x07,
  IDLE: 0x15,
  BATTERY: 0x19,
  RIDE: 0x23,
  CLICK: 0x37,
  GET_RESPONSE: 0x3c,
  LOG: 0x2a,
  VENDOR: 0xff,
} as const

/**
 * Zwift Ride / Click v2 button bits (a 0 bit = pressed): RideKeyPadStatus as BikeControl reads it
 * (OpenBikeControl/bikecontrol, RideButtonMask; values only). Left hood / left puck shifts easier,
 * right harder. Confirmed by the founder's Click v2 right puck, 2026-10-11: Z = bit 7, + = bit 12
 */
export const RIDE_BTN = {
  B: 1 << 5,
  SHIFT_UP_L: 1 << 8,
  SHIFT_DN_L: 1 << 9,
  POWERUP_L: 1 << 10,
  SHIFT_UP_R: 1 << 12,
  SHIFT_DN_R: 1 << 13,
  POWERUP_R: 1 << 14,
} as const
const RIDE_EASIER = RIDE_BTN.SHIFT_UP_L | RIDE_BTN.SHIFT_DN_L
const RIDE_HARDER = RIDE_BTN.SHIFT_UP_R | RIDE_BTN.SHIFT_DN_R

export function rideOnBytes(): Uint8Array {
  return Uint8Array.from(RIDE_ON)
}

export function clickV2StartBytes(): Uint8Array {
  return Uint8Array.from(CLICK_V2_START)
}

export function rideOnHelloBytes(): Uint8Array {
  return Uint8Array.from(RIDE_ON_HELLO)
}

export function resetBytes(): Uint8Array {
  return Uint8Array.from(ZWIFT_RESET)
}

export function clickV2ResumeBytes(): Uint8Array {
  return Uint8Array.from(CLICK_V2_RESUME)
}

/**
 * One physical button: 'plus' / 'minus' on a Click (0x37 frames), or a bit of the Ride / Click v2
 * bitmap (0x23 frames): 'bit12' and so on. The bit names follow RideKeyPadStatus (RIDE_BTN)
 */
export type ButtonId = 'plus' | 'minus' | `bit${number}`

/**
 * The bitmap bits with a name (RideKeyPadStatus): 0 Left, 1 Up, 2 Right, 3 Down, 4 A, 5 B, 6 Y,
 * 7 Z, 8-11 left shift up / down, power-up, on/off, 12-15 the same on the right. Any other 0 bit
 * still counts as a press, named "Button n"
 */
export const KNOWN_BITS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]

/**
 * Which side a bit belongs to: the d-pad and the left shifters on the left (a Click v2 left
 * puck: d-pad and −), A B Y Z and the right shifters on the right (the right puck: A B Y Z and +)
 */
export function sideOfButton(id: ButtonId): 'left' | 'right' | null {
  const n = id.startsWith('bit') ? Number(id.slice(3)) : -1
  if ((n >= 0 && n <= 3) || (n >= 8 && n <= 11)) return 'left'
  if ((n >= 4 && n <= 7) || (n >= 12 && n <= 15)) return 'right'
  return null
}

/** What answered the handshake: 'plain' is a bare "RideOn" (unencrypted mode, any controller) */
export type ControllerVariant = 'click' | 'clickV2' | 'play' | 'plain' | 'unknown'

/** Pressed right now: plus = shift harder, minus = shift easier */
export interface ButtonState {
  plus: boolean
  minus: boolean
}

export type ZwiftMessage =
  /** `hasKey`: a 64-byte public key follows (the controller expects the encrypted mode) */
  | { type: 'rideOn'; variant: ControllerVariant; hasKey: boolean }
  /** `map`: the Ride / Click v2 bitmap as sent, for the log; `pressed`: every button down now */
  | { type: 'buttons'; state: ButtonState; map?: number; pressed: ButtonId[] }
  /** A Click v2 that stopped sending (Zwift's lock) */
  | { type: 'stopped' }
  /** LOG_DATA: the controller's log, nothing to act on */
  | { type: 'log' }
  /** The unlock challenge a Click v2 puck sends (vendor type 3) */
  | { type: 'challenge' }
  | { type: 'vendor'; serials?: string[] }
  | { type: 'battery'; percent: number }
  | { type: 'idle' }
  /** Zwift Play: encrypted, unreadable here */
  | { type: 'encrypted' }
  | { type: 'unknown'; code: number }

function bytesOf(v: DataView | Uint8Array): Uint8Array {
  return v instanceof Uint8Array ? v : new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
}

/** The varint fields (wire type 0) of a protobuf body; other wire types are skipped */
export function protoVarints(b: Uint8Array, from = 0): Map<number, number> {
  const out = new Map<number, number>()
  let o = from
  const varint = (): number | null => {
    let v = 0
    let mul = 1
    for (let i = 0; i < 10; i++) {
      if (o >= b.length) return null
      const x = b[o++]
      v += (x & 0x7f) * mul
      if (!(x & 0x80)) return v
      mul *= 128
    }
    return null
  }
  while (o < b.length) {
    const key = varint()
    if (key === null) break
    const field = Math.floor(key / 8)
    const wire = key & 7
    if (wire === 0) {
      const v = varint()
      if (v === null) break
      out.set(field, v)
    } else if (wire === 2) {
      const len = varint()
      if (len === null) break
      o += len
    } else if (wire === 5) {
      o += 4
    } else if (wire === 1) {
      o += 8
    } else {
      break
    }
  }
  return out
}

function startsWithRideOn(b: Uint8Array): boolean {
  return b.length >= RIDE_ON.length && RIDE_ON.every((x, i) => b[i] === x)
}

export interface ParseOptions {
  /** The Click v2 right puck's B button shifts easier (not on a Ride, where B is B) */
  bShiftsEasier?: boolean
}

/**
 * One notification or indication from a Zwift controller. Both button formats are read
 * whatever the handshake said: the variant only decides what B does
 */
export function parseZwiftMessage(view: DataView | Uint8Array, opts: ParseOptions = {}): ZwiftMessage {
  const b = bytesOf(view)
  if (b.length === 0) return { type: 'unknown', code: -1 }
  if (startsWithRideOn(b)) {
    const a = b[6]
    const c = b[7]
    const variant: ControllerVariant = b.length === 6 ? 'plain'
      : a === 0x01 && c === 0x03 ? 'click'
        : a === 0x01 && c === 0x04 ? 'play'
          : a === 0x02 && c === 0x03 ? 'clickV2'
            : 'unknown'
    return { type: 'rideOn', variant, hasKey: b.length >= RIDE_ON.length + 2 + 64 }
  }
  const type = b[0]
  if (type === MSG.CLICK) {
    const f = protoVarints(b, 1)
    // ON (pressed) is 0. A field the packet leaves out counts as released: never a phantom shift
    const plus = f.get(1) === 0
    const minus = f.get(2) === 0
    return { type: 'buttons', state: { plus, minus }, pressed: [...(plus ? ['plus' as const] : []), ...(minus ? ['minus' as const] : [])] }
  }
  if (type === MSG.RIDE) {
    const map = protoVarints(b, 1).get(1)
    if (map === undefined) return { type: 'buttons', state: { plus: false, minus: false }, pressed: [] }
    const pressed = (mask: number) => (map & mask) !== mask
    const easier = RIDE_EASIER | (opts.bShiftsEasier ? RIDE_BTN.B : 0)
    // Each group on its own: a 0 bit in any of its buttons
    const any = (mask: number) => [...bitsOf(mask)].some((m) => pressed(m))
    // Every 0 bit under the highest 1 is a press, named or not (bit 7 is a Click v2's Z: the
    // founder's log, 2026-10-11). Bits above the highest 1 are padding, never presses
    const width = map > 0 ? Math.min(32, Math.floor(Math.log2(map)) + 1) : 0
    const down: number[] = []
    for (let i = 0; i < width; i++) if (Math.floor(map / 2 ** i) % 2 === 0) down.push(i)
    return { type: 'buttons', state: { plus: any(RIDE_HARDER), minus: any(easier) }, map, pressed: down.map((i) => `bit${i}` as ButtonId) }
  }
  if (type === MSG.BATTERY) {
    // Field 1 on a Click, field 2 on a Click v2 ("19 10 46" = 70 %)
    const f = protoVarints(b, 1)
    const p = f.get(1) ?? f.get(2)
    return p !== undefined && p <= 100 ? { type: 'battery', percent: p } : { type: 'unknown', code: type }
  }
  if (type === MSG.IDLE) return { type: 'idle' }
  if (type === MSG.VENDOR) {
    // Exactly these 5 bytes. A Click v2 sends longer vendor frames with the same start at connect
    // (its own and its partner puck's serials: "ff 05 00 fa 05 18 0a 0c 34 43 …"), which are not
    // a stop (the founder's left puck, 2026-10-11)
    const stopped = b.length === 5 && b[1] === 0x05 && b[2] === 0x00 && (b[3] === 0xea || b[3] === 0xfa) && b[4] === 0x05
    if (stopped) return { type: 'stopped' }
    // Vendor type 3 with a long field 1 ("ff 03 00 0a 21 …"): the challenge a Click v2 puck sends
    // for Zwift to answer (FF 04 00 0A 15 + token); the left puck locks seconds after it
    if (b.length > 5 && b[1] === 0x03 && b[2] === 0x00 && b[3] === 0x0a) return { type: 'challenge' }
    // Vendor type 5 at connect: serials (12 ASCII characters after "0a 0c"), its own and its partner's
    if (b[1] === 0x05) return { type: 'vendor', serials: serialsIn(b) }
    return { type: 'vendor' }
  }
  // LOG_DATA (opcode 42): the controller's own log lines, sent at connect
  if (type === MSG.LOG) return { type: 'log' }
  if (type === MSG.PLAY) return { type: 'encrypted' }
  return { type: 'unknown', code: type }
}

/** The 12-character serials in a vendor frame ("0a 0c" then 12 printable ASCII bytes) */
export function serialsIn(b: Uint8Array): string[] {
  const out: string[] = []
  for (let i = 0; i + 14 <= b.length; i++) {
    if (b[i] !== 0x0a || b[i + 1] !== 0x0c) continue
    const chunk = b.slice(i + 2, i + 14)
    if (chunk.every((c) => (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a))) {
      out.push(String.fromCharCode(...chunk))
      i += 13
    }
  }
  return out
}

function* bitsOf(mask: number): Generator<number> {
  for (let i = 0; i < 31; i++) if (mask & (1 << i)) yield 1 << i
}

/** Bytes as a type code for the debug line: "0x37" */
export function typeCode(b: number): string {
  return `0x${b.toString(16).padStart(2, '0')}`
}

/** Button states in, shifts out: +1 when Plus goes down, -1 when Minus goes down, once per press */
export class ButtonEdges {
  private last: ButtonState = { plus: false, minus: false }

  push(s: ButtonState): number[] {
    const out: number[] = []
    if (s.plus && !this.last.plus) out.push(1)
    if (s.minus && !this.last.minus) out.push(-1)
    this.last = { ...s }
    return out
  }

  reset(): void {
    this.last = { plus: false, minus: false }
  }
}

/** Pressed sets in, new presses out: one per press, however often the controller repeats it */
export class PressEdges {
  private last = new Set<ButtonId>()

  push(pressed: readonly ButtonId[]): ButtonId[] {
    const out = pressed.filter((id) => !this.last.has(id))
    this.last = new Set(pressed)
    return out
  }

  reset(): void {
    this.last = new Set()
  }
}
