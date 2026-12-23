// Corridor data for a road swapped ahead (free ride turns): the sources the world opened with
// cover the first road's corridor; the new road's stretch is asked for on its own (the same
// backends, the new points only) and read first where it has data, the first answer elsewhere.
// The distant cities (WSF 3D out to 15 km) and the skyline keep the first road's answer.

import type { LandcoverSource } from './landcover-source'
import type { TintSource } from './tint-source'
import type { CropsSource } from './crops-source'
import type { ForestSource } from './forest-source'
import type { WorldExtra, WorldExtrasSource, ExtraKind } from '@terrae/engine/sources'
import type { CrossingNode } from '@terrae/engine/landscape'

const both = (a: Promise<boolean>, b: Promise<boolean>) => Promise.all([a.catch(() => false), b.catch(() => false)]).then(([x, y]) => x || y)

export function topUpLandcover(base: LandcoverSource | null | undefined, tail: LandcoverSource | null | undefined): LandcoverSource | null {
  if (!base || !tail) return base ?? tail ?? null
  return {
    ready: both(base.ready, tail.ready),
    landcoverAt: (x, z) => tail.landcoverAt(x, z) || base.landcoverAt(x, z),
    grid: () => base.grid() ?? tail.grid(),
  }
}

export function topUpTint(base: TintSource | null | undefined, tail: TintSource | null | undefined): TintSource | null {
  if (!base || !tail) return base ?? tail ?? null
  return {
    ready: both(base.ready, tail.ready),
    tintAt: (x, z) => tail.tintAt(x, z) ?? base.tintAt(x, z),
    grid: () => base.grid() ?? tail.grid(),
  }
}

export function topUpCrops(base: CropsSource | null | undefined, tail: CropsSource | null | undefined): CropsSource | null {
  if (!base || !tail) return base ?? tail ?? null
  return {
    ready: both(base.ready, tail.ready),
    cropAt: (x, z) => tail.cropAt(x, z) || base.cropAt(x, z),
    majorityCrop: (ring) => tail.majorityCrop(ring) || base.majorityCrop(ring),
    grid: () => base.grid() ?? tail.grid(),
  }
}

export function topUpForest(base: ForestSource | null | undefined, tail: ForestSource | null | undefined): ForestSource | null {
  if (!base || !tail) return base ?? tail ?? null
  return {
    ready: both(base.ready, tail.ready),
    leafAt: (x, z) => tail.leafAt(x, z) ?? base.leafAt(x, z),
  }
}

/**
 * The OSM extras of both corridors, once each (OSM id). Until the new road's answer is in, no
 * chunk counts as covered (extrasCover): chunks built meanwhile take their extras late, as any
 * chunk built before its piece came
 */
export function topUpExtras(base: WorldExtrasSource | null | undefined, tail: WorldExtrasSource | null | undefined): WorldExtrasSource | null {
  if (!base || !tail) return base ?? tail ?? null
  let tailIn = false
  void tail.ready.then(() => { tailIn = true }, () => { tailIn = true })
  let cache: { a: number; b: number; list: WorldExtra[] } | null = null
  const all = (): WorldExtra[] => {
    const a = base.extras()
    const b = tail.extras()
    if (cache && cache.a === a.length && cache.b === b.length) return cache.list
    const seen = new Set<string>()
    const list: WorldExtra[] = []
    for (const e of [...a, ...b]) {
      if (seen.has(e.id)) continue
      seen.add(e.id)
      list.push(e)
    }
    cache = { a: a.length, b: b.length, list }
    return list
  }
  return {
    ready: both(base.ready, tail.ready),
    extras: all,
    progress: () => (tailIn ? base.progress() : { done: 0, total: 1 }),
    ofKind: (...kinds: ExtraKind[]) => all().filter((e) => kinds.includes(e.kind)),
  }
}

/** Crossings of both corridors, once each */
export function topUpCrossings(base: Promise<CrossingNode[]> | undefined, tail: Promise<CrossingNode[]>): Promise<CrossingNode[]> {
  return Promise.all([(base ?? Promise.resolve([])).catch(() => []), tail.catch(() => [])]).then(([a, b]) => {
    const seen = new Set(a.map((c) => `${c.lng.toFixed(7)},${c.lat.toFixed(7)}`))
    return [...a, ...b.filter((c) => !seen.has(`${c.lng.toFixed(7)},${c.lat.toFixed(7)}`))]
  })
}
