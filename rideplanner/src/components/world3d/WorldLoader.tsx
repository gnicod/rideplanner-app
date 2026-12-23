import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { LoadProgress } from '@terrae/engine/sources'
import { loaderFill, loaderStage } from './loader-shape'

// The opening's lower third, over the world assembling itself (the aerial view, the route ribbon
// and the swoop are drawn by the world: intro-scene.ts). Broadcast-style type: the route's name
// large, a thin rule, the figures, the light and weather, and one fine progress line with the
// current stage in a word. The progress is honest (loader-shape.ts): it never goes back and holds
// below 100 until the world is ready. Reduced motion: no entrance, a short fade out.

const STAGE_KEYS = ['stageLand', 'stageTerrain', 'stageRoads', 'stageTrees', 'stageLight'] as const

const REDUCE = '(prefers-reduced-motion: reduce)'
function subscribeMotion(cb: () => void) {
  const m = window.matchMedia?.(REDUCE)
  m?.addEventListener('change', cb)
  return () => m?.removeEventListener('change', cb)
}
const readStill = () => typeof window !== 'undefined' && !!window.matchMedia?.(REDUCE).matches

export interface LoaderFacts {
  title: string
  /** A line above the title (a race: its name and stage) */
  eyebrow?: string | null
  km: number
  gainM: number
  /** The biggest climb: its col name once known, length, average and top */
  climb?: { name: string | null; km: number; pct: number; topM: number } | null
  /** The season, time of day and weather picked ("Autumn · Dawn · Live") */
  light: string
}

/** One entrance: rise and fade in after `delay` ms (nothing in the still version) */
function useEnter<T extends HTMLElement>(still: boolean, delay: number, from: Keyframe = { opacity: 0, transform: 'translateY(14px)' }) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (still || !el || typeof el.animate !== 'function') return
    const a = el.animate([from, { opacity: 1, transform: 'none' }], { duration: 900, delay, easing: 'cubic-bezier(0.2, 0.7, 0.1, 1)', fill: 'backwards' })
    return () => a.cancel()
    // The keyframes are constants of each call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, delay])
  return ref
}

/**
 * The lower third while the world builds. `prep` is the share of the corridor data in, `progress`
 * the stream's report, `ready` the first ride frame is built: then it fades out over the swoop and
 * calls onGone
 */
export function WorldLoader({ facts, prep, progress, ready, error, onGone }: {
  facts: LoaderFacts
  prep: number
  progress: LoadProgress | null
  ready: boolean
  error: string | null
  onGone: () => void
}) {
  const { t } = useTranslation()
  const still = useSyncExternalStore(subscribeMotion, readStill, () => false)

  // Forward only: the highest fill and stage seen (React's derived-state pattern)
  const target = loaderFill(prep, progress, ready)
  const stageNow = loaderStage(prep, progress, ready)
  const [fill, setFill] = useState(0)
  const [stage, setStage] = useState(0)
  if (target > fill) setFill(target)
  if (stageNow > stage) setStage(stageNow)
  const pct = Math.round(fill * 100)
  const stageWord = t(`world3d.${STAGE_KEYS[stage]}`)

  // Out with the swoop: the type fades while the camera dives, then the view takes over
  const [fading, setFading] = useState(false)
  useEffect(() => {
    if (!ready) return
    const r = requestAnimationFrame(() => setFading(true))
    // Gone well before the camera settles behind the rider (the swoop is 2.8 s)
    const gone = window.setTimeout(onGone, still ? 400 : 800)
    return () => {
      cancelAnimationFrame(r)
      window.clearTimeout(gone)
    }
  }, [ready, still, onGone])

  const eyebrow = useEnter<HTMLParagraphElement>(still, 100)
  const title = useEnter<HTMLHeadingElement>(still, 200)
  const rule = useEnter<HTMLDivElement>(still, 500, { opacity: 0, transform: 'scaleX(0)' })
  const figures = useEnter<HTMLDivElement>(still, 700)
  const bar = useEnter<HTMLDivElement>(still, 950, { opacity: 0, transform: 'none' })
  const clim = facts.climb
  const fmt = (n: number) => Math.round(n).toLocaleString()
  return (
    <div
      className={`absolute inset-0 z-[5] flex flex-col justify-end pointer-events-none text-[#f6f7fa] ${still ? 'transition-opacity duration-300' : 'transition-opacity duration-[650ms]'} ${fading ? 'opacity-0' : 'opacity-100'}`}
      data-testid="world3d-loader"
      data-keep
      data-motion={still ? 'still' : 'live'}
      data-ready={ready ? 'true' : 'false'}
    >
      <div className="bg-linear-to-t from-[rgba(8,10,16,0.82)] via-[rgba(8,10,16,0.45)] to-transparent px-6 pt-28 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:px-10 sm:pb-10">
        <div className="mx-auto max-w-2xl sm:mx-0">
          {facts.eyebrow && <p ref={eyebrow} className="text-[13px] font-medium text-white/75">{facts.eyebrow}</p>}
          <h2 ref={title} className="mt-1 font-display text-[44px] font-semibold leading-[0.95] text-white [text-wrap:balance] sm:text-[60px]">{facts.title}</h2>
          <div ref={rule} className="mt-4 h-px w-20 origin-left bg-accent" aria-hidden="true" />
          <div ref={figures} className="mt-3.5">
            <p className="font-display text-[22px] font-medium leading-tight tabular-nums text-white">
              {t('world3d.loaderFacts', { km: facts.km.toFixed(1), gain: fmt(facts.gainM) })}
            </p>
            {clim && (
              <p className="mt-1 text-[14px] leading-snug text-white/85">
                {clim.name
                  ? t('world3d.loaderClimbNamed', { name: clim.name, km: clim.km.toFixed(1), pct: clim.pct.toFixed(1), alt: fmt(clim.topM) })
                  : t('world3d.loaderClimb', { km: clim.km.toFixed(1), pct: clim.pct.toFixed(1), alt: fmt(clim.topM) })}
              </p>
            )}
            <p className="mt-1 text-[13px] text-white/65">{facts.light}</p>
          </div>
          {error ? (
            <p role="alert" className="mt-6 text-[16px] font-semibold text-white">{error}</p>
          ) : (
            <div ref={bar} className="mt-7 flex items-center gap-3">
              <div className="h-px flex-1 overflow-hidden bg-white/20" role="progressbar" aria-label={t('world3d.loaderProgress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct} %, ${stageWord}`}>
                <div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${fill})`, transition: still ? 'none' : 'transform 700ms cubic-bezier(0.2, 0.7, 0.1, 1)' }} />
              </div>
              <p className="shrink-0 text-[12px] tabular-nums text-white/75" data-testid="world3d-loader-stage">
                <span className="text-white">{pct}%</span>
                <span className="mx-1.5 text-white/40" aria-hidden="true">·</span>
                {stageWord}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
