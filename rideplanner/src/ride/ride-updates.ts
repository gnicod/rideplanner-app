import { rideSessionBusy } from '../lib/indoor/shared-session'
import { RIDE_APP_PATH } from '../lib/ride-app'
import { parseHash } from './use-hash-route'

const CHECK_MS = 60_000
const LAST_RELOAD = 'rideplanner:version-reload'

// Installed PWAs can resume a page without navigating or checking the worker.
export function watchRideUpdates(oauthReturn: boolean) {
  const build = document.documentElement.dataset.rideBuild
  const worker = navigator.serviceWorker?.register(RIDE_APP_PATH + 'sw.js', {
    scope: RIDE_APP_PATH, updateViaCache: 'none',
  }).catch(() => undefined)
  if (!build) return

  let edited = false
  let checking = false
  let reloading = false
  function safeToReload() {
    if (reloading || document.hidden || oauthReturn || edited || rideSessionBusy()) return false
    const route = parseHash(location.hash)
    if (route.name !== 'home' && route.name !== 'whatsNew') return false
    return !document.querySelector('dialog[open], [role="dialog"], [contenteditable]:focus, form:focus-within, section[aria-busy="true"]')
  }

  async function check() {
    if (checking || !safeToReload()) return
    checking = true
    try {
      // A subresource request bypasses the worker's offline navigation fallback.
      const res = await fetch(RIDE_APP_PATH + 'index.html', {
        cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout?.(10_000),
      })
      if (!res.ok) return
      const next = (await res.text()).match(/data-ride-build="([a-f0-9]{20})"/)?.[1]
      if (!next || next === build) return
      // Guard against two different versions being served during a rolling deployment.
      const [from, to, last] = (sessionStorage.getItem(LAST_RELOAD) ?? '').split(':')
      if ((next === from || next === to) && Date.now() - Number(last) < CHECK_MS) return
      const registration = await worker
      if (registration) await registration.update().catch(() => {})
      if (!safeToReload()) return
      sessionStorage.setItem(LAST_RELOAD, [build, next, Date.now()].join(':'))
      reloading = true
      location.reload()
    } catch {
      // Stay usable offline. Check again on reconnect or the next foreground event.
    } finally {
      checking = false
    }
  }

  window.addEventListener('input', () => { edited = true })
  window.addEventListener('hashchange', () => {
    oauthReturn = false
    edited = false
    void check()
  })
  document.addEventListener('visibilitychange', check)
  window.addEventListener('pageshow', check)
  window.addEventListener('online', check)
  window.addEventListener('vite:preloadError', check)
  window.setInterval(check, CHECK_MS)
}
