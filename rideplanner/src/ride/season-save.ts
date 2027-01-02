import { currentOwner } from '../lib/access'
import { rounds, seasonFixtures } from './season-calendar'
import { fixtureKey, newSeason, squadIds, type Season } from './season'

export function seasonKey() {
  return 'rideplanner.season.v1.' + currentOwner()
}

export interface SeasonSave {
  key: string
  raw: string | null
  season: Season
}

// Keep one atomic snapshot per profile. Reject unknown or incompatible saves
// instead of silently starting over on a full disk or calendar change.
export function readSeason(): SeasonSave | null {
  try {
    const key = seasonKey()
    const raw = localStorage.getItem(key)
    const data = raw === null ? newSeason(Date.now() & 0x7fffffff) : JSON.parse(raw)
    // Keep the storage key and raw snapshot for the existing stale-write
    // guard. Never invent results or insert races ahead of an active ride.
    if (data.version === 1 && Array.isArray(data.scores)) {
      const previous = seasonFixtures({ compactThrough: rounds.length - 1 })
      const entered = data.scores.length + (data.ride ? 1 : 0)
      if (entered > previous.length) return null
      data.version = 2
      data.compactThrough = entered ? Math.max(...previous.slice(0, entered).map(f => f.round)) : undefined
    }
    const season: Season = data
    const last = season.compactThrough
    if (last !== undefined && (!Number.isInteger(last) || last < 0 || last >= rounds.length)) return null
    const fixtures = seasonFixtures(season)
    if (season.version !== 2 || !Number.isInteger(season.seed) || !Number.isInteger(season.number)
      || ![20, 30, 45].includes(season.minutes) || !Array.isArray(season.scores) || !season.active
      || season.scores.length > fixtures.length || typeof season.review !== 'boolean'
      || (season.review && !season.scores.length)) return null
    const stages = new Map<string, number>()
    for (const [i, s] of season.scores.entries()) {
      if (s.key !== fixtureKey(fixtures[i]) || !Array.isArray(s.points) || s.points.length !== squadIds.length ||
        !s.points.every(p => Number.isInteger(p) && p >= 0)) return null
      const f = fixtures[i]
      if (f.stage === f.total) stages.delete(f.slug)
      else stages.set(f.slug, f.stage)
    }
    const next = fixtures[season.scores.length]
    if (season.ride && (!next || season.review || typeof season.ride !== 'string' || !season.active[next.slug])) return null
    for (const [slug, n] of stages) if (!season.active[slug] || season.active[slug].done !== n) return null
    for (const [slug, race] of Object.entries(season.active)) {
      if (race.done !== (stages.get(slug) ?? 0) || !race.field.riders.length || race.field.riders.some(p => !p.rosterId)) return null
    }
    return { key, raw, season }
  } catch {
    return null
  }
}

export function storeSeason(from: SeasonSave, season: Season): SeasonSave {
  if (from.key !== seasonKey() || localStorage.getItem(from.key) !== from.raw) throw Error('Season has changed')
  const raw = JSON.stringify(season)
  localStorage.setItem(from.key, raw)
  return { key: from.key, raw, season }
}
