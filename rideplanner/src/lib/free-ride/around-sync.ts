import { currentOwner, scopedKey } from '../access'
import { useEffect, useState } from 'react'
import { request } from '../indoor/coach-request'
import type { TokenGetter } from '../indoor/ride-sync'
import { passportStorage } from './passport'
import { JOURNAL, readJournal, type Journal } from './around-world'

// The around-the-world journal follows the account: stop in one browser, resume in another.
// The device copy stays the source while riding; the account copy is the furthest one ridden.

const PATH = '/rides/around'
/** Account writes while riding, at most this often (the device copy saves every 20 m) */
const PUSH_MS = 15_000
const READ_TIMEOUT_MS = 5000

/** A journal from anywhere (account, storage), cleaned the way the device copy is */
export function cleanJournal(data: unknown): Journal {
  return readJournal({ getItem: () => JSON.stringify(data ?? null), setItem: () => {} })
}

/** The journal that has ridden further; a tie keeps the first (this device) */
export function furthest(local: Journal, remote: Journal | null): Journal {
  return remote && remote.metres > local.metres ? remote : local
}

export async function fetchJournal(getToken: TokenGetter): Promise<Journal | null | undefined> {
  const signal = typeof AbortSignal !== 'undefined' ? AbortSignal.timeout?.(READ_TIMEOUT_MS) : undefined
  const res = await request<{ journal: unknown }>(PATH, getToken, { cache: 'no-store', signal })
  // undefined: the account could not be read (offline, signed out); null: nothing saved yet
  if (!res.ok) return undefined
  return res.data.journal ? cleanJournal(res.data.journal) : null
}

export async function pushJournal(getToken: TokenGetter, journal: Journal, keepalive = false): Promise<boolean> {
  return (await request(PATH, getToken, { method: 'PUT', body: JSON.stringify(journal), keepalive })).ok
}

/** Merge this device and the account: both end up with the furthest journal */
export async function syncJournal(getToken: TokenGetter): Promise<Journal> {
  const owner = currentOwner()
  const storage = passportStorage()
  const local = readJournal(storage)
  const remote = await fetchJournal(getToken)
  if (remote === undefined || owner !== currentOwner()) return local
  const best = furthest(local, remote)
  if (best !== local) {
    try {
      storage?.setItem(scopedKey(JOURNAL), JSON.stringify(best))
    } catch {
      // Storage blocked: this ride still starts from the account's place
    }
  } else if (local.metres > 0 && (!remote || local.metres > remote.metres)) void pushJournal(getToken, local)
  return best
}

/** Account saves while riding: throttled, and flushed when the page hides or the leg ends */
export function journalUploader(getToken: TokenGetter) {
  let last = 0
  let pending: Journal | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const send = (keepalive = false) => {
    if (timer) clearTimeout(timer)
    timer = null
    if (!pending) return
    const j = pending
    pending = null
    last = Date.now()
    void pushJournal(getToken, j, keepalive)
  }
  return {
    save(journal: Journal, now = false) {
      pending = { ...journal, visited: [...journal.visited] }
      if (now || Date.now() - last >= PUSH_MS) send()
      else timer ??= setTimeout(() => send(), PUSH_MS - (Date.now() - last))
    },
    flush: (keepalive = true) => send(keepalive),
  }
}

/** This device's journal at once, then the account's if it went further. ready: safe to start a leg */
export function useAroundJournal(getToken: TokenGetter, signedIn: boolean, authLoading = false) {
  const [state, setState] = useState(() => ({ journal: readJournal(passportStorage()), synced: false }))
  useEffect(() => {
    if (authLoading || !signedIn) return
    let live = true
    const refresh = () => {
      void syncJournal(getToken).then((journal) => {
        if (live) setState({ journal, synced: true })
      })
    }
    refresh()
    window.addEventListener('online', refresh)
    return () => {
      window.removeEventListener('online', refresh)
      live = false
    }
  }, [getToken, signedIn, authLoading])
  return { journal: state.journal, ready: !authLoading && (!signedIn || state.synced) }
}
