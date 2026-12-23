import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { useRouteExport } from './use-route-export'
import { openParsedRoute, parseRouteFile, ROUTE_IMPORTED_EVENT } from './use-route-file-import'
import { loadRaceFile, raceLineKey } from '../lib/race-line-loader'
import { FINALE_M, parseColParam, parseRaceKm, parseRaceParams, raceFitStem, splitLineKey, withoutRaceParams, type RaceAction } from '../lib/race-lines'
import { withRiderDetail } from '../lib/error-text'
import { colDetail } from '../services/cols'
import { countRace } from '../services/race-events'
import { useCheckStore } from '../store/check-store'
import { useRaceLandingStore, visitRaceLine } from '../store/race-landing-store'
import { loadRaceLanding } from '../lib/race-landing-loader'

/** Zoom a col sheet opens at (same as a col picked in the search) */
const COL_ZOOM = 12
/** Zoom a road feature's "Open in planner at km X" opens at */
const KM_ZOOM = 15
/** How long a handoff waits for the map before it gives up on moving it */
const MAP_WAIT_MS = 15000

type MapBridge = Window & { __mapFlyTo?: (center: [number, number], zoom?: number) => void }

/** Resolves once the map can be moved (MapView exposes its flyTo), or after MAP_WAIT_MS */
function mapReady(): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now()
    const tick = () => {
      if ((window as MapBridge).__mapFlyTo) { resolve(true); return }
      if (Date.now() - started > MAP_WAIT_MS) { resolve(false); return }
      setTimeout(tick, 100)
    }
    tick()
  })
}

/**
 * The race pages' buttons (races/links.ts) answered in the planner, once per load:
 * - `?check=race-<key>`: the race landing (council 24): our bundled line, never re-routed, on the
 *   ride view framed on the final 20 km, its Check card closed behind "Show the check"
 *   (race_check, counted where the check starts)
 * - `?race=<key>`: the same line as an imported route, no routing call (race_to_plan)
 * - `?race=<key>&fly=finale`: the flight over the final 20 km, paused (race_fly)
 * - `?race=<key>&fit=1`: our line's FIT, downloaded once the line is on the map (race_fit)
 * - `?race=<key>&km=<km>`: as `?race=`, the map centred on that km (a road feature row)
 * - `?col=<id>`: that curated col's sheet (the Tour cols page)
 * The URL is cleaned at once, so a reload doesn't open it again
 */
export function useRaceHandoff() {
  const { t } = useTranslation()
  const done = useRef(false)
  const { exportRoute, canExport } = useRouteExport()
  const routeCoords = useRouteStore((s) => s.routeCoords)
  /** The line a `fit=1` waits for (by identity), its FIT name and race slug */
  const [fitFor, setFitFor] = useState<{ coords: unknown; stem: string; slug: string } | null>(null)

  useEffect(() => {
    if (done.current) return
    done.current = true
    const params = new URLSearchParams(window.location.search)
    const race = parseRaceParams(params)
    const col = parseColParam(params)
    const km = parseRaceKm(params)
    if (!race && !col) return
    const rest = withoutRaceParams(params)
    rest.delete('col')
    const query = rest.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)

    if (col) void openCol(col)
    if (race) void openRace(race.key, race.action)

    async function openCol(id: string) {
      useRouteStore.getState().setSelectedColId(id)
      try {
        const [detail, ready] = await Promise.all([colDetail(id), mapReady()])
        if (ready && useRouteStore.getState().selectedColId === id) (window as MapBridge).__mapFlyTo?.([detail.lon, detail.lat], COL_ZOOM)
      } catch {
        // The sheet says it couldn't load the col and offers Retry
      }
    }

    /**
     * The landing for the line just opened: the ride view on the finale (ElevationChart frames
     * it), then the race's own data. Water is never checked by itself here (a 240 km check on
     * the anonymous throttle): the card's automatic check is marked done, the rider taps Check water
     */
    async function land(lineKey: string, slug: string, title: string) {
      const check = useCheckStore.getState()
      if (check.session) check.markWaterAsked(check.session.id)
      const id = useRaceLandingStore.getState().start({ lineKey, slug, title, coords: useRouteStore.getState().routeCoords })
      try {
        const data = await loadRaceLanding(lineKey)
        const d = new Date()
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        useRaceLandingStore.getState().setData(id, data, visitRaceLine(lineKey, data.changes, today))
      } catch {
        // The map, profile, Fly and FIT stand without it; the race details just don't show
      }
    }

    async function openRace(key: string, action: RaceAction) {
      const store = useRouteStore.getState()
      const lineKey = raceLineKey(key)
      const slug = lineKey ? splitLineKey(lineKey)?.slug : null
      if (!lineKey || !slug) {
        store.addToast(t('check.error'), 'error')
        return
      }
      store.setLoading(true, t('check.measuring'))
      try {
        const parsed = await parseRouteFile(await loadRaceFile(lineKey))
        // The Check card counts race_check itself (openParsedRoute); a login round trip
        // reopens it uncounted
        await openParsedRoute(parsed, { check: action === 'check', openCheck: action !== 'check', measuring: t('check.measuring') })
        window.dispatchEvent(new Event(ROUTE_IMPORTED_EVENT))
        if (action === 'check') void land(lineKey, slug, parsed.data.courseName ?? lineKey)
        if (action === 'plan') countRace('race_to_plan', slug)
        if (action === 'plan' && km !== null && (await mapReady())) {
          // After the import's own fit (1 s): the km view is what the rider asked for
          await new Promise((r) => setTimeout(r, 1100))
          const data = useRouteStore.getState().elevationData
          const at = data.find((p) => p.distance >= km * 1000) ?? data[data.length - 1]
          if (at) (window as MapBridge).__mapFlyTo?.([at.lng, at.lat], KM_ZOOM)
        }
        if (action === 'fit') {
          const s = useRouteStore.getState()
          setFitFor({ coords: s.routeCoords, stem: raceFitStem(parsed.data.courseName ?? lineKey, s.routeData?.totalDistance ?? 0), slug })
        }
        if (action === 'fly') {
          // Opens paused at the start of the final 20 km (no autoplay), once the map is there
          await mapReady()
          const s = useRouteStore.getState()
          const total = s.elevationData.length > 0 ? s.elevationData[s.elevationData.length - 1].distance : 0
          if (total > 0) {
            s.startFlyover({ fromM: Math.max(0, total - FINALE_M), toM: total, paused: true })
            countRace('race_fly', slug)
          }
        }
      } catch (err) {
        useRouteStore.getState().addToast(withRiderDetail(t('check.error'), err), 'error')
      } finally {
        useRouteStore.getState().setLoading(false)
      }
    }
  }, [t])

  // `fit=1`: the FIT goes once the line is on the map (the export reads the rendered line)
  useEffect(() => {
    if (!fitFor || fitFor.coords !== routeCoords || !canExport) return
    const want = fitFor
    setFitFor(null)
    void exportRoute('fit', [], { fileStem: want.stem }).then((ok) => { if (ok) countRace('race_fit', want.slug) })
  }, [fitFor, routeCoords, canExport, exportRoute])
}
