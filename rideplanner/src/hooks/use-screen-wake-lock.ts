import { useEffect } from 'react'

type Sentinel = {
  release(): Promise<void>
  addEventListener?(type: 'release', listener: () => void, options: { once: boolean }): void
}
type WakeLockHost = { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } }
type VisibilityHost = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>

/**
 * Ask the browser to keep the screen on; asked again whenever the tab comes back to the front
 * (the browser drops the lock when it hides). Failures (no API, Low Power Mode, denied) are silent.
 * Returns the release function.
 */
export function holdScreenAwake(nav: WakeLockHost, doc: VisibilityHost, onVisible?: () => void): () => void {
  let lock: Sentinel | null = null
  let pending = false
  let stopped = false
  let retry: ReturnType<typeof setTimeout> | undefined

  const release = () => {
    clearTimeout(retry)
    const previous = lock
    lock = null
    void previous?.release().catch(() => {})
  }
  const request = async () => {
    if (stopped || pending || lock || doc.visibilityState !== 'visible' || !nav.wakeLock) return
    clearTimeout(retry)
    pending = true
    try {
      const acquired = await nav.wakeLock.request('screen')
      if (stopped || doc.visibilityState !== 'visible') {
        await acquired.release()
        return
      }
      lock = acquired
      acquired.addEventListener?.('release', () => {
        if (lock !== acquired) return
        lock = null
        // The OS can revoke a lock even while visible. Back off and try once,
        // then let a user gesture or visibility change retry a denied request.
        retry = setTimeout(request, 5000)
      }, { once: true })
    } catch { /* Unsupported by current device policy or power mode. */ }
    finally { pending = false }
  }
  const onVis = () => {
    if (doc.visibilityState !== 'visible') {
      release()
      return
    }
    void request()
    onVisible?.()
  }
  void request()
  doc.addEventListener('visibilitychange', onVis)
  doc.addEventListener('pointerdown', request)
  return () => {
    stopped = true
    doc.removeEventListener('visibilitychange', onVis)
    doc.removeEventListener('pointerdown', request)
    release()
  }
}

/** Keep the screen from dimming or locking while `active` (a ride or the 3D world is on screen) */
export function useScreenWakeLock(active: boolean, onVisible?: () => void): void {
  useEffect(() => {
    if (!active) return
    return holdScreenAwake(navigator as unknown as WakeLockHost, document, onVisible)
    // onVisible is read once per activation on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])
}
