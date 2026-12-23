import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { apiClient } from '../services/api-client'
import { coordsWithElevation } from '../lib/course-coords'
import { colSummitPois } from '../lib/col-fit'
import { buildDayCourses, dayFileStem, dayFitRequest, daysZipName, type DayCourse, type DayRange } from '../lib/stage-fit'
import { includeRefillsByDefault, refillCoursePois } from '../lib/refill-export'
import { refillGapThreshold } from '../lib/refill-gaps'
import { useRefillPrefs } from '../store/refill-prefs-store'
import { triggerDownload } from './use-route-export'
import { openRoadbook } from './use-roadbook'
import type { ReconStage } from './use-recon-pack'
import type { POI } from '../types'
import { routeNameNow, useRouteName } from './use-route-name'

const NO_POIS: POI[] = []

/**
 * One FIT course per day of a split route, through the same export as the whole route
 * (POST /routes/export/fit). Course points = the selected POIs and route notes plus
 * `extra` (refills, sectors, descent tops: what Export and share has switched on) and the
 * cols put in the course (summit points, always), each on its day at the day's km. `defaultExtras` is what the Days section sends: the refills the
 * route's place search found, on for rides over four hours, as Export and share defaults.
 * `legs` = useStages().legs, `totalSeconds` = the whole ride's time (the caller has both)
 */
export function useDayFit(legs: readonly (DayRange & { toName?: string })[], totalSeconds: number) {
  const { t } = useTranslation()
  const addToast = useRouteStore((s) => s.addToast)
  const routeName = useRouteName()
  // Each day's file name (its FIT and its roadbook PDF), without building the courses
  const stems = useMemo(
    () => legs.map((l, i) => dayFileStem(routeName?.trim() || 'Route', i + 1, legs.length, l.endM - l.startM)),
    [legs, routeName],
  )
  const [busy, setBusy] = useState<number | 'all' | null>(null)

  const courses = useCallback((extra: POI[]): DayCourse[] => {
    const s = useRouteStore.getState()
    const coords = coordsWithElevation(s.routeCoords, s.elevationData)
    const chosen = [...(s.selectedPois ?? []), ...extra]
    const pois = [...chosen, ...colSummitPois(s.elevationData, s.plannerWaypoints, chosen)]
    return buildDayCourses(coords, s.elevationData, legs, pois, routeNameNow(s))
  }, [legs])

  const fitOf = useCallback(async (c: DayCourse): Promise<Uint8Array> => {
    // The day's D+ travels with it: the file's total ascent is the Days list's figure
    const req = dayFitRequest(c)
    const blob = await apiClient.exportCurrentFit(req.coordinates, req.selectedPois, req.name, useRouteStore.getState().routingProfile, req.totals)
    return new Uint8Array(await blob.arrayBuffer())
  }, [])

  const defaultExtras = useCallback((): POI[] => {
    if (!includeRefillsByDefault(totalSeconds)) return NO_POIS
    const s = useRouteStore.getState()
    return refillCoursePois(s.elevationData, s.pois, s.selectedPois ?? [], { food: useRefillPrefs.getState().foodStops, threshold: refillGapThreshold(s.isHotDay) })
  }, [totalSeconds])

  /** Day `n` (1-based) as `<Route>_D<n>_<km>km.fit` */
  const downloadDay = useCallback(async (n: number, extra: POI[] = defaultExtras()) => {
    if (busy !== null) return
    const course = courses(extra)[n - 1]
    if (!course) return
    setBusy(n)
    try {
      const bytes = await fitOf(course)
      triggerDownload(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), course.fileName)
    } catch {
      addToast(t('stages.fitFailed', { n }), 'error')
    } finally {
      setBusy(null)
    }
  }, [busy, courses, fitOf, defaultExtras, addToast, t])

  /** Every day in one zip (fflate loaded on first use), files named so they sort by day */
  const downloadAll = useCallback(async (extra: POI[] = defaultExtras()) => {
    if (busy !== null) return
    const all = courses(extra)
    if (all.length < 2) return
    setBusy('all')
    try {
      const { zipSync } = await import('fflate')
      const entries: Record<string, [Uint8Array, { level: 0 }]> = {}
      // One day at a time: N small requests, like the team pack zip. FIT is already compact: stored
      for (const c of all) entries[c.fileName] = [await fitOf(c), { level: 0 }]
      const zip = zipSync(entries)
      const name = routeNameNow()
      triggerDownload(new Blob([zip as BlobPart], { type: 'application/zip' }), daysZipName(name, all.length))
      addToast(t('stages.fitZipDone', { count: all.length }), 'success')
    } catch {
      addToast(t('stages.fitZipFailed'), 'error')
    } finally {
      setBusy(null)
    }
  }, [busy, courses, fitOf, defaultExtras, addToast, t])

  /**
   * The recon pack's stages: each day's FIT (same courses as above) and its day roadbook,
   * titled with the day's file name and headed "Day 2 · <overnight stop, else the route>"
   */
  const reconStages = useCallback((extra: POI[] = defaultExtras()): ReconStage[] => {
    const routeName = routeNameNow()
    return courses(extra).map((c) => ({
      n: c.day,
      stem: c.fileName.replace(/\.fit$/, ''),
      header: t('recon.dayHeader', { n: c.day, name: legs[c.day - 1]?.toName || routeName }),
      fit: () => fitOf(c),
      show: () => openRoadbook(c.day),
    }))
  }, [courses, fitOf, defaultExtras, legs, t])

  return { days: legs.length, busy, downloadDay, downloadAll, reconStages, stems }
}
