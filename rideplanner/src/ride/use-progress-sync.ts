import { useEffect, useState } from 'react'
import { canSync } from '../lib/access'
import type { TokenGetter } from '../lib/indoor/ride-sync'
import { syncProgress } from '../lib/progress-sync'

export function useProgressSync(owner: string | undefined, getToken: TokenGetter) {
  const [ready, setReady] = useState<string>()
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    if (!owner || !canSync(owner)) return
    let live = true
    let running = false
    const dirty = new Set<'progress' | 'photos'>()
    const failed = new Set<'progress' | 'photos'>()
    let timer: number | undefined
    // Restore before the first screen reads its progress. Never block an offline start.
    const fallback = window.setTimeout(() => { if (live) setReady(owner) }, 4000)
    async function run() {
      if (!live || running || !owner || !canSync(owner)) return
      running = true
      const sections = [...dirty]
      dirty.clear()
      await Promise.all(sections.map(async section => {
        const ok = await syncProgress(owner, getToken, section).catch(() => false)
        if (ok) failed.delete(section)
        else failed.add(section)
      }))
      running = false
      if (!live) return
      setReady(owner)
      setWaiting(failed.size > 0)
      if (dirty.size) schedule()
      else if (failed.size) {
        timer = window.setTimeout(() => {
          for (const section of failed) dirty.add(section)
          void run()
        }, 30000)
      }
    }
    function schedule() {
      window.clearTimeout(timer)
      timer = window.setTimeout(run, 1200)
    }
    function changed(event: Event) {
      dirty.add((event as CustomEvent).detail === 'photos' ? 'photos' : 'progress')
      schedule()
    }
    function refresh() {
      dirty.add('progress')
      dirty.add('photos')
      void run()
    }
    function visibility() {
      if (document.hidden && dirty.size) void run()
      if (!document.hidden) refresh()
    }
    refresh()
    window.addEventListener('ride-progress', changed)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      live = false
      window.clearTimeout(timer)
      window.clearTimeout(fallback)
      window.removeEventListener('ride-progress', changed)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [owner, getToken])
  return { restoring: !!owner && ready !== owner, waiting }
}
