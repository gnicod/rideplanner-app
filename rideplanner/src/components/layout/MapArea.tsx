import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { WindDepartureDialog } from '../dialogs/WindDepartureDialog'
import { MapView } from '../map/MapView'
import { MapControls } from '../map/MapControls'
import { ContextMenu } from '../map/ContextMenu'
import { ZoneContextMenu } from '../map/ZoneContextMenu'
import { ElevationChart } from '../map/ElevationChart'
import { FlyoverControls } from '../map/FlyoverControls'
import { ReliefChip } from '../map/ReliefChip'
import { FlyLinkNotice } from '../map/FlyLinkNotice'
import { StreetSidePanel } from '../streetside/StreetSidePanel'
import { useRouteStore } from '../../store/route-store'
import { Menu, Loader2, Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useWhatsNew } from '../../hooks/use-whats-new'
import { GeoSearch } from '../map/GeoSearch'
import { StartOptions } from '../sidebar/StartOptions'
import { PresentBar } from '../map/PresentBar'
import { ColSheet } from '../map/ColSheet'
import { SHEET_INSET_EVENT } from '../../lib/sheet-fit'
import { useRouteName } from '../../hooks/use-route-name'
import { SayTheRidePanel } from '../say/SayTheRidePanel'
import { useSayTheRide } from '../../store/say-the-ride-store'
import { useAboutCheckHandoff } from '../../hooks/use-check-file'
import { useRaceHandoff } from '../../hooks/use-race-handoff'

const DESKTOP_QUERY = '(min-width: 640px)'

function subscribeDesktop(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** Desktop docks the ride card under the map; phones get the bottom sheet */
function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => true)
}

/**
 * Background routing, inline and small: only while there is no ride card yet (the card's
 * header carries its own spinner). The map top otherwise keeps just the menu and the rail
 */
function RoutingChip() {
  const { t } = useTranslation()
  const isRouting = useRouteStore((s) => s.isRouting)
  const hasProfile = useRouteStore((s) => s.elevationData.length > 0)
  if (!isRouting || hasProfile) return null
  // Phones: below the place search, which keeps the start chip at the top of the map
  return (
    <div className="absolute top-[4.25rem] sm:top-3 left-16 right-16 sm:left-0 sm:right-0 z-10 flex justify-center pointer-events-none">
      <div role="status" className="flex items-center gap-2 h-10 px-3 rounded-xl border border-border bg-bg-card/90 backdrop-blur-[12px] shadow-lg text-[12.5px] font-medium text-text-main">
        <Loader2 size={14} className="text-accent animate-spin shrink-0" />
        <span className="truncate">{t('topBar.findingRoute')}</span>
      </div>
    </div>
  )
}

/** Nothing planned yet: no waypoint, no route, nothing on its way */
function useIsEmpty() {
  const waypointCount = useRouteStore((s) => s.plannerWaypoints.length)
  const hasRoute = useRouteStore((s) => s.routeCoords.length > 0)
  const isRouting = useRouteStore((s) => s.isRouting)
  return waypointCount === 0 && !hasRoute && !isRouting
}

/**
 * First load. Desktop: the plan panel holds the search and the three ways in, the map
 * adds "Start near me". Phones: the search on top of the map (PhoneSearch: the keyboard
 * can't hide its results there) and the same three rows in a peek sheet
 */
function EmptyStart({ isDesktop, onMenuOpen }: { isDesktop: boolean; onMenuOpen: () => void }) {
  // Phones: toasts and map fits stay above the start sheet
  useEffect(() => (isDesktop ? undefined : () => setInsets(0, 0)), [isDesktop])
  const onHeight = useCallback((px: number) => setInsets(px, px), [])

  if (isDesktop) return null
  return <StartOptions variant="sheet" onOpenMenu={onMenuOpen} onHeight={onHeight} />
}

/**
 * Phones: the place search on top of the map, from the empty state on. Once the start is
 * picked it stays there as a chip ("Start: Annecy ×") and the next search adds the finish
 * or a via. One mount for both, so picking the start doesn't rebuild it. Hidden in a flight
 * (its bar takes the top) and for a route opened without planner points (no start to keep)
 */
function PhoneSearch({ isEmpty }: { isEmpty: boolean }) {
  const hasPoints = useRouteStore((s) => s.plannerWaypoints.length > 0)
  const flying = useRouteStore((s) => s.isFlyoverActive)
  if (flying || (!isEmpty && !hasPoints)) return null
  return <GeoSearch className="sm:hidden absolute top-3 left-16 right-16 z-20" />
}

/**
 * One point and nothing routed yet: say what's missing and what to do. Sits at the bottom of
 * the map, where the ride sheet will be, and lets taps through to the map around it
 */
function NextPointHint({ isDesktop }: { isDesktop: boolean }) {
  const { t } = useTranslation()
  const onePoint = useRouteStore((s) => s.plannerWaypoints.length === 1 && s.routeCoords.length === 0 && !s.isRouting)
  // Say the ride's panel is up: the start was for its loops, not the first of a plan by hand
  const saying = useSayTheRide((s) => s.open)
  if (!onePoint || saying) return null
  return (
    <div className="absolute inset-x-3 bottom-[calc(2.75rem+env(safe-area-inset-bottom))] z-10 flex justify-center pointer-events-none">
      <div role="status" data-testid="next-point-hint" className="flex items-center gap-2.5 min-h-11 max-w-sm px-3.5 py-2 rounded-xl border border-border bg-bg-card/95 backdrop-blur-[12px] shadow-lg text-[13px] text-text-main">
        <Flag size={15} className="text-accent shrink-0" aria-hidden="true" />
        <span><span className="font-semibold">{t('loop.startSet')}</span> {t(isDesktop ? 'loop.addFinishClick' : 'loop.addFinishTap')}</span>
      </div>
    </div>
  )
}

function MobileMenuButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  const { hasUnread } = useWhatsNew()
  const label = t('toolbar.openMenu')
  const track = useRouteStore(s => s.routeCoords.length > 1 && !s.plannerWaypoints.length && !s.isFlyoverActive)
  const name = useRouteName({ short: true })

  return (
    <button
      className={`sm:hidden absolute top-3 left-3 z-10 h-11 bg-bg-card rounded-control flex items-center shadow-float border border-border text-text-main active:scale-95 transition-transform ${track ? 'gap-3 px-3 max-w-[calc(100%-5.25rem)]' : 'justify-center w-11'}`}
      onClick={onClick}
      title={label}
      aria-label={hasUnread ? `${label} (${t('whatsNew.unread')})` : label}
    >
      <Menu size={20} className="shrink-0" />
      {track && <span className="font-semibold text-sm truncate">{name}</span>}
      {hasUnread && (
        <span data-testid="unread-dot" className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-bg-card" />
      )}
    </button>
  )
}

interface MapAreaProps {
  onMenuOpen: () => void
}

const BOTTOM_MAX = 560
// Drag handle (8px) + the ride card header row, so Export and the expand button stay reachable
const BOTTOM_COLLAPSED = 64
// The smallest open card: handle, header and a profile you can still read (~120 px canvas).
// A drag below it snaps to the collapsed header instead of squashing the plot
const BOTTOM_MIN = 168
// Reserve most of the viewport for the line. The divider still resizes the profile.
const bottomDefault = () => Math.round(Math.min(224, Math.max(BOTTOM_MIN, window.innerHeight * 0.22)))
const BOTTOM_DEFAULT_STREETSIDE = 300
/** The card may grow for the climb strip up to this share of the screen */
const DOCK_STRIP_MAX_SHARE = 0.7

/** Sets the CSS insets the toasts (all) and map fits (overlay sheet only) read */
function setInsets(bottom: number, sheet: number) {
  const root = document.documentElement.style
  const changed = root.getPropertyValue('--map-sheet-inset') !== `${sheet}px`
  root.setProperty('--map-bottom-inset', `${bottom}px`)
  root.setProperty('--map-sheet-inset', `${sheet}px`)
  // A map fit that just ran is framed again for the sheet's new height (lib/sheet-fit)
  if (changed) window.dispatchEvent(new Event(SHEET_INSET_EVENT))
}

export function MapArea({ onMenuOpen }: MapAreaProps) {
  const hasElevation = useRouteStore((s) => s.elevationData.length > 0)
  const routePoints = useRouteStore((s) => s.routeCoords.length)
  const isStreetViewEnabled = useRouteStore((s) => s.isStreetViewEnabled)
  const isStreetViewExpanded = useRouteStore((s) => s.isStreetViewExpanded)
  const isDesktop = useIsDesktop()
  const full = useRouteStore(s => s.dataDensity === 'full')
  const isEmpty = useIsEmpty()
  const isPresenting = useRouteStore((s) => s.isPresenting) && isDesktop
  // A GPX dropped on /about opens its Route Check here
  useAboutCheckHandoff()
  // The race pages' buttons: the Check card, the planner, the finale flight, the FIT, a col sheet
  useRaceHandoff()
  // Full data is a column beside the profile, so both densities share one height
  const [defaultHeight] = useState(() => (isStreetViewEnabled ? Math.max(BOTTOM_DEFAULT_STREETSIDE, bottomDefault()) : bottomDefault()))
  const [bottomHeight, setBottomHeight] = useState(defaultHeight)
  const dragStartY = useRef<number | null>(null)
  const dragStartH = useRef<number>(defaultHeight)
  const preMinimizeHeight = useRef<number>(defaultHeight)

  const minimized = bottomHeight <= BOTTOM_COLLAPSED
  const expanded = isStreetViewEnabled && isStreetViewExpanded && !isPresenting

  // Desktop: the docked card pushes the map up, toasts sit above it
  // Present mode: the card takes 45% of the screen, the map the rest
  // An open climb strip adds its height above the profile (the map gives way, up to 70% of
  // the screen for the card), so the profile keeps the size the rider gave it
  const [stripExtra, setStripExtra] = useState(0)
  const profileHeight = isPresenting
    ? Math.round(window.innerHeight * 0.45)
    : minimized || stripExtra === 0
      ? bottomHeight
      : Math.min(bottomHeight + stripExtra, Math.max(bottomHeight, Math.round(window.innerHeight * DOCK_STRIP_MAX_SHARE)))
  const cardHeight = full && !isPresenting && !minimized ? Math.max(profileHeight, Math.min(320, window.innerHeight * 0.45)) : profileHeight
  useEffect(() => {
    if (!isDesktop) return
    setInsets(hasElevation && !expanded ? cardHeight : 0, 0)
  }, [isDesktop, hasElevation, expanded, cardHeight])

  // Phones: the sheet floats over the map, so map fits keep the route above it too
  const onSheetHeight = useCallback((px: number) => setInsets(px, px), [])
  useEffect(() => {
    // The empty state's start sheet reports its own height
    if (!isDesktop && !isEmpty && (!hasElevation || expanded)) setInsets(0, 0)
  }, [isDesktop, hasElevation, expanded, isEmpty])

  const onDragStart = useCallback((clientY: number) => {
    dragStartY.current = clientY
    dragStartH.current = bottomHeight
  }, [bottomHeight])

  const onDragMove = useCallback((clientY: number) => {
    if (dragStartY.current === null) return
    const delta = dragStartY.current - clientY
    const h = Math.min(BOTTOM_MAX, dragStartH.current + delta)
    // Under the minimum the card snaps: open at the minimum, or down to its header
    setBottomHeight(h >= BOTTOM_MIN ? h : h > (BOTTOM_MIN + BOTTOM_COLLAPSED) / 2 ? BOTTOM_MIN : BOTTOM_COLLAPSED)
  }, [])

  const onDragEnd = useCallback(() => { dragStartY.current = null }, [])

  const onToggleMinimize = useCallback(() => {
    if (!minimized) {
      preMinimizeHeight.current = bottomHeight
      setBottomHeight(BOTTOM_COLLAPSED)
    } else {
      setBottomHeight(Math.max(BOTTOM_MIN, preMinimizeHeight.current))
    }
  }, [minimized, bottomHeight])

  // Expanded: street view takes the main area, map shrinks to a strip
  if (expanded) {
    return (
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="h-[180px] shrink-0 relative">
          <MapView />
          <MapControls onMenuOpen={onMenuOpen} />
          <WindDepartureDialog />
          <ReliefChip />
          <ContextMenu />
          <ZoneContextMenu />
          <MobileMenuButton onClick={onMenuOpen} />
        </div>
        <div className="flex-1 min-h-0 border-t border-border flex flex-col">
          <StreetSidePanel />
        </div>
      </main>
    )
  }

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0">
      {/* Map. data-route-points lets e2e tests see the drawn route without reading pixels */}
      <div className="flex-1 relative min-h-0" data-testid="map" data-route-points={routePoints}>
        <MapView />
        <RoutingChip />
        {/* Present mode too: exaggerated relief is never shown unlabelled */}
        <ReliefChip />
        {isPresenting ? <PresentBar /> : (
          <>
            <MapControls onMenuOpen={onMenuOpen} />
            <WindDepartureDialog />
            <div id="wind-readout" className="absolute z-10 left-3 right-3 bottom-[calc(var(--map-sheet-inset,0px)+12px)] sm:bottom-4 sm:left-4 sm:right-auto sm:w-[306px] empty:hidden" />
            <FlyoverControls />
            <FlyLinkNotice />
            {isEmpty && <EmptyStart isDesktop={isDesktop} onMenuOpen={onMenuOpen} />}
            {!isDesktop && <PhoneSearch isEmpty={isEmpty} />}
            <NextPointHint isDesktop={isDesktop} />
            <ColSheet isDesktop={isDesktop} />
            <SayTheRidePanel isDesktop={isDesktop} />
          </>
        )}
        <ContextMenu />
        <ZoneContextMenu />
        {!isPresenting && <MobileMenuButton onClick={onMenuOpen} />}
      </div>

      {/* Phones: one bottom sheet owns the stats, the profile and the lists */}
      {hasElevation && !isDesktop && <ElevationChart layout="sheet" onSheetHeight={onSheetHeight} />}

      {/* Desktop: the ride card docked under the map, plus StreetSide beside it */}
      {hasElevation && isDesktop && (
        <div
          className="flex shrink-0 border-t border-border bg-bg-card shadow-[0_-2px_8px_color-mix(in_srgb,var(--color-ink)_6%,transparent)] flex-col"
          style={{ height: cardHeight }}
        >
          {/* Drag handle */}
          {!isPresenting && <div
            className="h-2 shrink-0 cursor-ns-resize flex items-center justify-center group"
            onMouseDown={(e) => {
              e.preventDefault()
              onDragStart(e.clientY)
              const move = (ev: MouseEvent) => onDragMove(ev.clientY)
              const up = () => { onDragEnd(); window.removeEventListener('mousemove', move) }
              window.addEventListener('mousemove', move)
              window.addEventListener('mouseup', up, { once: true })
            }}
          >
            <div className="w-8 h-1 rounded-full bg-border group-hover:bg-text-muted transition-colors" />
          </div>}
          <div className="flex flex-1 min-h-0">
            <div className="flex flex-1 min-w-0">
              <ElevationChart layout="dock" minimized={minimized && !isPresenting} onToggleMinimize={onToggleMinimize} present={isPresenting} onStripHeight={setStripExtra} />
            </div>
            {isStreetViewEnabled && !isPresenting && <StreetSidePanel />}
          </div>
        </div>
      )}
    </main>
  )
}
