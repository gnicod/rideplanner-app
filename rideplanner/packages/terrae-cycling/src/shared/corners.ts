// Corner braking, single-file stringing and descending skill along a race course. Pure:
// curvature is sampled from the 3D world's smoothed track (headings -> turn rate kappa),
// turned into a backward-propagated dry/wet braking envelope so riders scrub speed before
// tight bends and hairpins and have to accelerate out of them (the accordion effect).

export const CORNER_STEP_M = 20
export const DRY_GRIP_MU = 0.74
export const WET_GRIP_MU = 0.54
export const DRY_BRAKE_MS2 = 3.4
export const WET_BRAKE_MS2 = 2.4
/** Ignore bends gentler than R = 250 m */
export const MIN_KAPPA = 0.004
/** Faster speed decay when braking into a bend than normal 2.5 s coasting inertia */
export const BRAKE_LAG_S = 0.65

const G_MS2 = 9.81

export interface CornerTable {
  lengthM: number
  kappa: Float32Array
  dryCap: Float32Array
  wetCap: Float32Array
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function posAt(track: { n: number; s: ArrayLike<number>; x: ArrayLike<number>; z: ArrayLike<number>; total: number }, d: number, hint: { i: number }): [number, number] {
  const dd = clamp(d, 0, track.total)
  while (hint.i > 0 && track.s[hint.i] > dd) hint.i--
  while (hint.i < track.n - 2 && track.s[hint.i + 1] < dd) hint.i++
  const i = hint.i
  const span = track.s[i + 1] - track.s[i]
  const t = span > 0 ? clamp((dd - track.s[i]) / span, 0, 1) : 0
  return [track.x[i] + (track.x[i + 1] - track.x[i]) * t, track.z[i] + (track.z[i + 1] - track.z[i]) * t]
}

/**
 * Unsigned road curvature (rad/m = 1/R) every CORNER_STEP_M from `startM` across `lengthM`.
 * Bends gentler than MIN_KAPPA are zeroed so gentle sweeps carry no penalty.
 */
export function curvatureFromTrack(
  track: { n: number; s: ArrayLike<number>; x: ArrayLike<number>; z: ArrayLike<number>; total: number },
  startM: number,
  lengthM: number,
): number[] {
  const out: number[] = []
  if (track.n < 2 || track.total <= 0) return out
  const hintA = { i: 0 }
  const hintM = { i: 0 }
  const hintB = { i: 0 }
  for (let d = 0; d <= lengthM + CORNER_STEP_M; d += CORNER_STEP_M) {
    const at = clamp(startM + d, 0, track.total)
    const [ax, az] = posAt(track, at - 10, hintA)
    const [mx, mz] = posAt(track, at, hintM)
    const [bx, bz] = posAt(track, at + 10, hintB)
    const v1x = mx - ax
    const v1z = mz - az
    const v2x = bx - mx
    const v2z = bz - mz
    const l1 = Math.hypot(v1x, v1z)
    const l2 = Math.hypot(v2x, v2z)
    if (l1 < 1 || l2 < 1) {
      out.push(0)
      continue
    }
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2)
    const dot = (v1x * v2x + v1z * v2z) / (l1 * l2)
    const span = 0.5 * (l1 + l2)
    const k = Math.abs(Math.atan2(cross, dot)) / Math.max(1, span)
    out.push(k < MIN_KAPPA ? 0 : Math.round(k * 10000) / 10000)
  }
  return out
}

function envelopeFor(kappa: Float32Array, maxSpeedMs: number, mu: number, brakeMs2: number): Float32Array {
  const n = kappa.length
  const cap = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const k = kappa[i]
    cap[i] = k >= MIN_KAPPA ? Math.min(maxSpeedMs, Math.sqrt((mu * G_MS2) / k)) : maxSpeedMs
  }
  // Backward braking pass so riders scrub speed on the approach to the apex
  for (let i = n - 2; i >= 0; i--) {
    const next = cap[i + 1]
    const approach = Math.sqrt(next * next + 2 * brakeMs2 * CORNER_STEP_M)
    if (approach < cap[i]) cap[i] = approach
  }
  return cap
}

/**
 * Precomputed cornering speed envelopes (dry & wet) for `lengthM`, or null when the course
 * has no bends sharper than MIN_KAPPA.
 */
export function buildCornerTable(lengthM: number, curvature: readonly number[] | undefined, maxSpeedMs: number): CornerTable | null {
  if (!curvature || curvature.length === 0) return null
  let any = false
  for (let i = 0; i < curvature.length; i++) {
    if (curvature[i] >= MIN_KAPPA) {
      any = true
      break
    }
  }
  if (!any) return null
  const n = Math.max(1, Math.ceil(lengthM / CORNER_STEP_M) + 1)
  const kappa = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const idx = Math.min(i, curvature.length - 1)
    const prev = curvature[Math.max(0, idx - 1)] ?? 0
    const cur = curvature[idx] ?? 0
    const next = curvature[Math.min(curvature.length - 1, idx + 1)] ?? 0
    kappa[i] = Math.max(prev, cur, next)
  }
  return {
    lengthM,
    kappa,
    dryCap: envelopeFor(kappa, maxSpeedMs, DRY_GRIP_MU, DRY_BRAKE_MS2),
    wetCap: envelopeFor(kappa, maxSpeedMs, WET_GRIP_MU, WET_BRAKE_MS2),
  }
}

function cellOf(n: number, d: number): number {
  const i = Math.floor(Math.max(0, d) / CORNER_STEP_M)
  return i >= n ? n - 1 : i
}

/** Cornering speed limit at `d` (m/s), linearly interpolated, or Infinity when unconstrained */
export function cornerCapAt(table: CornerTable | null, d: number, wet: boolean, descentSkill = 1, maxSpeedMs = Infinity): number {
  if (!table) return Infinity
  const arr = wet ? table.wetCap : table.dryCap
  const n = arr.length
  if (n === 0) return Infinity
  const pos = Math.max(0, d) / CORNER_STEP_M
  const i0 = Math.min(n - 1, Math.floor(pos))
  const i1 = Math.min(n - 1, i0 + 1)
  const base = arr[i0] + (arr[i1] - arr[i0]) * (pos - i0)
  if (base >= maxSpeedMs - 0.05) return Infinity
  return Math.min(maxSpeedMs, Math.max(4, base * descentSkill))
}

/** Corner tightness 0..1 at or just ahead of `d` (0 = straight, 1 = hairpin) */
export function cornerSeverityAt(table: CornerTable | null, d: number): number {
  if (!table) return 0
  const i0 = cellOf(table.kappa.length, d)
  const i1 = Math.min(table.kappa.length - 1, i0 + 1)
  const k = Math.max(table.kappa[i0], table.kappa[i1])
  return clamp((k - 0.01) / 0.03, 0, 1)
}

/**
 * Symmetric aero-tuck CdA multiplier on fast descents (1.0 for average/user skill, ~0.95 for
 * bold descenders, ~1.05 for timid ones).
 */
export function descentTuckCdaK(grade: number, v: number, descentSkill: number): number {
  if (grade >= -0.04 || v <= 12.5 || descentSkill === 1) return 1
  const active = clamp((-grade - 0.04) / 0.035, 0, 1) * clamp((v - 12.5) / 5, 0, 1)
  return clamp(1 - active * 0.65 * (descentSkill - 1), 0.92, 1.08)
}
