// Seeded randomness for race mode: mulberry32 on a single uint32, so the whole generator
// state is one number and a saved race resumes with the exact same draws.

export interface Rng {
  /** The generator state (uint32). Plain data: it goes into the saved race */
  s: number
}

/** A generator from any integer seed */
export function makeRng(seed: number): Rng {
  return { s: (seed ^ 0x9e3779b9) >>> 0 }
}

/** Uniform in [0, 1) */
export function next(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0
  let t = r.s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Uniform in [a, b) */
export function range(r: Rng, a: number, b: number): number {
  return a + (b - a) * next(r)
}

/** Integer in [a, b] */
export function int(r: Rng, a: number, b: number): number {
  return a + Math.floor(next(r) * (b - a + 1))
}

export function pick<T>(r: Rng, items: readonly T[]): T {
  return items[Math.floor(next(r) * items.length)]
}

export function chance(r: Rng, p: number): boolean {
  return next(r) < p
}

/** Roughly normal (mean 0, sd 1): the sum of three uniforms */
export function gauss(r: Rng): number {
  return (next(r) + next(r) + next(r) - 1.5) * 2
}

/** Index drawn with the given non-negative weights (-1 when they are all zero) */
export function weighted(r: Rng, weights: readonly number[]): number {
  let total = 0
  for (const w of weights) total += w
  if (total <= 0) return -1
  let x = next(r) * total
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]
    if (x < 0) return i
  }
  return weights.length - 1
}

/** Shuffle in place */
export function shuffle<T>(r: Rng, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(next(r) * (i + 1))
    const t = items[i]
    items[i] = items[j]
    items[j] = t
  }
  return items
}
