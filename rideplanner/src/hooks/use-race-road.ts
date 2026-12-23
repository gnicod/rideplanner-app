import { useEffect, useState } from 'react'
import { useRouteStore } from '../store/route-store'
import { useCheckStore } from '../store/check-store'
import { useRaceLanding } from '../store/race-landing-store'
import { loadRaceLanding, type RaceLandingData } from '../lib/race-landing-loader'
import { raceKeyOfFile, splitLineKey } from '../lib/race-lines'
import type { RaceLandingRoad } from '../lib/race-landing'

export interface RaceRoad {
  /** "il-lombardia-2026" */
  lineKey: string
  /** "il-lombardia" */
  slug: string
  road: RaceLandingRoad
  /** The race pages' path prefix per language ("/races", "/fr/courses"): the list's sub-page */
  pageBase: RaceLandingData['pageBase']
}

// One landing file per line key, loaded once per tab (a lazy chunk of a few KB)
const loaded = new Map<string, Promise<RaceLandingData | null>>()
function landingOf(lineKey: string): Promise<RaceLandingData | null> {
  let p = loaded.get(lineKey)
  if (!p) {
    p = loadRaceLanding(lineKey).catch(() => null)
    loaded.set(lineKey, p)
  }
  return p
}

/**
 * The road features of the race line on the map (council 22, RF2), or null: another route, an
 * edit (a race line edited is no longer the race's line), or a line without road features. Read
 * from the landing file the race page's "Open in RidePlanner" already loaded, else (a race file
 * dropped on the Check) from the same file by its line key. No live call to any map service
 */
export function useRaceRoad(): RaceRoad | null {
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const landing = useRaceLanding()
  const session = useCheckStore((s) => s.session)
  const sessionKey = session && session.coords === routeCoords ? raceKeyOfFile(session.parsed?.name) : null
  const lineKey = landing?.lineKey ?? sessionKey
  const fromLanding = landing?.data ?? null
  const [fetched, setFetched] = useState<{ key: string; data: RaceLandingData | null } | null>(null)

  useEffect(() => {
    if (!lineKey || fromLanding) return
    let live = true
    void landingOf(lineKey).then((data) => { if (live) setFetched({ key: lineKey, data }) })
    return () => { live = false }
  }, [lineKey, fromLanding])

  if (!lineKey) return null
  const data = fromLanding ?? (fetched?.key === lineKey ? fetched.data : null)
  const slug = splitLineKey(lineKey)?.slug
  if (!data?.road || !slug || !data.road.points) return null
  return { lineKey, slug, road: data.road, pageBase: data.pageBase }
}
