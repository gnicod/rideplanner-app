import { useEffect, useMemo } from 'react'
import type { TFunction } from 'i18next'
import { selectSurface, useRouteStore } from '../store/route-store'
import { fetchSurfaceForRoute } from '../services/surface-service'
import { hasUsefulSurface, roughShares, surfaceCoverage, unpavedKm, untaggedPct } from '../lib/surface'
import { formatStretch, unpavedVerdict, type UnpavedStretch, type UnpavedVerdict } from '../lib/unpaved-stretch'
import type { SurfaceSegment } from '../types'

/** Wait for the profile to settle (route edits, undo) before sampling the tiles */
const FALLBACK_DELAY_MS = 800

/**
 * Reads the surface from our vector tiles when the profile on screen has no BRouter way
 * tags (a file, a saved or shared route, OSRM, Valhalla, an undone edit). Mounted once, in
 * App. The latest profile wins: a newer one aborts the request in flight. A failure leaves
 * an empty result for that profile, so the band stays hidden without retrying in a loop;
 * no toast, because the rider didn't ask for anything
 */
export function useSurfaceFallback() {
  const elevationData = useRouteStore((s) => s.elevationData)
  const routeData = useRouteStore((s) => s.routeData)
  const tileSurface = useRouteStore((s) => s.tileSurface)
  const setTileSurface = useRouteStore((s) => s.setTileSurface)

  const hasRouted = !!routeData?.surface?.length && routeData.elevationData === elevationData
  const needed = elevationData.length >= 2 && !hasRouted && tileSurface?.for !== elevationData

  useEffect(() => {
    if (!needed) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      fetchSurfaceForRoute(elevationData, controller.signal)
        .then((segments) => {
          if (!controller.signal.aborted) setTileSurface({ for: elevationData, segments })
        })
        .catch((err) => {
          if (controller.signal.aborted) return
          console.warn('Surface lookup failed', err)
          setTileSurface({ for: elevationData, segments: [] })
        })
    }, FALLBACK_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [needed, elevationData, setTileSurface])
}

export interface SurfaceView {
  segments: SurfaceSegment[]
  /** Km of gravel, dirt and cobbles, and their share of the route */
  unpaved: { km: number; pct: number }
  /** Longest unpaved stretch and tyre hint, or 'unknown' under 70% known surface */
  verdict: UnpavedVerdict
}

/** The surface of the route on screen, or null when unknown (or too little of it is known) */
export function useSurface(): SurfaceView | null {
  const segments = useRouteStore(selectSurface)
  return useMemo(
    () => (hasUsefulSurface(segments) ? { segments, unpaved: unpavedKm(segments), verdict: unpavedVerdict(segments) } : null),
    [segments],
  )
}

/**
 * "12% surface not tagged" beside the shares, or null when every metre has a surface: the
 * clamp in untaggedPct keeps a sliver of untagged road at 1%, so 0 means none at all, and
 * "0% surface not tagged" reads like a figure about something missing
 */
export function untaggedText(t: TFunction, segments: SurfaceSegment[]): string | null {
  const pct = untaggedPct(segments)
  return pct > 0 ? t('surface.untagged', { pct }) : null
}

/**
 * "Hardpack gravel 12 km (18%) · Cobbles 1.2 km · 9% surface not tagged", or "Paved" when
 * all of it is paved and tagged
 */
export function surfaceSummaryText(t: TFunction, segments: SurfaceSegment[]): string {
  const shares = roughShares(segments)
  const parts = shares.length === 0
    ? [t('surface.allPaved')]
    : shares.map((s) => t(s.pct >= 1 ? 'surface.share' : 'surface.shareSmall', { label: t(`surface.types.${s.type}`), km: s.km, pct: s.pct }))
  const untagged = untaggedText(t, segments)
  return (untagged ? [...parts, untagged] : parts).join(' · ')
}

/**
 * Where the surface figure stands: `ready`, `loading` (our tiles are being read for this
 * profile), `untagged` (read, but under 20% of it is tagged: "Surface: mostly not tagged")
 * or `unknown` (no data, or the lookup failed)
 */
export function useSurfaceState(): 'ready' | 'loading' | 'untagged' | 'unknown' {
  const segments = useRouteStore(selectSurface)
  const loading = useRouteStore((s) => {
    const hasRouted = !!s.routeData?.surface?.length && s.routeData.elevationData === s.elevationData
    return s.elevationData.length >= 2 && !hasRouted && s.tileSurface?.for !== s.elevationData
  })
  const coverage = surfaceCoverage(segments)
  if (coverage === 'tagged') return 'ready'
  if (loading) return 'loading'
  return coverage === 'mostly-untagged' ? 'untagged' : 'unknown'
}

/** "gravel", "dirt", "cobbles": what the stretch mostly is ("unpaved" if we don't know) */
export function stretchKind(t: TFunction, stretch: UnpavedStretch): string {
  return stretch.mainType ? t(`surface.kind.${stretch.mainType}`) : t('surface.unpaved').toLowerCase()
}

/**
 * "Longest 9.4 km · km 62–71", "Longest unpaved 9.4 km · after 62 km · gravel" (key
 * `surface.longestShort`, `surface.longest`, ...: `km`, `from`, `to` and `type`)
 */
export function stretchText(t: TFunction, key: string, stretch: UnpavedStretch): string {
  return t(key, { ...formatStretch(stretch), type: stretchKind(t, stretch) })
}

/**
 * "Gravel 9.2 km · after 20 km": the short label of the map pill and of the phone caption
 * (the kind word says it is off tarmac, the km where it starts)
 */
export function stretchLabel(t: TFunction, stretch: UnpavedStretch, short = false): string {
  const kind = stretchKind(t, stretch)
  return t(short ? 'surface.mapLabelShort' : 'surface.mapLabel', { ...formatStretch(stretch), type: kind.charAt(0).toUpperCase() + kind.slice(1) })
}

/** "Tyre hint: 28–32 mm", "Tyre hint: 35 mm+, rough" */
export function tyreHintText(t: TFunction, verdict: Extract<UnpavedVerdict, { state: 'known' }>): string {
  const tyre = t(`surface.tyre.${verdict.tyre.tier}`)
  return t(verdict.tyre.rough ? 'surface.tyreHintRough' : 'surface.tyreHint', { tyre })
}
