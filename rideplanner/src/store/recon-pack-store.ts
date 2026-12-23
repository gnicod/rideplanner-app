import { create } from 'zustand'
import {
  RECON_STORAGE_KEY,
  findReconRecord,
  parseReconRecords,
  reconSaved,
  serializeReconRecords,
  upsertReconRecord,
  type ReconRecord,
  type ReconSource,
} from '../lib/recon-persist'

// The recon pack's state, outside route-store and outside the dialogs: a run starts in
// Export and share (which closes) or in the Days section / team pack, and its "Preparing 2 of
// 3" / "Recon 14:02" / "Day 2 not exported" state shows on every row that can start it.
// The pass in progress lives in memory; what each pack's runs saved is kept on this device
// (lib/recon-persist), so a reload tomorrow still shows it and Retry redoes only the rest

export type { ReconSource } from '../lib/recon-persist'

/** The pass in progress */
export interface ReconPass {
  /** The file names this run makes (recon-pack reconKey): a row shows the run only for its own route */
  key: string
  /** 1-based position in this pass, and its length */
  n: number
  total: number
}

/** What a recon row shows: the pass in progress, else the pack's last result */
export interface ReconRun {
  key: string
  phase: 'running' | 'done' | 'partial'
  /** 1-based position in this pass, and its length (while running) */
  n: number
  total: number
  /** Stages in the pack, and how many are exported (FIT downloaded and roadbook printed) */
  stages: number
  saved: number
  /** 1-based stage numbers not exported */
  failed: number[]
  /** When the last run finished (ms), null while running */
  at: number | null
}

/** The roadbook sheet the run shows: its document title (the file name) and its heading */
export interface ReconPrint {
  title: string
  header: string
}

interface ReconPackStore {
  runs: Partial<Record<ReconSource, ReconPass>>
  /** Kept results, newest first (localStorage) */
  records: ReconRecord[]
  print: ReconPrint | null
  setRun: (source: ReconSource, run: ReconPass | null) => void
  /** Keep a pack's result on this device */
  saveRecord: (record: ReconRecord) => void
  setPrint: (print: ReconPrint | null) => void
}

function loadRecords(): ReconRecord[] {
  try {
    return parseReconRecords(localStorage.getItem(RECON_STORAGE_KEY))
  } catch {
    return []
  }
}

export const useReconPackStore = create<ReconPackStore>((set, get) => ({
  runs: {},
  records: loadRecords(),
  print: null,
  setRun: (source, run) => set((s) => {
    const runs = { ...s.runs }
    if (run) runs[source] = run
    else delete runs[source]
    return { runs }
  }),
  saveRecord: (record) => {
    const records = upsertReconRecord(get().records, record)
    set({ records })
    try {
      localStorage.setItem(RECON_STORAGE_KEY, serializeReconRecords(records))
    } catch {
      // Private mode or a full quota: the row still shows it until the tab closes
    }
  },
  setPrint: (print) => set({ print }),
}))

/** The row's view for this pack: its pass in progress, else its kept result, else null */
export function reconRunFor(
  state: Pick<ReconPackStore, 'runs' | 'records'>,
  source: ReconSource,
  key: string,
): ReconRun | null {
  const pass = state.runs[source]
  const record = findReconRecord(state.records, source, key)
  if (pass && pass.key === key) {
    return { key, phase: 'running', n: pass.n, total: pass.total, stages: record?.stages ?? pass.total, saved: record ? reconSaved(record) : 0, failed: record?.failed ?? [], at: null }
  }
  if (!record) return null
  return {
    key,
    phase: record.failed.length > 0 ? 'partial' : 'done',
    n: 0,
    total: 0,
    stages: record.stages,
    saved: reconSaved(record),
    failed: record.failed,
    at: record.at,
  }
}
