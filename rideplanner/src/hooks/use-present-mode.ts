import { useEffect } from 'react'
import i18n from '../i18n'
import { useRouteStore } from '../store/route-store'
import { SURFACE } from '../config/palette'
import { fitMapBounds } from './use-elevation-chart'
import { isTeamMode } from '../store/app-mode-store'

const DESKTOP = '(min-width: 640px)'

/** Present mode needs a route and a screen wide enough for the docked ride card */
export function enterPresent(): boolean {
  const { routeCoords, addToast, setPresenting } = useRouteStore.getState()
  if (!window.matchMedia(DESKTOP).matches) return false
  if (routeCoords.length < 2) {
    addToast(i18n.t('present.needRoute'), 'info')
    return false
  }
  setPresenting(true)
  return true
}

export function exitPresent() {
  useRouteStore.getState().setPresenting(false)
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

/**
 * P toggles Present mode, Esc leaves it. While presenting the app is dark whatever the
 * rider's theme (restored on exit, never saved), and the whole route is framed once the
 * sidebar is gone. Mounted once, in App
 */
export function usePresentMode() {
  const isPresenting = useRouteStore((s) => s.isPresenting)
  const hasRoute = useRouteStore((s) => s.routeCoords.length > 1)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      const presenting = useRouteStore.getState().isPresenting
      if (presenting && e.key === 'Escape') {
        e.preventDefault()
        exitPresent()
        return
      }
      // A team tool: solo riders don't get it by accident
      if ((e.key !== 'p' && e.key !== 'P') || !isTeamMode()) return
      // Not over the roadbook or another modal
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      e.preventDefault()
      if (presenting) exitPresent()
      else enterPresent()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The route went away (cleared, new plan): nothing left to present
  useEffect(() => {
    if (isPresenting && !hasRoute) exitPresent()
  }, [isPresenting, hasRoute])

  useEffect(() => {
    if (!isPresenting) return
    const root = document.documentElement
    const wasDark = root.classList.contains('dark')
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')]
    const previous = metas.map((m) => m.getAttribute('content'))
    root.classList.add('dark')
    metas.forEach((m) => m.setAttribute('content', SURFACE.dark.bgMain))
    // After the layout change (no sidebar, taller card): frame the whole route, clear of
    // the Presenting bar at the top (about 72 px)
    const timer = window.setTimeout(() => {
      const coords = useRouteStore.getState().routeCoords
      if (coords.length > 1) fitMapBounds(coords, 88)
    }, 120)
    return () => {
      window.clearTimeout(timer)
      if (!wasDark) root.classList.remove('dark')
      metas.forEach((m, i) => m.setAttribute('content', previous[i] ?? ''))
      const coords = useRouteStore.getState().routeCoords
      if (coords.length > 1) window.setTimeout(() => fitMapBounds(coords, 80), 120)
    }
  }, [isPresenting])
}
