import { useEffect, useMemo, useState } from 'react'
import type { ElevationPoint } from '../types'
import type { CoverClimbs } from '../lib/pack-cover'
import { settleLimited } from '../lib/pack-forecast'
import { loadRouteClimbs } from './use-climb-names'

/** Stages whose cols load at once (each is one cached /cols request, plus the sides) */
const COLS_AT_ONCE = 4

/**
 * Every stage's climbs and col names, for the cover's "last listed col": the same loader as
 * each stage page (so its requests are cached for the pages that print next). A stage reads
 * 'loading' until its answer, 'failed' when the cols request failed
 */
export function usePackCoverClimbs(profiles: readonly ElevationPoint[][]): CoverClimbs[] {
  const [loaded, setLoaded] = useState<{ for: readonly ElevationPoint[][]; climbs: CoverClimbs[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    const climbs: CoverClimbs[] = profiles.map(() => ({ status: 'loading' }))
    const tasks = profiles.map((profile, i) => async () => {
      try {
        const r = await loadRouteClimbs(profile)
        climbs[i] = { status: 'ready', climbs: r.climbs, names: r.names }
      } catch {
        climbs[i] = { status: 'failed' }
      }
      if (!cancelled) setLoaded({ for: profiles, climbs: [...climbs] })
    })
    void settleLimited(tasks, COLS_AT_ONCE)
    return () => { cancelled = true }
  }, [profiles])

  return useMemo(
    () => (loaded && loaded.for === profiles ? loaded.climbs : profiles.map((): CoverClimbs => ({ status: 'loading' }))),
    [loaded, profiles],
  )
}
