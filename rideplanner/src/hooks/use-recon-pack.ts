import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useRouteStore } from '../store/route-store'
import { reconRunFor, useReconPackStore, type ReconSource } from '../store/recon-pack-store'
import { findReconRecord } from '../lib/recon-persist'
import { closeRoadbook } from './use-roadbook'
import { triggerDownload } from './use-route-export'

/** Longest wait for one roadbook sheet (its map snapshot gives up at 12 s) */
const SHEET_TIMEOUT_MS = 20_000
/** Longest wait for a print dialog that doesn't block (Safari, phones) to say it closed */
const PRINT_DIALOG_MAX_MS = 120_000
/** Chrome's print() blocks until its dialog closes: a return after this long means it did */
const BLOCKING_PRINT_MS = 300
/** Breathing room between two stages */
const BETWEEN_STAGES_MS = 400

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

/** One stage of a recon pack: its file name, its roadbook heading, its FIT and how to show its sheet */
export interface ReconStage {
  /** 1-based */
  n: number
  /** File name without extension: `<stem>.fit`, and the print's document title (the PDF name) */
  stem: string
  /** "Stage 3 · Col du Glandon" */
  header: string
  fit: () => Promise<Uint8Array>
  /** Put the stage's roadbook on screen (opens the print view when closed) */
  show: () => void
}

function roadbookOpen(): boolean {
  return new URLSearchParams(window.location.search).get('print') === 'roadbook'
}

/**
 * Resolves 'ready' once the roadbook shows the sheet titled `stem` with its map image done
 * (or given up) and no forecast or QR code pending; 'closed' when the rider closed it
 */
async function sheetReady(stem: string): Promise<'ready' | 'closed'> {
  const until = Date.now() + SHEET_TIMEOUT_MS
  // Let React render the new sheet before the first look
  await sleep(50)
  let titled = false
  while (Date.now() < until) {
    if (!roadbookOpen()) return 'closed'
    const dialog = document.querySelector<HTMLElement>('[role="dialog"][data-print-title]')
    titled = dialog?.dataset.printTitle === stem
    const map = dialog?.querySelector<HTMLElement>('[data-snapshot]')
    if (titled && map && map.dataset.snapshot !== 'loading' && !dialog?.querySelector('[data-print-pending]')) return 'ready'
    await sleep(100)
  }
  // A slow forecast never holds the sheet past the cap: it prints without values
  return roadbookOpen() ? 'ready' : 'closed'
}

/**
 * Open the print dialog and wait until it is closed. Chrome blocks in print(); Safari and
 * phone browsers return at once and say so with `afterprint` (capped, never stuck)
 */
async function printAndWait(): Promise<void> {
  let closed = false
  const onAfter = () => { closed = true }
  window.addEventListener('afterprint', onAfter)
  try {
    const t0 = Date.now()
    window.print()
    if (Date.now() - t0 > BLOCKING_PRINT_MS) closed = true
    const until = Date.now() + PRINT_DIALOG_MAX_MS
    while (!closed && Date.now() < until && roadbookOpen()) await sleep(200)
  } finally {
    window.removeEventListener('afterprint', onAfter)
  }
}

let active = false

/**
 * Run a recon pack: for each stage, download its FIT and print its roadbook (the print's title
 * is the file name, so "Save as PDF" names it the same), one after the other. `only`: retry
 * these stage numbers. Closing the roadbook stops the run; the stages left count as not
 * exported. Module level, not a hook: the run outlives the dialog that started it. What is
 * saved is kept on this device after every stage (a reload mid-run keeps what was done)
 */
export async function runReconPack(
  source: ReconSource,
  key: string,
  stages: readonly ReconStage[],
  t: TFunction,
  only?: readonly number[],
): Promise<void> {
  if (active || stages.length === 0) return
  const list = only ? stages.filter((s) => only.includes(s.n)) : [...stages]
  if (list.length === 0) return
  active = true
  // Stages not exported yet: all of them on a full run; on a retry, the ones the kept
  // result still misses (the others stay saved)
  const kept = findReconRecord(useReconPackStore.getState().records, source, key)
  const missing = new Set<number>(only && kept && kept.stages === stages.length ? kept.failed : stages.map((s) => s.n))
  for (const s of list) missing.add(s.n)
  const failed: number[] = []
  let opened = false
  let stopped = false
  const keep = () => useReconPackStore.getState().saveRecord({
    source,
    key,
    stages: stages.length,
    failed: [...missing].sort((a, b) => a - b),
    at: Date.now(),
  })
  const setPass = (n: number) => useReconPackStore.getState().setRun(source, { key, n, total: list.length })
  setPass(0)
  try {
    for (let i = 0; i < list.length; i++) {
      const stage = list[i]
      setPass(i + 1)
      // The rider closed the roadbook between two stages: stop here
      if (opened && !roadbookOpen()) {
        stopped = true
        failed.push(...list.slice(i).map((s) => s.n))
        break
      }
      let bytes: Uint8Array
      try {
        bytes = await stage.fit()
      } catch {
        failed.push(stage.n)
        continue
      }
      triggerDownload(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), `${stage.stem}.fit`)
      useReconPackStore.getState().setPrint({ title: stage.stem, header: stage.header })
      stage.show()
      opened = true
      if ((await sheetReady(stage.stem)) === 'closed') {
        stopped = true
        failed.push(...list.slice(i).map((s) => s.n))
        break
      }
      await printAndWait()
      missing.delete(stage.n)
      keep()
      if (i < list.length - 1) await sleep(BETWEEN_STAGES_MS)
    }
  } finally {
    active = false
    useReconPackStore.getState().setPrint(null)
    if (opened && !stopped) closeRoadbook()
    keep()
    useReconPackStore.getState().setRun(source, null)
    const addToast = useRouteStore.getState().addToast
    if (failed.length > 0) addToast(t(source === 'days' ? 'recon.notExportedDays' : 'recon.notExported', { count: failed.length, stages: failed.join(', ') }), 'error')
    else addToast(t('recon.saved', { count: stages.length - missing.size }), 'success')
  }
}

/**
 * The recon state for this source, when it is for these files (else null): the pass in
 * progress or the result kept on this device. Plus start and retry: retry runs only the
 * stages the kept result lists as not exported, after a reload too
 */
export function useReconPack(source: ReconSource, key: string) {
  const { t } = useTranslation()
  const pass = useReconPackStore((s) => s.runs[source])
  const record = useReconPackStore((s) => findReconRecord(s.records, source, key))
  const run = useMemo(
    () => reconRunFor({ runs: pass ? { [source]: pass } : {}, records: record ? [record] : [] }, source, key),
    [pass, record, source, key],
  )
  const start = useCallback((stages: readonly ReconStage[]) => runReconPack(source, key, stages, t), [source, key, t])
  const retry = useCallback((stages: readonly ReconStage[]) => {
    const failed = findReconRecord(useReconPackStore.getState().records, source, key)?.failed ?? []
    return runReconPack(source, key, stages, t, failed)
  }, [source, key, t])
  return { run, start, retry }
}
