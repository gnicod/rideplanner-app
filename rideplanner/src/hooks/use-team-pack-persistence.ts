import { useEffect } from 'react'
import { useTeamPackStore } from '../store/team-pack-store'
import { deserializePack, serializePack } from '../lib/team-pack-persist'
import { clearPackRecord, loadPackRecord, savePackRecord } from '../services/team-pack-db'
import { readTeamName } from './use-team-name'

/** Renames arrive per keystroke: one write once the typing pauses (each write clones the pack) */
export const WRITE_DEBOUNCE_MS = 1000
/** Deletes whatever is stored: the record could not be read back */
const ANY = Number.MAX_SAFE_INTEGER

/**
 * Keeps the open Team pack on this device (IndexedDB) and finds it again after a reload.
 * A stored pack is only offered back (restore row in Import and Routes), never reopened
 * silently. Closing the pack (or discarding the offer) deletes it. When IndexedDB refuses
 * the pack (private mode, quota), leaving the page with 2+ rows asks first.
 * Another tab's newer pack is never overwritten silently: the write is held and the pack
 * view asks (store `conflict`). Mount once (Sidebar)
 */
export function useTeamPackPersistence() {
  useEffect(() => {
    const store = useTeamPackStore
    let cancelled = false
    let timer: number | null = null
    // One IndexedDB call at a time: each write reads the newest known time the previous
    // one left, so this tab never mistakes its own last write for another tab's
    let queue: Promise<unknown> = Promise.resolve()
    const enqueue = (job: () => Promise<unknown>) => { queue = queue.then(job, job) }

    // A pack from an earlier visit: offer it, unless a new one is open already
    enqueue(() => loadPackRecord().then((raw) => {
      if (cancelled || raw === null) return
      const pack = deserializePack(raw)
      if (!pack) {
        return clearPackRecord(ANY) // an older shape or a damaged record: nothing to offer
      }
      const s = store.getState()
      s.setBaseSavedAt(Math.max(s.baseSavedAt, pack.savedAt))
      if (s.rows === null) s.setPendingRestore({ pack })
    }))

    // A write waiting in the queue reads the rows when it runs: one is enough (a save of
    // 28 rows records 28 route ids, each asking for a write of the whole pack)
    let writeQueued = false
    const write = () => {
      timer = null
      if (writeQueued) return
      writeQueued = true
      enqueue(async () => {
        writeQueued = false
        const s = store.getState()
        const { rows, baseSavedAt } = s
        // Held while the rider hasn't answered "Replaces the open pack?"
        if (!rows || s.conflict !== null) return
        const savedAt = Math.max(Date.now(), baseSavedAt + 1)
        const res = await savePackRecord(serializePack(rows, readTeamName(null), savedAt), baseSavedAt)
        const now = store.getState()
        if (now.rows === null) return
        if (res.status === 'newer') now.setConflict(res.storedAt)
        else if (res.status === 'ok') now.setStored(savedAt)
        else now.setSaved('memory')
      })
    }

    const unsubscribe = store.subscribe((s, prev) => {
      if (s.rows === prev.rows && s.rev === prev.rev) return
      if (timer !== null) window.clearTimeout(timer)
      timer = null
      if (s.rows === null) {
        // Closed with ×, or its last row removed: forget it on this device too (unless
        // another tab stored a newer pack meanwhile: that one stays)
        if (prev.rows !== null) enqueue(() => clearPackRecord(store.getState().baseSavedAt))
        return
      }
      // A new pack, a "Replace" answer, or a route id / link from the server is stored at
      // once; edits once they pause
      const now = prev.rows === null || (prev.conflict !== null && s.conflict === null) || s.savedRev !== prev.savedRev
      timer = window.setTimeout(write, now ? 0 : WRITE_DEBOUNCE_MS)
    })

    // Leaving (or hiding the tab) mid-debounce: start the write now (IndexedDB usually finishes it)
    const flush = () => { if (timer !== null) { window.clearTimeout(timer); write() } }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    // Fallback only: the pack could not be stored, a reload would lose it
    const warn = (e: BeforeUnloadEvent) => {
      const { rows, saved } = store.getState()
      if (!rows || rows.length < 2 || saved !== 'memory') return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', warn)
    return () => {
      cancelled = true
      unsubscribe()
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('beforeunload', warn)
    }
  }, [])
}
