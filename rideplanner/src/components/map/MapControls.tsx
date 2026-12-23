import { useEffect, useRef, useState, type ReactNode } from 'react'
import { selectWindStale, useRouteStore } from '../../store/route-store'
import type { MapStyleKey, RouteColourMode } from '../../types'
import { FlyButton } from './FlyButton'
import { World3dButton } from '../world3d/World3dButton'
import { Layers, Box, Sun, Maximize, LocateFixed, CircleDashed, X, Train, Wind, Undo2, Ban, Play, Check, RefreshCw, Moon, Mountain } from 'lucide-react'
import { MAP_STYLE_OPTIONS, isVectorStyle, mapPalette } from '../../lib/map-styles'
import { COURSE, MAP_STYLE, isDarkTheme } from '../../config/palette'
import { fitMapBounds } from '../../hooks/use-elevation-chart'
import { refreshWind, useRideTimes } from '../../hooks/use-ride-times'
import { useRouteQuality } from '../../hooks/use-route-quality'
import { useTranslation } from 'react-i18next'
import { COL_PINS_MODES } from '../../lib/cols'
import { mainRoadsMissingWords } from '../../lib/stage-facts'
import { isExaggerated, RELIEF_FACTORS } from '../../lib/map-camera-state'
import { useReliefStore } from '../../store/relief-store'

const ROUTE_COLOUR_MODES: { key: RouteColourMode; labelKey: string; swatch: string }[] = [
  { key: 'course', labelKey: 'layers.routeCourse', swatch: 'bg-course ring-2 ring-course-casing shadow-[0_0_0_3px_var(--color-course-halo)]' },
  { key: 'gradient', labelKey: 'layers.routeGradient', swatch: 'bg-linear-to-r from-grade-flat via-grade-moderate to-grade-steep' },
]

const btnBase = 'relative w-11 h-11 rounded-2xl flex items-center justify-center shadow-xl backdrop-blur-md transition-all border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50'
const btnIdle = 'bg-bg-card/90 text-text-main border-border hover:border-accent/50'
// accent-foreground: white on the light accent (5.6:1), ink on the dark one (6.2:1)
const btnActive = 'bg-accent text-accent-foreground border-accent shadow-accent/20'

/** Selected chip: soft accent fill, accent text (4.8:1) and an accent ring, never a solid fill */
const chipActive = 'bg-accent-soft text-accent border-accent'
const chipIdle = 'bg-bg-main text-text-main border-border hover:border-accent/50'

/**
 * Map controls: three buttons stay on the map (Layers, Locate, Undo while planning; on
 * phones Fly over once a route has a profile).
 * Everything else (style, 3D, hillshade, trains, wind, no-go zones, route view) lives in
 * the Layers sheet: a bottom sheet on phones, a popover beside the rail on desktop.
 */
export function MapControls() {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const is3DEnabled = useRouteStore((s) => s.is3DEnabled)
  const isHillshadeEnabled = useRouteStore((s) => s.isHillshadeEnabled)
  const isTrainLayerEnabled = useRouteStore((s) => s.isTrainLayerEnabled)
  const isWindLayerEnabled = useRouteStore((s) => s.isWindLayerEnabled)
  // Auto is the default, not an overlay the rider turned on: only On counts
  const colPinsOn = useRouteStore((s) => s.colPinsMode === 'on')
  const isDrawingCircle = useRouteStore((s) => s.isDrawingCircle)
  const cancelDrawingCircle = useRouteStore((s) => s.cancelDrawingCircle)
  const activePanel = useRouteStore((s) => s.activePanel)
  const waypointCount = useRouteStore((s) => s.plannerWaypoints.length)
  const removeWaypoint = useRouteStore((s) => s.removeWaypoint)
  const { t } = useTranslation()

  // How many optional overlays are on, so a closed sheet still tells the rider
  const overlaysOn = [is3DEnabled, isHillshadeEnabled, isTrainLayerEnabled, isWindLayerEnabled, colPinsOn].filter(Boolean).length

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const layersLabel = t('layers.open')

  return (
    <div ref={rootRef} className={`absolute top-4 right-4 sm:top-6 sm:right-6 flex flex-col gap-2 ${open ? 'z-30' : 'z-10'}`}>
      <div className="relative">
        <button
          className={`${btnBase} ${open ? btnActive : btnIdle}`}
          onClick={() => setOpen((v) => !v)}
          title={layersLabel}
          aria-label={overlaysOn > 0 ? `${layersLabel} (${t('layers.activeCount', { count: overlaysOn })})` : layersLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <Layers size={20} />
          {overlaysOn > 0 && !open && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-accent-foreground font-mono-data text-[10px] font-bold leading-[18px] text-center ring-2 ring-bg-card"
            >
              {overlaysOn}
            </span>
          )}
        </button>
        {open && <LayersSheet onClose={() => setOpen(false)} />}
      </div>

      <button
        className={`${btnBase} ${btnIdle}`}
        onClick={() => (window as unknown as { __mapLocateUser?: () => void }).__mapLocateUser?.()}
        title={t('map.locateMe')}
        aria-label={t('map.locateMe')}
      >
        <LocateFixed size={20} />
      </button>

      {/* Remove last point: only while planning with waypoints */}
      {activePanel === 'plan' && waypointCount > 0 && (
        <button
          className={`${btnBase} ${btnIdle}`}
          onClick={() => removeWaypoint(waypointCount - 1)}
          title={t('map.removeLastPoint')}
          aria-label={t('map.removeLastPoint')}
        >
          <Undo2 size={20} />
        </button>
      )}

      {/* Phones: Fly over in one tap (desktop has it in the profile header) */}
      <FlyButton variant="map" className={`${btnBase} ${btnIdle} sm:hidden`} />

      {/* ?ff=world3d: fly the route in the generated 3D world (preview, dark by default) */}
      <World3dButton className={`${btnBase} ${btnIdle}`} />

      {/* While drawing a no-go zone, the way out stays on the map */}
      {isDrawingCircle && (
        <button
          className={`${btnBase} ${btnActive}`}
          onClick={cancelDrawingCircle}
          title={t('layers.cancelDrawing')}
          aria-label={t('layers.cancelDrawing')}
        >
          <CircleDashed size={20} className="animate-pulse motion-reduce:animate-none" />
        </button>
      )}
    </div>
  )
}

function LayersSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const dialogRef = useRef<HTMLDivElement>(null)
  const mapStyle = useRouteStore((s) => s.mapStyle)
  const setMapStyle = useRouteStore((s) => s.setMapStyle)
  const routeColourMode = useRouteStore((s) => s.routeColourMode)
  const setRouteColourMode = useRouteStore((s) => s.setRouteColourMode)
  const is3DEnabled = useRouteStore((s) => s.is3DEnabled)
  const isHillshadeEnabled = useRouteStore((s) => s.isHillshadeEnabled)
  const isTrainLayerEnabled = useRouteStore((s) => s.isTrainLayerEnabled)
  const toggle3D = useRouteStore((s) => s.toggle3D)
  const toggleHillshade = useRouteStore((s) => s.toggleHillshade)
  const toggleTrainLayer = useRouteStore((s) => s.toggleTrainLayer)
  const noGoZonesVisible = useRouteStore((s) => s.noGoZonesVisible)
  const toggleNoGoZonesVisible = useRouteStore((s) => s.toggleNoGoZonesVisible)
  const startDrawingCircle = useRouteStore((s) => s.startDrawingCircle)
  const isWindLayerEnabled = useRouteStore((s) => s.isWindLayerEnabled)
  const isLoadingWind = useRouteStore((s) => s.isLoadingWind)
  const windData = useRouteStore((s) => s.windData)
  const toggleWindLayer = useRouteStore((s) => s.toggleWindLayer)
  // The route changed since the forecast: arrows and ETAs drop the wind until refreshed
  const windStale = useRouteStore((s) => s.isWindLayerEnabled && selectWindStale(s))
  const addToast = useRouteStore((s) => s.addToast)
  const hasRoute = useRouteStore((s) => s.routeCoords.length >= 2)
  const isFlyoverActive = useRouteStore((s) => s.isFlyoverActive)
  const startFlyover = useRouteStore((s) => s.startFlyover)
  // Summary moves these figures here, under "Road and wind"
  const { mainRoads, mainRoadsMissing, crosswindKm } = useRouteQuality()
  // OSRM / Valhalla: "Main roads: not measured (OSRM profile)", never a silent gap
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const mainRoadsUnmeasured = !mainRoads && (mainRoadsMissing === 'osrm' || mainRoadsMissing === 'valhalla') ? mainRoadsMissing : null
  const { crosswindSectors } = useRideTimes()
  const sides = [...new Set(crosswindSectors.map((c) => c.side))]

  useEffect(() => { dialogRef.current?.focus() }, [])

  const title = t('layers.title')
  // Read once when the sheet opens: the theme can't change while it is open
  const [suggestDark] = useState(() => isDarkTheme())
  const showDarkSuggestion = suggestDark && mapStyle !== 'dark'

  return (
    <>
      {/* Phones: a light scrim, so the map still shows the change behind it */}
      <div className="sm:hidden fixed inset-0 bg-scrim/25" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-label={title}
        tabIndex={-1}
        className="fixed inset-x-0 bottom-0 max-h-[60dvh] rounded-t-sheet pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-14 sm:top-0 sm:w-[21rem] sm:max-h-[calc(100dvh-8rem)] sm:rounded-2xl overflow-y-auto overscroll-contain bg-bg-card border border-border shadow-2xl focus:outline-none animate-in fade-in slide-in-from-bottom-4 sm:slide-in-from-bottom-0 sm:slide-in-from-right-2 duration-200"
      >
        <div className="sm:hidden flex justify-center pt-2" aria-hidden="true">
          <span className="w-9 h-1 rounded-full bg-border" />
        </div>
        <div className="flex items-center justify-between pl-4 pr-1.5 pt-1 sm:pt-1.5">
          <h2 className="font-display text-[20px] font-semibold leading-none text-text-main">{title}</h2>
          <button
            onClick={onClose}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main transition-colors"
            title={t('layers.close')}
            aria-label={t('layers.close')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Course line by default; gradient bands on demand */}
        <Section label={t('layers.routeColour')}>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t('layers.routeColour')}>
            {ROUTE_COLOUR_MODES.map((m) => {
              const active = routeColourMode === m.key
              return (
                <button
                  key={m.key}
                  data-testid={`route-colour-${m.key}`}
                  aria-pressed={active}
                  onClick={() => setRouteColourMode(m.key)}
                  className={`min-h-11 px-3 flex items-center gap-2.5 rounded-control border text-[13px] font-semibold transition-colors ${active ? chipActive : chipIdle}`}
                >
                  <span aria-hidden="true" className={`w-8 h-2 shrink-0 rounded-full ${m.swatch}`} />
                  {t(m.labelKey)}
                </button>
              )
            })}
          </div>
        </Section>

        <Section label={t('layers.mapStyle')}>
          {/* Six maps, two rows: no sideways scrolling on a phone. Each chip previews its map */}
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('layers.mapStyle')}>
            {MAP_STYLE_OPTIONS.map((s) => {
              const active = mapStyle === s.key
              return (
                <button
                  key={s.key}
                  data-testid={`map-style-${s.key}`}
                  aria-pressed={active}
                  className={`relative min-h-11 p-1 pb-1.5 flex flex-col items-stretch gap-1 rounded-control text-[12px] font-semibold leading-tight text-center border transition-colors ${
                    active ? chipActive : chipIdle
                  }`}
                  onClick={() => setMapStyle(s.key)}
                >
                  <StyleThumb styleKey={s.key} />
                  <span>{t(s.labelKey)}</span>
                  {active && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-accent text-accent-foreground flex items-center justify-center" aria-hidden="true">
                      <Check size={10} strokeWidth={3.5} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {/* The active map's legend in one line: what its colours mean */}
          <p data-testid="map-style-note" className="px-1 pt-2 text-[12px] leading-snug text-text-muted">
            {t(MAP_STYLE_OPTIONS.find((s) => s.key === mapStyle)?.noteKey ?? 'layers.styleNote.road')}
          </p>
          {/* Offered, never automatic: some riders like a light map in a dark app */}
          {showDarkSuggestion && (
            <button
              type="button"
              data-testid="map-style-suggest-dark"
              onClick={() => setMapStyle('dark')}
              className="mt-1.5 min-h-11 w-full px-3 flex items-center gap-2.5 rounded-control border border-border bg-bg-main text-[13px] font-semibold text-text-main hover:border-accent/50 transition-colors"
            >
              <Moon size={16} className="text-text-muted" aria-hidden="true" />
              {t('layers.darkSuggest')}
            </button>
          )}
        </Section>

        <Section label={t('layers.terrain')}>
          <div className="flex flex-col">
            <SwitchRow icon={<Sun size={17} />} label={t('layers.hillshade')} checked={isHillshadeEnabled} onChange={toggleHillshade} />
            <SwitchRow icon={<Box size={17} />} label={t('layers.terrain3d')} checked={is3DEnabled} onChange={toggle3D} />
            {is3DEnabled && <ReliefRow />}
            <ColPinsRow />
          </div>
        </Section>

        <Section label={t('layers.roadAndWind')}>
          <div className="flex flex-col">
            <SwitchRow
              icon={<Wind size={17} className={isLoadingWind ? 'animate-pulse motion-reduce:animate-none' : ''} />}
              label={t('layers.wind')}
              hint={!hasRoute ? t('layers.needsRoute') : windStale ? t('layers.windStale') : !windData ? t('layers.windPickDeparture') : undefined}
              warn={windStale}
              checked={isWindLayerEnabled}
              disabled={!hasRoute || isLoadingWind}
              onChange={() => {
                // No forecast yet: the departure dialog opens, so get out of its way
                if (!windData) onClose()
                toggleWindLayer()
              }}
            />
            {windStale && (
              <button
                type="button"
                data-testid="layers-wind-refresh"
                disabled={isLoadingWind}
                onClick={() => refreshWind(() => addToast(t('wind.error'), 'error'))}
                className="ml-12 mb-1 self-start min-h-9 px-3 inline-flex items-center gap-1.5 rounded-control border border-warning bg-warning/10 text-[12px] font-semibold text-text-main hover:bg-warning/20 transition-colors disabled:opacity-60"
              >
                <RefreshCw size={12} className={isLoadingWind ? 'animate-spin motion-reduce:animate-none' : ''} />
                {t('wind.refresh')}
              </button>
            )}
            <SwitchRow icon={<Train size={17} />} label={t('layers.trains')} checked={isTrainLayerEnabled} onChange={toggleTrainLayer} />
            <SwitchRow icon={<Ban size={17} />} label={t('layers.noGoZones')} checked={noGoZonesVisible} onChange={toggleNoGoZonesVisible} />
            {(mainRoads || mainRoadsUnmeasured || crosswindKm !== null) && (
              <p data-testid="layers-road-figures" className="px-1.5 pt-1 pb-1.5 text-[12px] text-text-muted">
                {[
                  mainRoads ? `${t('routeStats.mainRoads')} ${t('routeStats.mainRoadsValue', mainRoads)}` : mainRoadsUnmeasured ? `${t('roadbook.facts.label', { label: t('routeStats.mainRoads') })} ${mainRoadsMissingWords(t, mainRoadsUnmeasured, routingProfile).join(' ')}` : null,
                  crosswindKm !== null
                    ? `${t('routeStats.crosswind')} ${t('routeStats.crosswindValue', { km: crosswindKm })}${sides.length === 1 ? `, ${t(`routeStats.echelon.${sides[0]}`).toLowerCase()}` : ''}`
                    : null,
                ].filter(Boolean).join(', ')}
              </p>
            )}
          </div>
        </Section>

        <Section label={t('layers.tools')}>
          <div className="grid grid-cols-3 gap-1.5">
            <ToolButton
              icon={<Maximize size={18} />}
              label={t('layers.fitShort')}
              title={t('map.fitRoute')}
              disabled={!hasRoute}
              onClick={() => {
                // Frame through the map bridge: cloning routeCoords would look like a route
                // edit and mark the refill check stale
                fitMapBounds(useRouteStore.getState().routeCoords)
                onClose()
              }}
            />
            <ToolButton
              icon={<Play size={18} />}
              label={t('layers.flyover')}
              disabled={!hasRoute || isFlyoverActive}
              onClick={() => { startFlyover(); onClose() }}
            />
            <ToolButton
              icon={<CircleDashed size={18} />}
              label={t('layers.noGoShort')}
              title={t('map.drawNoGoCircle')}
              onClick={() => { startDrawingCircle(); onClose() }}
            />
          </div>
        </Section>
      </div>
    </>
  )
}

/**
 * A tiny drawing of each map in its own colours, with the magenta course across it: land,
 * a wood, a lake, a main road and a quiet road for the vector maps; the raster maps get their
 * typical colours and a detail line (contours, cycle route, field edge)
 */
function StyleThumb({ styleKey }: { styleKey: MapStyleKey }) {
  const c = isVectorStyle(styleKey)
    ? (() => {
        const p = mapPalette(styleKey)
        return { land: p.land, wood: p.wood, water: p.water, main: p.main, mainCasing: p.mainCasing, quiet: p.quiet, quietCasing: p.quietCasing, detail: styleKey === 'gravel' ? p.track : p.cycleway, dashed: false }
      })()
    : (() => {
        const p = MAP_STYLE.thumb[styleKey]
        return { land: p.land, wood: p.wood, water: p.water, main: p.road, mainCasing: p.road, quiet: p.road, quietCasing: p.road, detail: p.contour, dashed: styleKey === 'cycling' }
      })()
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="xMidYMid slice" className="block w-full h-7 rounded-[5px]" aria-hidden="true">
      <rect width="100" height="28" fill={c.land} />
      <path d="M0 15 C10 11 22 14 28 21 C31 25 30 28 26 28 H0 Z" fill={c.wood} />
      <path d="M72 0 H100 V19 C90 22 80 16 76 9 C74 5 73 2 72 0 Z" fill={c.water} />
      <path d="M0 7 C20 9 40 3 70 12" stroke={c.detail} strokeWidth="1.1" fill="none" strokeDasharray={c.dashed ? '2.5 1.5' : undefined} />
      <path d="M-2 25 L102 13" stroke={c.mainCasing} strokeWidth="3.6" fill="none" />
      <path d="M-2 25 L102 13" stroke={c.main} strokeWidth="2.2" fill="none" />
      <path d="M44 28 C46 19 52 11 62 0" stroke={c.quietCasing} strokeWidth="2.4" fill="none" />
      <path d="M44 28 C46 19 52 11 62 0" stroke={c.quiet} strokeWidth="1.3" fill="none" />
      <path d="M8 21 C20 15 30 19 42 14 S66 5 90 9" stroke={COURSE.casing} strokeWidth="3.8" fill="none" strokeLinecap="round" />
      <path d="M8 21 C20 15 30 19 42 14 S66 5 90 9" stroke={COURSE.line} strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  )
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="px-3 pt-2 pb-1">
      <h3 className="px-1 pb-1.5 text-[12px] font-medium text-text-muted">{label}</h3>
      {children}
    </section>
  )
}

function SwitchRow({ icon, label, hint, warn, checked, disabled, onChange }: {
  icon: ReactNode
  label: string
  hint?: string
  /** Amber icon + hint: on, but not doing its job (e.g. a stale wind forecast) */
  warn?: boolean
  checked: boolean
  disabled?: boolean
  onChange: () => void
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className="min-h-11 w-full flex items-center gap-3 px-1.5 rounded-lg text-left hover:bg-bg-main transition-colors disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      <span className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center ${warn ? 'bg-warning/15 text-warning' : checked ? 'bg-accent-soft text-accent' : 'bg-bg-main text-text-muted'} ${disabled ? 'opacity-50' : ''}`}>
        {icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-[13px] font-medium ${disabled ? 'text-text-muted' : 'text-text-main'}`}>{label}</span>
        {hint && <span className={`block text-[11px] leading-tight ${warn ? 'text-warning' : 'text-text-muted'}`}>{hint}</span>}
      </span>
      {/* Track + knob: position and fill both say on/off, not colour alone */}
      <span
        aria-hidden="true"
        className={`relative w-10 h-6 shrink-0 rounded-full border transition-colors ${checked ? 'bg-accent border-accent' : 'bg-bg-main border-border'} ${disabled ? 'opacity-50' : ''}`}
      >
        <span className={`absolute top-0.5 w-[18px] h-[18px] rounded-full shadow transition-all ${checked ? 'left-[18px] bg-accent-foreground' : 'left-0.5 bg-text-muted'}`} />
      </span>
    </button>
  )
}

/**
 * Layers > Col pins: Auto (default: mountains only, the highest cols and those near the
 * route) / On (every col) / Off. Three 44 px chips under the row's label; the hint says what
 * the chosen setting does
 */
/**
 * 3D relief factor, under the 3D switch: true relief (default), 1.5x or 2x. Anything above 1x
 * is labelled on the map (ReliefChip), and the flight uses the same factor
 */
function ReliefRow() {
  const { t, i18n } = useTranslation()
  const num = (f: number) => f.toLocaleString(i18n.language)
  const relief = useReliefStore((s) => s.relief)
  const setRelief = useReliefStore((s) => s.setRelief)
  return (
    <div data-testid="relief-row" className="px-1.5 pb-1 flex flex-col gap-1">
      <div role="group" aria-labelledby="relief-label" className="ml-11 grid grid-cols-3 gap-1">
        <span id="relief-label" className="sr-only">{t('layers.relief')}</span>
        {RELIEF_FACTORS.map((f) => {
          const active = relief === f
          return (
            <button
              key={f}
              type="button"
              data-testid={`relief-${f}`}
              aria-pressed={active}
              onClick={() => setRelief(f)}
              className={`min-h-11 sm:min-h-9 px-2 rounded-control border text-[12.5px] font-semibold tabular-nums transition-colors ${active ? chipActive : chipIdle}`}
            >
              {f === 1 ? t('layers.reliefTrue') : t('layers.reliefFactor', { factor: num(f) })}
            </button>
          )
        })}
      </div>
      <p data-testid="relief-hint" className="ml-11 text-[11px] leading-tight text-text-muted">
        {isExaggerated(relief) ? t('layers.reliefHintExaggerated', { factor: num(relief) }) : t('layers.reliefHintTrue')}
      </p>
    </div>
  )
}

function ColPinsRow() {
  const { t } = useTranslation()
  const mode = useRouteStore((s) => s.colPinsMode)
  const setMode = useRouteStore((s) => s.setColPinsMode)
  const label = t('layers.cols')
  return (
    <div data-testid="col-pins-row" className="px-1.5 py-1 flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <span className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center ${mode === 'off' ? 'bg-bg-main text-text-muted' : 'bg-accent-soft text-accent'}`} aria-hidden="true">
          <Mountain size={17} />
        </span>
        <span className="flex-1 min-w-0">
          <span id="col-pins-label" className="block text-[13px] font-medium text-text-main">{label}</span>
          <span data-testid="col-pins-hint" className="block text-[11px] leading-tight text-text-muted">{t(`layers.colPinsHint.${mode}`)}</span>
        </span>
      </div>
      <div role="group" aria-labelledby="col-pins-label" className="ml-11 grid grid-cols-3 gap-1">
        {COL_PINS_MODES.map((m) => {
          const active = mode === m
          return (
            <button
              key={m}
              type="button"
              data-testid={`col-pins-${m}`}
              aria-pressed={active}
              onClick={() => setMode(m)}
              className={`min-h-11 sm:min-h-9 px-2 rounded-control border text-[12.5px] font-semibold transition-colors ${active ? chipActive : chipIdle}`}
            >
              {t(`layers.colPins.${m}`)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Icon over a short label: the three tools fit one row, each a 44 px+ target */
function ToolButton({ icon, label, title, disabled, onClick }: {
  icon: ReactNode
  label: string
  title?: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={title ?? label}
      className="min-h-14 px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 rounded-control border border-border bg-bg-main text-[11.5px] font-semibold leading-tight text-text-main hover:border-accent/50 hover:text-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-border disabled:hover:text-text-main"
    >
      {icon}
      <span className="max-w-full truncate">{label}</span>
    </button>
  )
}
