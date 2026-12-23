import { useEffect, useRef } from 'react'
import { useAuth } from './use-auth'
import { useRouteStore } from '../store/route-store'
import { useCheckStore } from '../store/check-store'
import i18n from '../i18n'
import { peekLoginResume, takeLoginResume, type LoginResume } from '../lib/login-resume'

/** A resume older than this after the page loaded (the restored route never came) is dropped */
const RESUME_WINDOW_MS = 60_000

/**
 * Back from a login asked for by Save: once the rider is in and the restored plan has its
 * line again, run `onResume` once (Save reopens). A cancelled login, or nothing to save,
 * drops it. Mounted once (ExportShareHost)
 */
export function useLoginResume(onResume: (resume: LoginResume) => void) {
  const { isAuthenticated, isLoading } = useAuth()
  const routeReady = useRouteStore((s) => s.routeCoords.length >= 2 && !s.isRouting)
  const hasRoute = useRouteStore((s) => s.plannerWaypoints.length > 0 || s.routeCoords.length >= 2)
  // A checked file coming back after the login (it is measured again before its line shows)
  const checkComing = useCheckStore((s) => s.resuming)
  const hasPlan = hasRoute || checkComing
  const mountedAt = useRef(0)
  const cb = useRef(onResume)
  useEffect(() => { cb.current = onResume })
  useEffect(() => { mountedAt.current = Date.now() }, [])

  useEffect(() => {
    if (isLoading || !peekLoginResume()) return
    // Cancelled login, or the plan didn't survive: nothing to reopen
    if (!isAuthenticated || !hasPlan || Date.now() - mountedAt.current > RESUME_WINDOW_MS) {
      takeLoginResume()
      return
    }
    // The restored plan is routing again: wait for its line
    if (!routeReady) return
    const resume = takeLoginResume()
    if (!resume) return
    // Save reopening means Continue: a restore prompt still up (shown before the flag was
    // read) goes, so its Start new can't throw the plan away under the dialog
    const { toasts, removeToast } = useRouteStore.getState()
    const prompt = i18n.t('plan.draftRestored')
    toasts.filter((x) => x.message === prompt).forEach((x) => removeToast(x.id))
    cb.current(resume)
  }, [isLoading, isAuthenticated, hasPlan, routeReady])
}
