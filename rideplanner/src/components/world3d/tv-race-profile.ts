import type { ProfileGroup, TTHud } from '../../lib/race/race-view'
import { profileYAt } from './ride-profile'

/** Leave the road clear during time trials except for a brief, side-by-side split recap. */
export function allowTvProfile(tt: Pick<TTHud, 'elapsedS' | 'lastCheck'> | null | undefined, width: number, height: number) {
  if (!tt) return true
  if (!tt.lastCheck || width < 900 || height < 600) return false
  const sinceCheck = tt.elapsedS - tt.lastCheck.timeS
  return sinceCheck >= 0 && sinceCheck < 4
}

// Don't round away the last 50 metres on the camera overlay.
export function tvDistance(remaining: number) {
  return remaining < 1000 ? Math.max(0, Math.ceil(remaining)) + ' m' : (remaining / 1000).toFixed(1) + ' km'
}

export interface TvPin {
  group: ProfileGroup
  /** 0..1 anchor along the elevation profile */
  anchorFrac: number
  /** 0..PROFILE_H y-coordinate on the elevation curve */
  y: number
  /** 0..1 horizontal center of the callout chip (clamped & nudged to prevent overlap) */
  labelFrac: number
  /** 0 = bottom row (closest to curve), 1 = middle row, 2 = top row */
  tier: 0 | 1 | 2
}

export interface LayoutOptions {
  maxPins?: number
  boxFrac?: number
  gapFrac?: number
}

/**
 * Select the most important groups for the TV broadcast callout overlay,
 * keeping original front-to-back order: user group, front group, largest group (peloton),
 * then remaining groups by size descending (tie-break frontmost).
 */
export function selectBroadcastGroups(groups: readonly ProfileGroup[], maxPins = 5): ProfileGroup[] {
  if (groups.length <= maxPins) return groups.slice()
  const chosen = new Set<number>()
  const add = (idx: number) => {
    if (chosen.size < maxPins && idx >= 0 && idx < groups.length) chosen.add(idx)
  }
  const userIdx = groups.findIndex((g) => g.hasUser)
  add(userIdx)
  add(0)
  let pelIdx = 0
  for (let i = 1; i < groups.length; i++) {
    if (groups[i].size > groups[pelIdx].size) pelIdx = i
  }
  add(pelIdx)
  const rest = groups
    .map((g, idx) => ({ idx, size: g.size }))
    .filter((entry) => !chosen.has(entry.idx))
    .sort((a, b) => b.size - a.size || a.idx - b.idx)
  for (const entry of rest) {
    if (chosen.size >= maxPins) break
    chosen.add(entry.idx)
  }
  return [...chosen].sort((a, b) => a - b).map((idx) => groups[idx])
}

/**
 * Assign 3-tier non-overlapping horizontal label positions for compact single-row broadcast flags.
 * Symmetric monotonic spreading nudges tightly clustered pins left and right around their anchors
 * without letting stems cross, keeping every flag inside `[half, 1 - half]`.
 */
export function layoutBroadcastPins(
  groups: readonly ProfileGroup[],
  total: number,
  ys: Float32Array,
  options: LayoutOptions = {},
): TvPin[] {
  const { maxPins = 5, boxFrac = 0.135, gapFrac = 0.012 } = options
  if (groups.length === 0 || !(total > 0) || ys.length === 0 || maxPins <= 0) return []
  const selected = selectBroadcastGroups(groups, maxPins)
  const items = selected
    .map((group) => {
      const anchorFrac = Math.min(1, Math.max(0, group.atM / total))
      return { group, anchorFrac, y: profileYAt(ys, anchorFrac) }
    })
    .sort((a, b) => a.anchorFrac - b.anchorFrac || a.group.id - b.group.id)

  const half = Math.min(0.45, boxFrac / 2)
  const clamp = (v: number) => Math.min(1 - half, Math.max(half, v))
  const step = boxFrac + gapFrac
  const minAnchorSep = boxFrac * 0.55

  // Symmetric monotonic relaxation so clustered flags fan out around their anchors
  const xs = items.map((it) => clamp(it.anchorFrac))
  for (let iter = 0; iter < 6; iter++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const deficit = minAnchorSep - (xs[i + 1] - xs[i])
      if (deficit > 0) {
        const push = deficit / 2
        xs[i] = clamp(xs[i] - push)
        xs[i + 1] = clamp(xs[i + 1] + push)
      }
    }
    for (let i = xs.length - 2; i >= 0; i--) {
      if (xs[i] > xs[i + 1]) xs[i] = xs[i + 1]
    }
    for (let i = 1; i < xs.length; i++) {
      if (xs[i] < xs[i - 1]) xs[i] = xs[i - 1]
    }
  }

  const tierPins: [TvPin[], TvPin[], TvPin[]] = [[], [], []]
  const lastRight: [number, number, number] = [-Infinity, -Infinity, -Infinity]

  const all: TvPin[] = items.map(({ group, anchorFrac, y }, i) => {
    let x = xs[i]
    let tier: 0 | 1 | 2
    if (x - half >= lastRight[0] + gapFrac) {
      tier = 0
    } else if (x - half >= lastRight[1] + gapFrac) {
      tier = 1
    } else if (x - half >= lastRight[2] + gapFrac) {
      tier = 2
    } else {
      tier = 0
      if (lastRight[1] < lastRight[tier]) tier = 1
      if (lastRight[2] < lastRight[tier]) tier = 2
      x = Math.max(x, lastRight[tier] + gapFrac + half)
    }
    lastRight[tier] = x + half
    const pin: TvPin = { group, anchorFrac, y, labelFrac: x, tier }
    tierPins[tier].push(pin)
    return pin
  })

  for (const row of tierPins) {
    if (row.length === 0) continue
    const last = row[row.length - 1]
    if (last.labelFrac > 1 - half) {
      last.labelFrac = 1 - half
      for (let i = row.length - 2; i >= 0; i--) {
        row[i].labelFrac = Math.min(row[i].labelFrac, row[i + 1].labelFrac - step)
      }
    }
    for (let i = 0; i < row.length; i++) {
      row[i].labelFrac = Math.max(half, row[i].labelFrac)
      if (i > 0) {
        row[i].labelFrac = Math.min(1 - half, Math.max(row[i].labelFrac, row[i - 1].labelFrac + step))
      }
    }
  }

  return all.sort((a, b) => a.anchorFrac - b.anchorFrac || a.group.id - b.group.id)
}
