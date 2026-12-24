import { currentOwner, DEVICE } from '../lib/access'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { useCheckStore, type CheckParsed } from '../store/check-store'
import { parseFitFile } from '../lib/fit-parser'
import { parseGpxFile } from '../lib/gpx-parser'
import { withRiderDetail } from '../lib/error-text'
import { fileGainOf, withDemElevation } from '../lib/check-import'
import { browserTileFetcher } from '../lib/dem-elevation'
import { markUnroutedLine } from '../lib/check-sides'
import { TERRAIN_SOURCE } from '../config/constants'
import { countCheck } from '../services/check-events'
import { isSampleFile } from '../lib/check-sample'
import { raceKeyOfFile, splitLineKey } from '../lib/race-lines'
import { raceLineRoute } from '../lib/race-line-route'
import { countRace } from '../services/race-events'

/** Fired on window after a file opened: the phone menu closes so the ride card shows */
export const ROUTE_IMPORTED_EVENT = 'rideplanner:route-imported'

/** Read a GPX or FIT file in the browser (the file itself is never sent anywhere) */
export async function parseRouteFile(file: File): Promise<CheckParsed> {
  if (file.name.toLowerCase().endsWith('.gpx')) {
    const text = await file.text()
    return { kind: 'gpx', data: parseGpxFile(text), raw: null, name: file.name, text }
  }
  const arrayBuffer = await file.arrayBuffer()
  return { kind: 'fit', data: parseFitFile(arrayBuffer), raw: new Uint8Array(arrayBuffer), name: file.name }
}

/**
 * Put a parsed file on the map with one elevation source: our measurement from the elevation
 * tiles the map already uses (all of them, or none), else the file's own heights. With
 * `check`, the Route Check card opens for it and the check is counted (anonymously), unless
 * `count` is false (the same check back after a login redirect)
 */
export async function openParsedRoute(parsed: CheckParsed, { check, measuring, count = true, openCheck = true }: { check: boolean; measuring: string; count?: boolean; openCheck?: boolean }): Promise<void> {
  const store = useRouteStore.getState()
  store.setLoading(true, measuring)
  // Our race lines carry the heights the card's own sampler measured at build (the same tiles,
  // the same points): taken as they are, so the page and the card agree to the metre, with no
  // tile download. Anything else is measured here
  const raceKey = raceKeyOfFile(parsed.name)
  const race = raceKey && parsed.kind === 'gpx' ? raceLineRoute(parsed.data) : null
  const { data, measure } = race ?? (currentOwner() === DEVICE
    ? { data: parsed.data, measure: { source: fileGainOf(parsed.data) === null ? 'none' as const : 'file' as const,
      fileGain: fileGainOf(parsed.data), demFailure: null } }
    : await withDemElevation(parsed.data, browserTileFetcher(TERRAIN_SOURCE.tiles[0])))
  if (parsed.kind === 'gpx') store.setRouteFromGpx(data)
  else store.setRouteFromFit(data, parsed.raw ?? new Uint8Array())
  const after = useRouteStore.getState()
  // Sides on a line we didn't route go through build B's rule (lib/check-sides)
  markUnroutedLine(after.elevationData)
  if (check) {
    // Our sample ("Try a sample") is labelled on the card and counted apart from riders' files
    const sample = isSampleFile(parsed.name)
    // `openCheck: false` (a race page's landing): the session is there, its card closed, behind "Show the check"
    useCheckStore.getState().start({ coords: after.routeCoords, measure, parsed, sample }, { open: openCheck })
    // A race page's "Check this route" is counted for its race, apart from riders' own files
    const raceSlug = raceKey ? splitLineKey(raceKey)?.slug : null
    if (count) {
      if (raceSlug) countRace('race_check', raceSlug)
      else countCheck(sample ? 'check_sample' : 'check_started')
    }
  }
}

/**
 * Open a GPX or FIT file as the route on the map (Import panel, the empty state and Route
 * Check). The rider lands on the course and its ride card (plan panel), not on Places.
 * `check`: the Route Check card opens on top (the check's own result replaces the toast)
 */
export function useRouteFileImport({ check = false, count = true }: { check?: boolean; count?: boolean } = {}) {
  const setLoading = useRouteStore((s) => s.setLoading)
  const addToast = useRouteStore((s) => s.addToast)
  const { t } = useTranslation()

  return useCallback(
    async (file: File) => {
      const isGpx = file.name.toLowerCase().endsWith('.gpx')
      setLoading(true, isGpx ? 'Parsing GPX file...' : 'Parsing FIT file...')
      try {
        const parsed = await parseRouteFile(file)
        await openParsedRoute(parsed, { check, count, openCheck: false, measuring: t('check.measuring') })
        window.dispatchEvent(new Event(ROUTE_IMPORTED_EVENT))
        if (!check) addToast(t('upload.success'), 'success')
      } catch (err) {
        addToast(withRiderDetail(t(check ? 'check.error' : 'upload.error'), err), 'error')
      } finally {
        setLoading(false)
      }
    },
    [check, count, setLoading, addToast, t],
  )
}
