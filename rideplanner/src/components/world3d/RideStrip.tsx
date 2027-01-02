import type { ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { GLASS, STRIP_BTN, type HudLayout } from './strip-style'

/** A key figure: its label over the number. `capped` puts the amber bar of a capped trainer on it */
export function KeyFig({ label, extra, capped = false, children }: { label: string; extra?: ReactNode; capped?: boolean; children: ReactNode }) {
  return (
    <div className="relative shrink-0 whitespace-nowrap px-2.5 first:pl-1.5 sm:px-3.5 sm:first:pl-2">
      {capped && <span aria-hidden="true" className="absolute left-0 inset-y-0 w-1 rounded bg-[#f5b544]" />}
      <div className="ride-key-label flex items-baseline gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] leading-tight text-white/60 whitespace-nowrap font-sans">
        <span>{label}</span>
        {extra && <span className="normal-case tracking-normal font-normal text-white/85">{extra}</span>}
      </div>
      {children}
    </div>
  )
}

/** A smaller figure of the second line */
export function SecItem({ testId, className = '', children }: { testId?: string; className?: string; children: ReactNode }) {
  return <span className={`whitespace-nowrap ${className}`} data-testid={testId}>{children}</span>
}

/**
 * The one place the numbers live while riding, laid out like a race broadcast (2026-12-14): the
 * key figures big on the left, the route's elevation profile with the rider on it in the middle,
 * the small figures above the profile, and the Controls button on the right, which opens the
 * drawer above it. On a phone held upright it is three rows: the figures, the profile, the small
 * figures. On a laptop or TV it floats as a card off the bottom edge; on phones it sits on it.
 * Before the ride `cta` (Ride indoors) takes the left slot, a full row of its own on an upright
 * phone. With the display hidden it is not rendered: the world and a faint handle remain
 */
export function RideStrip({ layout, left, right, keys, secondary, credit, profile, cta }: {
  layout: HudLayout
  left: ReactNode
  right: ReactNode
  keys: ReactNode
  secondary: ReactNode
  credit: ReactNode
  /** The elevation profile (RideProfile.tsx), null on an open-ended ride */
  profile?: ReactNode
  /** The call to action before the ride */
  cta?: ReactNode
}) {
  const inline = layout !== 'portrait'
  return (
    <div
      className={`pointer-events-auto font-display tabular-nums text-[#f6f7fa] ${layout === 'tv' ? 'ride-tv-strip w-full px-3 py-2' : 'w-full bg-[rgba(14,17,23,0.88)] border-t border-white/10 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]'}`}
      data-testid="ride-strip"
      data-layout={layout}
    >
      {!inline && cta && <div className="pb-1.5 [&>*]:w-full">{cta}</div>}
      <div className="flex items-center gap-2">
        {inline && cta}
        {left}
        <div className={inline ? 'shrink-0 flex items-end divide-x divide-white/10' : 'flex-1 min-w-0 flex items-end justify-between divide-x divide-white/10'}>{keys}</div>
        {inline && (
          <div className="flex-1 min-w-0 flex flex-col gap-1 pl-2 border-l border-white/10">
            {/* The small figures never wrap; the credit goes under them when the bar is short of room */}
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 min-w-0">
              <div className="shrink-0 flex items-baseline gap-x-3 text-[14px] font-sans text-white/85">{secondary}</div>
              <div className="ml-auto">{credit}</div>
            </div>
            {profile}
          </div>
        )}
        {right}
      </div>
      {!inline && (
        <>
          {profile && <div className="px-1 pt-1.5">{profile}</div>}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1 pt-1">
            <div className="flex flex-wrap items-baseline gap-x-3 text-[13px] font-sans text-white/85">{secondary}</div>
            {credit}
          </div>
        </>
      )}
    </div>
  )
}

/** The Controls button: opens the tray above the strip (camera, light, time, difficulty, gears, ride options) */
export function ControlsToggle({ open, onToggle, controlsId }: { open: boolean; onToggle: () => void; controlsId: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={t('world3d.controls')}
      title={t('world3d.controls')}
      aria-expanded={open}
      aria-controls={open ? controlsId : undefined}
      data-testid="ride-controls-toggle"
      className={`${STRIP_BTN} ${open ? 'bg-accent text-accent-foreground hover:bg-accent-hover' : 'bg-white/[0.06]'}`}
    >
      <SlidersHorizontal size={22} aria-hidden="true" />
    </button>
  )
}

/**
 * The Controls drawer above the bar: opened by the Controls button, open by default before the
 * ride starts. On wide screens a 22 rem panel at the right, under the minimap, so the rider in the
 * middle stays in view (a landscape phone has no room for both: the minimap steps aside while it is open); on an upright phone a sheet across the width. It scrolls when it is taller
 * than the room above the bar
 */
export function RideTray({ id, layout, children }: { id: string; layout: HudLayout; children: ReactNode }) {
  return (
    <div
      id={id}
      className={`pointer-events-auto ${GLASS} font-sans flex flex-col gap-3 overflow-y-auto overscroll-contain ${layout === 'portrait' ? 'w-full max-h-[50dvh] rounded-t-2xl px-3 pt-3 pb-2' : `w-[22rem] max-w-[calc(100%-1.5rem)] rounded-2xl p-3 mb-2 ${layout === 'tv' ? 'max-h-[min(34rem,calc(100dvh-22rem))]' : 'mr-3 max-h-[calc(100dvh-11rem)]'}`}`}
      data-testid="ride-tray"
      data-layout={layout}
    >
      {children}
    </div>
  )
}

/** A titled group of the drawer: Ride, Camera, Scene */
export function TraySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/55">{title}</h3>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}
