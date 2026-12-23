import { useCallback, useEffect, useRef, type DragEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteFileImport } from './use-route-file-import'
import { loadSampleFile } from '../lib/check-sample'
import { withRiderDetail } from '../lib/error-text'
import { CHECK_SAMPLE_PARAM_VALUE, handoffOf, parkCheckForLogin, takeAboutCheckFile, takeCheckResume } from '../lib/check-handoff'
import { markSavedHeights, measureOfSummary, type StoredRoute } from '../lib/saved-route'
import { useCheckStore } from '../store/check-store'
import { useRouteStore } from '../store/route-store'

/** Open a file as a Route Check (no login, parsed in the browser, nothing stored) */
export function useCheckFile() {
  return useRouteFileImport({ check: true })
}

/** "Try a sample": the Route Check on our bundled sample route (lib/check-sample) */
export function useCheckSample() {
  const checkFile = useRouteFileImport({ check: true })
  const setLoading = useRouteStore((s) => s.setLoading)
  const addToast = useRouteStore((s) => s.addToast)
  const { t } = useTranslation()
  return useCallback(async () => {
    setLoading(true, t('check.measuring'))
    let file: File
    try {
      file = await loadSampleFile()
    } catch (err) {
      // The sample's chunk didn't load (offline, a new deploy): say so
      setLoading(false)
      addToast(withRiderDetail(t('check.error'), err), 'error')
      return
    }
    await checkFile(file)
  }, [checkFile, setLoading, addToast, t])
}

/** A hidden file input for the check, and a function that opens it */
export function useCheckPicker(): { pick: () => void; input: ReactNode } {
  const checkFile = useCheckFile()
  const ref = useRef<HTMLInputElement>(null)
  const input = (
    <input
      ref={ref}
      type="file"
      // Its own accept order, so it never collides with the Import panel's or the start card's input
      accept=".gpx,.fit,application/gpx+xml"
      data-testid="check-file-input"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void checkFile(file)
      }}
    />
  )
  return { pick: () => ref.current?.click(), input }
}

/** The first file of a drag-and-drop, when it is a GPX or a FIT */
export function droppedRouteFile(e: DragEvent): File | null {
  const file = e.dataTransfer?.files?.[0]
  if (!file) return null
  return /\.(gpx|fit)$/i.test(file.name) ? file : null
}

/**
 * The file a rider dropped on /about (the hero drop zone, behind a flag) comes in through
 * sessionStorage and `?check=about`: open its check once, then clean the URL. Its "Try a
 * sample" link opens `?check=sample`: the check of our bundled sample, the same way.
 * A check parked before a login redirect (parkCheckForLogin) opens again the same way, not
 * counted twice; a shared route in the URL wins and the parked file is dropped
 */
export function useAboutCheckHandoff() {
  const checkFile = useCheckFile()
  const checkSample = useCheckSample()
  const reopenCheck = useRouteFileImport({ check: true, count: false })
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    const params = new URLSearchParams(window.location.search)
    const asked = params.get('check')
    if (asked !== 'about' && asked !== CHECK_SAMPLE_PARAM_VALUE) {
      done.current = true
      const parked = takeCheckResume()
      if (!parked || params.has('s') || params.has('r')) {
        useCheckStore.getState().setResuming(false)
        return
      }
      void reopenCheck(parked).finally(() => useCheckStore.getState().setResuming(false))
      return
    }
    done.current = true
    params.delete('check')
    const query = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)
    // "Try a sample" on /about: our bundled sample, no file handed over
    if (asked === CHECK_SAMPLE_PARAM_VALUE) { void checkSample(); return }
    const file = takeAboutCheckFile()
    if (file) void checkFile(file)
  }, [checkFile, checkSample, reopenCheck])
}

/**
 * Before a login redirect: the check on screen (a dropped file, not a saved one) is parked in
 * this tab so it comes back after the login (a logged-out check survives the login, like a plan)
 */
export function parkCheckBeforeLogin(): void {
  const { session } = useCheckStore.getState()
  const { routeCoords } = useRouteStore.getState()
  if (!session?.parsed || session.coords !== routeCoords) return
  parkCheckForLogin(handoffOf(session.parsed))
}

/**
 * After a saved route went on the map (loadSavedRoute): its profile is marked the way the
 * file's line was (terrain heights, a line we didn't route), and a route saved from a Route
 * Check gets its check back (`open`: the card on top; else behind "Show the check").
 * True when the route carried a check
 */
export function afterSavedRouteLoad(route: Pick<StoredRoute, 'elevationSource' | 'checkSummary'>, { shared, open }: { shared: boolean; open: boolean }): boolean {
  const s = useRouteStore.getState()
  markSavedHeights(s.elevationData, route.elevationSource ?? undefined)
  if (!route.checkSummary) return false
  useCheckStore.getState().start({ coords: s.routeCoords, measure: measureOfSummary(route.checkSummary), shared }, { open })
  return true
}

/** "Show the check": opens the closed card of the checked file on the map, or null when there is none */
export function useShowCheck(): (() => void) | null {
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const closed = useCheckStore((s) => s.session !== null && s.session.coords === routeCoords && !s.open)
  const setOpen = useCheckStore((s) => s.setOpen)
  return closed ? () => setOpen(true) : null
}

/** The Route Check card is on screen for this line: the card carries the result, no toast */
export function checkCardShowing(coords: readonly unknown[]): boolean {
  const { session, open } = useCheckStore.getState()
  return open && session !== null && session.coords === coords
}
