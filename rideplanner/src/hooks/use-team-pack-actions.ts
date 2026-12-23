import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { useTeamPackStore, type PackSheet, type TeamPackRow } from '../store/team-pack-store'
import { apiClient } from '../services/api-client'
import { coordsWithElevation, routeFitTotals } from '../lib/course-coords'
import { effectiveStart, stageProfile, zipEntryName } from '../lib/team-pack'
import { usableStart } from '../lib/pack-forecast'
import { packStageStem } from '../lib/recon-pack'
import { packRowNotes } from '../lib/staff-sheet'
import { closeRoadbook, openRoadbook } from './use-roadbook'
import { changeDeparture } from './use-ride-times'
import type { ReconStage } from './use-recon-pack'

/** Longest wait for one roadbook sheet (its map snapshot gives up at 12 s) */
const SHEET_TIMEOUT_MS = 20_000
/** Breathing room after the print dialog closes, before the next route swaps in */
const BETWEEN_PRINTS_MS = 400

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

function roadbookIsOpen(): boolean {
  return document.querySelector('[role="dialog"][data-route-name]') !== null
}

/**
 * Resolves true once the open roadbook shows `name` and its map image is done (or given up),
 * so the sheet prints with its map; false only when the rider closed it. A sheet that is not
 * ready at the cap prints as it stands: one stage never holds the rest of the queue
 */
async function sheetReady(name: string): Promise<boolean> {
  const until = Date.now() + SHEET_TIMEOUT_MS
  // Let React render the new route before the first look
  await sleep(50)
  while (Date.now() < until) {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"][data-route-name]')
    if (!dialog && !window.location.search.includes('print=roadbook')) return false
    const map = dialog?.querySelector<HTMLElement>('[data-snapshot]')
    const mapReady = dialog?.dataset.routeName === name && !!map && map.dataset.snapshot !== 'loading'
    // The forecast and the meeting-point QR codes load alongside: waited for too, but a
    // slow forecast never holds the sheet past the cap (it prints without values)
    if (mapReady && !dialog?.querySelector('[data-print-pending]')) return true
    await sleep(100)
  }
  return roadbookIsOpen()
}

/**
 * Resolves once the open roadbook shows one of the pack's own pages (`testId`: the cover with
 * its cols loaded, the staff sheet with its QR codes drawn), or the cap passed: the cover then
 * prints "Not loaded" for the stages still waiting. false when the rider closed it or it never came
 */
async function packSheetReady(testId: string): Promise<boolean> {
  const until = Date.now() + SHEET_TIMEOUT_MS
  await sleep(50)
  let shown = false
  while (Date.now() < until) {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"][data-route-name]')
    if (!dialog && !window.location.search.includes('print=roadbook')) return false
    shown = !!dialog?.querySelector(`[data-testid="${testId}"]`)
    if (shown && !dialog?.querySelector('[data-print-pending]')) return true
    await sleep(100)
  }
  return shown
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  // Some browsers read the URL after click returns
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * The Team pack's actions: open a row on the map (and its roadbook), download one row or every row
 * as FIT courses (all in one zip), and print every roadbook one after the other.
 * FIT export needs no saved route and no login: it is built from the coordinates
 */
export function useTeamPackActions() {
  const setRouteFromGpx = useRouteStore((s) => s.setRouteFromGpx)
  const setSavedRouteId = useRouteStore((s) => s.setSavedRouteId)
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const addToast = useRouteStore((s) => s.addToast)
  const setShown = useTeamPackStore((s) => s.setShown)
  const { t } = useTranslation()
  const setDepartureTime = useRouteStore((s) => s.setDepartureTime)
  const [zipping, setZipping] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  /** The print queue's place: the cover (page 1), the staff sheet, then roadbook `index` of `total` */
  const [printing, setPrinting] = useState<{ sheet: PackSheet | null; index: number; total: number } | null>(null)
  const setPackSheet = useTeamPackStore((s) => s.setPackSheet)
  const printingRef = useRef(false)

  /**
   * Put a row on the map as a new, unsaved route (its roadbook then reads the draft team
   * name). The pack stays open in the Routes panel, so the next row is one tap away
   */
  const showRow = useCallback((row: TeamPackRow) => {
    setRouteFromGpx({ ...row.data, elevationData: stageProfile(row.data.coordinates, row.data.elevationData), courseName: row.name })
    setSavedRouteId(null)
    // The stage's own feed and meeting points (its file's), and nothing left from the route
    // shown before: its roadbook lists exactly what the staff sheet lists for it
    useRouteStore.setState({ selectedPois: packRowNotes(row).notes })
    // The row's start (typed on /team, else the file's) is the departure of its ETAs, soigneur
    // line, forecast and roadbook. A stage that started more than a day ago (often an
    // organiser's export time) or no start at all: no departure, and its roadbook prints
    // "No start set" and "—" times (a pack stage on the assumed departure never shows a clock)
    const start = usableStart(effectiveStart(row), Date.now())
    if (start !== null) changeDeparture(new Date(start), () => addToast(t('wind.error'), 'error'))
    else setDepartureTime(null)
    // Same coordinates array as the map now has: the roadbook's "Stage N of M" checks it
    setShown(row)
    setActivePanel('routes')
    ;(window as unknown as { __mapFitBounds?: (c: [number, number][], p: number) => void }).__mapFitBounds?.(row.data.coordinates, 80)
  }, [setRouteFromGpx, setSavedRouteId, setShown, setActivePanel, setDepartureTime, addToast, t])

  const openRowRoadbook = useCallback((row: TeamPackRow) => {
    showRow(row)
    openRoadbook()
  }, [showRow])

  /** One row as a FIT course (the zip is these, one after the other) */
  const exportRow = useCallback(async (row: TeamPackRow): Promise<Uint8Array> => {
    const coords = coordsWithElevation(row.data.coordinates, row.data.elevationData)
    // The row's D+ (the figure on the row and its roadbook) as the file's total ascent
    const blob = await apiClient.exportCurrentFit(coords, [], row.name, routingProfile, routeFitTotals(row.data.elevationData))
    return new Uint8Array(await blob.arrayBuffer())
  }, [routingProfile])

  /** One row's FIT, named like its zip entry so a folder of them keeps the pack order */
  const downloadRow = useCallback(async (row: TeamPackRow, index: number, total: number) => {
    if (downloadingId !== null) return
    setDownloadingId(row.id)
    try {
      const bytes = await exportRow(row)
      triggerDownload(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), zipEntryName(index, total, row.name))
    } catch {
      addToast(t('teamPack.fitFailed', { name: row.name }), 'error')
    } finally {
      setDownloadingId(null)
    }
  }, [downloadingId, exportRow, addToast, t])

  const downloadZip = useCallback(async (rows: TeamPackRow[], zipName: string) => {
    if (zipping || rows.length === 0) return
    setZipping(true)
    try {
      const { zipSync } = await import('fflate')
      const entries: Record<string, [Uint8Array, { level: 0 }]> = {}
      // One at a time: N small requests, and a failure names its row
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        // FIT is already compact: stored, not deflated
        entries[zipEntryName(i, rows.length, row.name)] = [await exportRow(row), { level: 0 }]
      }
      const zip = zipSync(entries)
      triggerDownload(new Blob([zip as BlobPart], { type: 'application/zip' }), zipName)
      addToast(t('teamPack.zipDone', { count: rows.length }), 'success')
    } catch {
      addToast(t('teamPack.zipFailed'), 'error')
    } finally {
      setZipping(false)
    }
  }, [zipping, exportRow, addToast, t])

  /**
   * The cover first (the stage list), then one roadbook after another: swap the route in,
   * wait for its sheet and map image, open the print dialog, then the next. Only one
   * snapshot map exists at a time. Closing the roadbook stops the queue
   */
  const printAll = useCallback(async (rows: TeamPackRow[]) => {
    if (printingRef.current || rows.length === 0) return
    printingRef.current = true
    let stopped = false
    try {
      // Page 1: the cover, in the roadbook (stage 1 goes on the map behind it)
      setPrinting({ sheet: 'cover', index: 0, total: rows.length })
      showRow(rows[0])
      setPackSheet('cover')
      openRoadbook()
      if (await packSheetReady('pack-cover-sheet')) {
        window.print()
        await sleep(BETWEEN_PRINTS_MS)
      } else stopped = true
      // Page 2: the staff sheet (every feed and meeting note, the current type filter)
      if (!stopped) {
        setPrinting({ sheet: 'staff', index: 0, total: rows.length })
        setPackSheet('staff')
        if (roadbookIsOpen() && await packSheetReady('staff-sheet')) {
          window.print()
          await sleep(BETWEEN_PRINTS_MS)
        } else stopped = true
      }
      setPackSheet(null)
      for (let i = 0; i < rows.length && !stopped; i++) {
        setPrinting({ sheet: null, index: i, total: rows.length })
        if (!roadbookIsOpen()) { stopped = true; break }
        // Stage 1 is already on the map, behind the cover
        if (i > 0) showRow(rows[i])
        if (!(await sheetReady(rows[i].name))) { stopped = true; break }
        window.print()
        await sleep(BETWEEN_PRINTS_MS)
      }
    } finally {
      printingRef.current = false
      setPackSheet(null)
      setPrinting(null)
      if (stopped) addToast(t('teamPack.printStopped'), 'info')
      else closeRoadbook()
    }
  }, [showRow, setPackSheet, addToast, t])

  /**
   * The staff sheet on screen, over the map as it is (no stage is put on the map): its geo
   * links on a phone, its own Print button on a computer
   */
  const openStaffSheet = useCallback(() => {
    if (printingRef.current) return
    setPackSheet('staff')
    openRoadbook()
  }, [setPackSheet])

  /**
   * The recon pack's stages: each row's FIT and roadbook under one name (`Col du Glandon_D3_132km`),
   * its sheet headed "Stage 3 · Col du Glandon"
   */
  const reconStages = useCallback((rows: readonly TeamPackRow[]): ReconStage[] => rows.map((row, i) => ({
    n: i + 1,
    stem: packStageStem(row.name, i, rows.length, row.distance),
    header: t('recon.stageHeader', { n: i + 1, name: row.name }),
    fit: () => exportRow(row),
    show: () => {
      showRow(row)
      openRoadbook()
    },
  })), [exportRow, showRow, t])

  return { showRow, openRowRoadbook, openStaffSheet, downloadRow, downloadingId, downloadZip, zipping, printAll, printing, reconStages }
}
