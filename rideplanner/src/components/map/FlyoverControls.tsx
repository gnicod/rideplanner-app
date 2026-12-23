import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Map as MapIcon, MoreHorizontal, Pause, Play, RotateCcw, SkipBack, SkipForward, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { climbTitle, useRouteClimbs } from '../../hooks/use-climb-names'
import { hasGainData } from '../../lib/target-check'
import {
  climbAt,
  climbStops,
  CLIMB_LEAD_IN_M,
  elevationAt,
  finalFlight,
  FLYOVER_INSET_VARS,
  FLYOVER_RATES,
  FLYOVER_STEP_M,
  hudClimbs,
  isPartFlight,
  kmText,
  nextRate,
  nextStop,
  prefersReducedMotion,
  prevStop,
  rateLabel,
} from '../../lib/flyover-controls'
import type { ElevationPoint } from '../../types'
import { FlyoverShareButton } from './FlyoverShareButton'

const NO_PROFILE: ElevationPoint[] = []
const BTN_BASE = 'w-11 h-11 shrink-0 rounded-control flex items-center justify-center active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-accent'
const PLAY_BTN = `${BTN_BASE} bg-accent text-accent-foreground`
const BTN = `${BTN_BASE} text-text-main hover:bg-bg-sunken`
const MENU_ITEM = 'w-full min-h-11 px-3 rounded-control flex items-center text-left text-[14px] font-semibold text-text-main hover:bg-bg-sunken'

/** Publishes the px an element takes from the map's top or bottom edge for the camera padding */
/** The bar and the HUD redraw at most this often while playing (the store moves every frame) */
const SHOWN_DISTANCE_MS = 66

/**
 * The store's flyoverDistanceM, for the bar and the HUD: about 15 times a second while the
 * flight plays (the camera loop moves it every frame, and redrawing the controls on each of
 * those starved the loop), at once on a pause, a seek or a step
 */
function useShownFlyoverDistance(): number {
  const [shown, setShown] = useState(() => useRouteStore.getState().flyoverDistanceM)
  useEffect(() => {
    let last = -Infinity
    let timer: ReturnType<typeof setTimeout> | null = null
    const show = (d: number) => {
      last = performance.now()
      if (timer) { clearTimeout(timer); timer = null }
      setShown(d)
    }
    const unsub = useRouteStore.subscribe((s, prev) => {
      if (s.flyoverDistanceM === prev.flyoverDistanceM && s.flyoverPlaying === prev.flyoverPlaying) return
      const since = performance.now() - last
      if (!s.flyoverPlaying || !prev.flyoverPlaying || since >= SHOWN_DISTANCE_MS) show(s.flyoverDistanceM)
      else if (!timer) timer = setTimeout(() => show(useRouteStore.getState().flyoverDistanceM), SHOWN_DISTANCE_MS - since)
    })
    return () => {
      unsub()
      if (timer) clearTimeout(timer)
    }
  }, [])
  return shown
}

function useMapInset(ref: React.RefObject<HTMLElement | null>, edge: 'top' | 'bottom') {
  useLayoutEffect(() => {
    const el = ref.current
    const root = document.documentElement.style
    const name = FLYOVER_INSET_VARS[edge]
    if (!el) return
    const update = () => {
      const map = el.closest('[data-testid="map"]')?.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      if (!map) return
      const px = edge === 'top' ? box.bottom - map.top : map.bottom - box.top
      root.setProperty(name, `${Math.max(0, Math.round(px))}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    window.addEventListener('resize', update)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', update)
      root.removeProperty(name)
    }
  }, [ref, edge])
}

/**
 * The flight's controls, HUD and end card. Everything reads and writes one number, the
 * store's flyoverDistanceM (metres along the route); the camera loop in MapView follows it.
 * Reduced motion: the flight opens paused and moves in cuts from climb to climb
 */
export function FlyoverControls() {
  const isFlyoverActive = useRouteStore((s) => s.isFlyoverActive)
  const hasRoute = useRouteStore((s) => s.routeCoords.length > 0)
  if (!isFlyoverActive || !hasRoute) return null
  return <FlyoverOverlay />
}

function FlyoverOverlay() {
  const { t } = useTranslation()
  const elevationData = useRouteStore((s) => s.elevationData)
  const distanceM = useShownFlyoverDistance()
  // The flown part: the whole route, the final 10 km, a stretch, or a climb from its run-in to its top
  const startM = useRouteStore((s) => s.flyoverStartM)
  const endM = useRouteStore((s) => s.flyoverEndM)
  const playing = useRouteStore((s) => s.flyoverPlaying)
  const rate = useRouteStore((s) => s.flyoverRate)
  // Opened by a share link: read only (no Share), X opens the planner (cursor at the km)
  const fromLink = useRouteStore((s) => s.flyoverLink !== null)
  const { stopFlyover, setFlyoverPlaying, seekFlyover, setFlyoverRate, startFlyover } = useRouteStore.getState()
  const totalM = elevationData.length > 0 ? elevationData[elevationData.length - 1].distance : endM
  const part = isPartFlight(startM, endM, totalM)
  const final = finalFlight(totalM)

  const gainData = useMemo(() => hasGainData(elevationData), [elevationData])
  // The same climbs (and col names) as the climb card: a file without heights has none
  const { climbs, names, via } = useRouteClimbs(gainData ? elevationData : NO_PROFILE)
  const listed = useMemo(() => hudClimbs(climbs), [climbs])
  // Read once: the flight keeps the mode it opened in
  const [reduced] = useState(prefersReducedMotion)
  // ⏮/⏭: 500 m before each climb's foot; reduced motion cuts to the foot (a still frame names it)
  const stops = useMemo(
    () => climbStops(gainData ? climbs : [], endM, startM, reduced ? 0 : CLIMB_LEAD_IN_M),
    [climbs, gainData, endM, startM, reduced],
  )
  // Phones: the playback rate and the other parts to fly wait behind ⋯
  const [moreOpen, setMoreOpen] = useState(false)

  const ended = !playing && distanceM >= endM
  const climb = gainData ? climbAt(climbs, distanceM) : null
  const elevation = gainData ? elevationAt(elevationData, distanceM) : null

  const step = (deltaM: number) => {
    const s = useRouteStore.getState()
    s.setFlyoverPlaying(false)
    s.seekFlyover(s.flyoverDistanceM + deltaM)
  }
  // A cut keeps the play state: a playing flight plays on from the run-in
  const cut = (dir: 1 | -1) => {
    const s = useRouteStore.getState()
    s.seekFlyover(dir > 0 ? nextStop(stops, s.flyoverDistanceM, endM) : prevStop(stops, s.flyoverDistanceM, startM))
  }
  const replay = () => {
    seekFlyover(startM)
    if (!reduced) setFlyoverPlaying(true)
  }
  const fly = (opts?: { fromM: number; toM: number }) => {
    setMoreOpen(false)
    startFlyover(opts ? { ...opts, paused: true } : undefined)
  }

  // Space plays or pauses (reduced motion: the next climb), Esc stops, arrows step 100 m.
  // A focused button or the scrub bar keeps its own keys
  const keysRef = useRef({ step, cut, reduced })
  useLayoutEffect(() => { keysRef.current = { step, cut, reduced } })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
      if (tag === 'INPUT' && (el as HTMLInputElement).type !== 'range') return
      const s = useRouteStore.getState()
      if (e.key === 'Escape') {
        e.preventDefault()
        s.stopFlyover()
        return
      }
      if (e.key === ' ' || e.code === 'Space') {
        if (tag === 'BUTTON') return
        e.preventDefault()
        if (keysRef.current.reduced) keysRef.current.cut(1)
        else s.setFlyoverPlaying(!s.flyoverPlaying)
        return
      }
      if (tag === 'INPUT') return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        keysRef.current.step(e.key === 'ArrowRight' ? FLYOVER_STEP_M : -FLYOVER_STEP_M)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const hudRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  useMapInset(hudRef, 'top')
  useMapInset(barRef, 'bottom')

  const climbIdx = climb ? climbs.indexOf(climb) : -1
  const climbName = climb ? climbTitle(t, names.get(climb.peakIdx), climbIdx + 1, false, via.get(climb.peakIdx)) : null
  const span = endM - startM
  const pct = (d: number) => (span > 0 ? ((Math.min(Math.max(d, startM), endM) - startM) / span) * 100 : 0)
  // The scrub covers the flown part only. It counts whole metres from the part's start (a
  // climb's run-in starts at any fraction), in 100 m steps up to the first one past the end:
  // the last lands on the end
  const scrubMax = Math.max(FLYOVER_STEP_M, Math.ceil(span / FLYOVER_STEP_M) * FLYOVER_STEP_M)
  const kmNow = t('flyover.km', { km: kmText(distanceM), total: kmText(totalM) })
  const spanText = part ? t('flyover.span', { from: kmText(startM), to: kmText(endM), total: kmText(totalM) }) : null

  const playButton = (
    <button
      type="button"
      className={PLAY_BTN}
      onClick={() => setFlyoverPlaying(!playing)}
      aria-label={t(playing ? 'flyover.pause' : 'flyover.play')}
      title={t(playing ? 'flyover.pause' : 'flyover.play')}
    >
      {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
    </button>
  )

  return (
    <>
      {/* HUD: where the flight is. No gradient, no speed */}
      <div className="absolute top-3 left-16 right-16 sm:top-6 z-[25] flex justify-center pointer-events-none">
        <div
          ref={hudRef}
          role="status"
          data-testid="flyover-hud"
          className="max-w-full rounded-card border border-border bg-bg-card/92 backdrop-blur-[12px] shadow-lg px-3 py-1.5 text-center"
        >
          <p className="font-mono-data text-[13px] font-semibold text-text-main tabular-nums whitespace-nowrap">
            <span data-testid="flyover-km">{kmNow}</span>
            {elevation !== null && <span data-testid="flyover-ele" className="text-text-muted"> · {t('flyover.ele', { ele: Math.round(elevation) })}</span>}
          </p>
          {/* The end card is up: the flight is over, no climb is "current" */}
          {!ended && climb && climbName && (
            <p data-testid="flyover-climb" className="text-[12.5px] text-text-main truncate">
              <span className="font-semibold">{climbName}</span>
              <span className="text-text-muted tabular-nums"> · {t('flyover.climbAvg', { avg: climb.avgGrad.toFixed(1) })}</span>
            </p>
          )}
        </div>
      </div>

      {/* The bar: above the phone sheet (peek), at the map's bottom on desktop */}
      <div
        className="absolute inset-x-2 sm:inset-x-6 z-[25] flex flex-col items-center pointer-events-none"
        style={{ bottom: 'calc(var(--map-sheet-inset, 0px) + env(safe-area-inset-bottom, 0px) + 0.5rem)' }}
      >
        {/* End card: just above the bar, below the rider dot */}
        {ended && (
          <div role="dialog" aria-label={t('flyover.endTitle')} data-testid="flyover-end" className={`pointer-events-auto w-full ${part ? 'max-w-sm' : 'max-w-xs'} mb-2 rounded-card border border-border bg-bg-card shadow-2xl p-4 text-center`}>
            <p className="text-[15px] font-semibold text-text-main">{t('flyover.endTitle')}</p>
            <p className="mt-0.5 text-[13px] text-text-muted tabular-nums">{spanText ?? kmNow}</p>
            {/* A part: [Replay][Whole route], then a full-width Done; the whole route: [Replay][Done] */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={replay} className="whitespace-nowrap min-h-11 px-2 rounded-control border border-border flex items-center justify-center gap-1.5 text-[14px] font-semibold text-text-main hover:bg-bg-sunken">
                <RotateCcw size={16} aria-hidden="true" /> {t('flyover.replay')}
              </button>
              {/* A part of the route: the whole of it is one tap away */}
              {part && (
                <button type="button" onClick={() => fly()} className="whitespace-nowrap min-h-11 px-2 rounded-control border border-border text-[14px] font-semibold text-text-main hover:bg-bg-sunken">
                  {t('flyover.wholeRoute')}
                </button>
              )}
              <button type="button" onClick={stopFlyover} className={`${part ? 'col-span-2 ' : ''}whitespace-nowrap min-h-11 px-2 rounded-control bg-accent text-accent-foreground text-[14px] font-semibold`}>
                {t('flyover.done')}
              </button>
            </div>
          </div>
        )}

        {/* Phones: ⋯ holds the playback rate and the other parts to fly */}
        {moreOpen && (
          <div role="menu" aria-label={t('flyover.more')} data-testid="flyover-more" className="sm:hidden pointer-events-auto self-end mb-2 w-60 rounded-card border border-border bg-bg-card shadow-2xl p-2">
            {!reduced && (
              <div role="group" aria-label={t('flyover.rateGroup')} className="grid grid-cols-4 gap-1 mb-1">
                {FLYOVER_RATES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="menuitemradio"
                    aria-checked={r === rate}
                    onClick={() => { setFlyoverRate(r); setMoreOpen(false) }}
                    className={`min-h-11 rounded-control border text-[13px] font-semibold tabular-nums ${r === rate ? 'bg-accent-soft text-accent border-accent' : 'border-border text-text-main'}`}
                  >
                    {t('flyover.rateChip', { rate: rateLabel(r) })}
                  </button>
                ))}
              </div>
            )}
            {final && (
              <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => fly(final)}>{t('flyover.final10')}</button>
            )}
            {part && (
              <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => fly()}>{t('flyover.wholeRoute')}</button>
            )}
            {/* Share last, after a divider (a link's view is read only) */}
            {!fromLink && (
              <>
                {(!reduced || final || part) && <div role="separator" className="my-1 h-px bg-border" />}
                <FlyoverShareButton variant="menu" onDone={() => setMoreOpen(false)} />
              </>
            )}
          </div>
        )}

        <div
          ref={barRef}
          role="toolbar"
          aria-label={t('flyover.label')}
          data-testid="flyover-bar"
          data-playing={playing ? 'true' : 'false'}
          data-distance-m={Math.round(distanceM)}
          data-start-m={Math.round(startM)}
          data-end-m={Math.round(endM)}
          className="pointer-events-auto w-full max-w-3xl rounded-card border border-border bg-bg-card/95 backdrop-blur-[12px] shadow-2xl p-1.5 flex flex-col sm:flex-row sm:items-center gap-1"
        >
          {/* A link's view: X becomes "Open in planner". Phones: its own row on top, the
              controls row has no room for a labelled button at 360 px */}
          {fromLink && (
            <button
              type="button"
              data-testid="flyover-open-planner"
              className="h-11 shrink-0 px-3 rounded-control border border-border flex items-center justify-center gap-1.5 text-[13px] font-semibold text-text-main whitespace-nowrap hover:bg-bg-sunken active:scale-95 transition-transform sm:order-0"
              onClick={stopFlyover}
            >
              <MapIcon size={16} aria-hidden="true" /> {t('flyover.openPlanner')}
            </button>
          )}
          {/* Scrub: the flown part, its climbs (500 m or more) as ticks */}
          <div className="relative shrink-0 sm:shrink sm:flex-1 min-w-0 sm:order-2 mx-1">
            {spanText && (
              <p data-testid="flyover-span" className="sm:absolute sm:-top-1 sm:left-0 pt-0.5 text-[11.5px] leading-none font-medium text-text-muted tabular-nums whitespace-nowrap">
                {spanText}
              </p>
            )}
            <div className="relative h-11">
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-bg-sunken overflow-hidden" aria-hidden="true">
                {listed.filter((c) => c.startDist < endM && c.endDist > startM).map((c) => (
                  <span
                    key={c.peakIdx}
                    data-testid="flyover-climb-tick"
                    className="absolute inset-y-0 bg-text-muted/45"
                    style={{ left: `${pct(c.startDist)}%`, width: `${Math.max(0.6, pct(c.endDist) - pct(c.startDist))}%` }}
                  />
                ))}
                <span className="absolute inset-y-0 left-0 bg-accent/70" style={{ width: `${pct(distanceM)}%` }} />
              </div>
              <input
                type="range"
                min={0}
                max={scrubMax}
                step={FLYOVER_STEP_M}
                value={Math.round((distanceM - startM) / FLYOVER_STEP_M) * FLYOVER_STEP_M}
                aria-label={t('flyover.scrub')}
                aria-valuetext={kmNow}
                onPointerDown={() => setFlyoverPlaying(false)}
                onChange={(e) => {
                  setFlyoverPlaying(false)
                  seekFlyover(Math.min(startM + Number(e.target.value), endM))
                }}
                className="absolute inset-0 w-full h-full cursor-pointer opacity-0"
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-accent ring-2 ring-bg-card shadow pointer-events-none"
                style={{ left: `${pct(distanceM)}%` }}
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Phones: X ⏮ ◀ ▶︎ ▶ ⏭ ⋯, 44 px each, fits 360. Desktop: inline, the rate at the end */}
          <div className="flex items-center justify-between sm:contents gap-0.5">
            {!fromLink && (
              <button type="button" className={`${BTN} sm:order-0`} onClick={stopFlyover} aria-label={t('flyover.stop')} title={t('flyover.stop')}>
                <X size={20} aria-hidden="true" />
              </button>
            )}
            <div className="contents sm:flex sm:items-center sm:gap-0.5 sm:order-1">
              <button type="button" className={BTN} onClick={() => cut(-1)} aria-label={t('flyover.prevClimb')} title={t('flyover.prevClimb')}>
                <SkipBack size={18} aria-hidden="true" />
              </button>
              <button type="button" className={BTN} onClick={() => step(-FLYOVER_STEP_M)} aria-label={t('flyover.back')} title={t('flyover.back')}>
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              {!reduced && playButton}
              <button type="button" className={BTN} onClick={() => step(FLYOVER_STEP_M)} aria-label={t('flyover.forward')} title={t('flyover.forward')}>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              <button type="button" className={BTN} onClick={() => cut(1)} aria-label={t('flyover.nextClimb')} title={t('flyover.nextClimb')}>
                <SkipForward size={18} aria-hidden="true" />
              </button>
            </div>
            {(!reduced || final || part || !fromLink) && (
              <button
                type="button"
                className={`${BTN} sm:hidden`}
                onClick={() => setMoreOpen((v) => !v)}
                aria-label={t('flyover.more')}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                title={t('flyover.more')}
              >
                <MoreHorizontal size={20} aria-hidden="true" />
              </button>
            )}
            {!reduced && (
              <button
                type="button"
                className="hidden sm:inline-flex items-center h-11 shrink-0 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main tabular-nums whitespace-nowrap hover:bg-bg-sunken sm:order-3"
                onClick={() => setFlyoverRate(nextRate(rate))}
                aria-label={t('flyover.rateChange', { rate: rateLabel(rate) })}
                title={t('flyover.rateChange', { rate: rateLabel(rate) })}
              >
                {t('flyover.rate', { rate: rateLabel(rate) })}
              </button>
            )}
            {/* Desktop: Share at the right end (phones: the last row of ⋯) */}
            {!fromLink && <FlyoverShareButton variant="bar" className="hidden sm:inline-flex sm:order-4" />}
          </div>
        </div>
      </div>
    </>
  )
}
