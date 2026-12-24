import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { useTeamPackStore, type TeamPackRow } from '../store/team-pack-store'
import { parseFitFile } from '../lib/fit-parser'
import { parseGpxFile } from '../lib/gpx-parser'
import { computeRouteStats } from '../lib/route-stats'
import { isCourseFile, nameFromFile, orderPack } from '../lib/team-pack'
import { useRouteFileImport } from './use-route-file-import'

async function parseRow(file: File, index: number): Promise<TeamPackRow> {
  const isGpx = file.name.toLowerCase().endsWith('.gpx')
  const data = isGpx ? parseGpxFile(await file.text()) : parseFitFile(await file.arrayBuffer())
  if (data.coordinates.length < 2) throw new Error('no track')
  const stats = computeRouteStats(data.elevationData)
  return {
    id: `${Date.now().toString(36)}-${index}`,
    fileName: file.name,
    name: nameFromFile(file.name),
    startTime: data.startTime,
    data,
    distance: data.elevationData.length > 1 ? stats.distance : data.totalDistance,
    gain: stats.gain,
  }
}

/**
 * The Import panel's picker and drop zone: one file opens on the map as before; several
 * open the Team pack view in the Routes panel, one row per file, nothing loaded on the map
 */
export function useTeamPackImport() {
  const importOne = useRouteFileImport({ check: true })
  const openPack = useTeamPackStore((s) => s.openPack)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const setLoading = useRouteStore((s) => s.setLoading)
  const addToast = useRouteStore((s) => s.addToast)
  const { t } = useTranslation()

  return useCallback(
    async (list: FileList | File[]) => {
      const files = Array.from(list).filter((f) => isCourseFile(f.name))
      if (files.length === 0) {
        if (list.length > 0) addToast(t('teamPack.noCourseFiles'), 'error')
        return
      }
      if (files.length === 1) {
        await importOne(files[0])
        return
      }
      setLoading(true, t('teamPack.reading', { count: files.length }))
      try {
        const results = await Promise.allSettled(files.map((f, i) => parseRow(f, i)))
        const rows = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
        const failed = files.filter((_, i) => results[i].status === 'rejected').map((f) => f.name)
        if (failed.length > 0) addToast(t('teamPack.someFailed', { files: failed.join(', ') }), 'error')
        if (rows.length === 0) return
        openPack(orderPack(rows))
        setActivePanel('routes')
      } finally {
        setLoading(false)
      }
    },
    [importOne, openPack, setActivePanel, setLoading, addToast, t],
  )
}
