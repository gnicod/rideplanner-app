// Recon pack results kept on this device (localStorage), one record per pack: which
// stages were saved and when. Reopen the route or the team pack tomorrow and the row still
// reads "Recon 14:02" or "2 of 3 saved · Day 3 not exported · Retry", and Retry redoes only
// that stage. Keyed on the pack's file names (recon-pack reconKey): another route, another
// split or a renamed stage is another pack. Pure helpers here; the store reads and writes

export const RECON_STORAGE_KEY = 'rideplanner:recon:v1'
/** Packs kept, newest first: older ones drop off */
export const RECON_RECORDS_MAX = 20

export type ReconSource = 'days' | 'team'

export interface ReconRecord {
  source: ReconSource
  /** recon-pack reconKey: the pack's file names */
  key: string
  /** Stages in the pack */
  stages: number
  /** 1-based stage numbers not exported (sorted); empty = the whole pack is saved */
  failed: number[]
  /** When the last stage of the last run finished (ms) */
  at: number
}

const isStageList = (v: unknown, stages: number): v is number[] =>
  Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 1 && n <= stages)

/** One record, or null when it doesn't read as one */
function readRecord(v: unknown): ReconRecord | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  if (r.source !== 'days' && r.source !== 'team') return null
  if (typeof r.key !== 'string' || r.key.length === 0) return null
  if (typeof r.stages !== 'number' || !Number.isInteger(r.stages) || r.stages < 1) return null
  if (!isStageList(r.failed, r.stages)) return null
  if (typeof r.at !== 'number' || !Number.isFinite(r.at)) return null
  return { source: r.source, key: r.key, stages: r.stages, failed: [...new Set(r.failed)].sort((a, b) => a - b), at: r.at }
}

/** The stored list (anything unreadable is dropped, never thrown) */
export function parseReconRecords(raw: string | null): ReconRecord[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return []
  const list = (data as { records?: unknown }).records
  if (!Array.isArray(list)) return []
  return list.map(readRecord).filter((r): r is ReconRecord => r !== null)
}

export function serializeReconRecords(records: readonly ReconRecord[]): string {
  return JSON.stringify({ v: 1, records })
}

/** The list with this pack's record replaced (or added), newest first, capped */
export function upsertReconRecord(records: readonly ReconRecord[], record: ReconRecord, max = RECON_RECORDS_MAX): ReconRecord[] {
  const rest = records.filter((r) => !(r.source === record.source && r.key === record.key))
  return [record, ...rest].sort((a, b) => b.at - a.at).slice(0, max)
}

export function findReconRecord(records: readonly ReconRecord[], source: ReconSource, key: string): ReconRecord | null {
  return records.find((r) => r.source === source && r.key === key) ?? null
}

/** Stages saved, out of the pack */
export function reconSaved(record: Pick<ReconRecord, 'stages' | 'failed'>): number {
  return record.stages - record.failed.length
}
