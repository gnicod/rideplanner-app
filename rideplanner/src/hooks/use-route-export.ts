import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { apiClient } from '../services/api-client'
import { coordsWithElevation, routeFitTotals } from '../lib/course-coords'
import { colSummitPois } from '../lib/col-fit'
import type { POI } from '../types'
import { useRouteName } from './use-route-name'

export type ExportFormat = 'fit' | 'gpx'

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Download the current route as a FIT course or a GPX track. `extraPois` (the refills, when
 * the rider asks for them) go in next to the selected POIs: course points in FIT, wpt in GPX.
 * The cols put in the course (their summit vias) always go in as summit points
 */
export function useRouteExport() {
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const elevationData = useRouteStore((s) => s.elevationData)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const plannerWaypoints = useRouteStore((s) => s.plannerWaypoints)
  const addToast = useRouteStore((s) => s.addToast)
  const { t } = useTranslation()
  const [exporting, setExporting] = useState<ExportFormat | null>(null)

  const courseName = useRouteName()
  const fileName = courseName.replace(/[^a-z0-9_-]/gi, '_').toLowerCase()
  const canExport = routeCoords.length >= 2

  /** True once the file is downloaded. `fileStem`: the file name without its extension (Route Check: `Name_62km`) */
  const exportRoute = useCallback(async (format: ExportFormat, extraPois: POI[] = [], opts: { fileStem?: string } = {}): Promise<boolean> => {
    if (!canExport || exporting) return false
    setExporting(format)
    try {
      const chosen = [...(selectedPois ?? []), ...extraPois]
      const pois = [...chosen, ...colSummitPois(elevationData, plannerWaypoints, chosen)]
      const blob = format === 'fit'
        ? await apiClient.exportCurrentFit(coordsWithElevation(routeCoords, elevationData), pois, courseName, routingProfile, routeFitTotals(elevationData))
        : await apiClient.exportCurrentGpx(elevationData, courseName, pois)
      triggerDownload(blob, `${opts.fileStem ?? fileName}.${format}`)
      return true
    } catch {
      addToast(t('export.failed'), 'error')
      return false
    } finally {
      setExporting(null)
    }
  }, [canExport, exporting, routeCoords, elevationData, selectedPois, plannerWaypoints, courseName, fileName, routingProfile, addToast, t])

  return { exportRoute, exporting, canExport }
}
