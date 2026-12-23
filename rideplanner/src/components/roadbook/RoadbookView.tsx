import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteName } from '../../hooks/use-route-name'
import { ArrowLeft, ClipboardCopy, Printer, Users } from 'lucide-react'
import { TEAM_NAME_MAX, useTeamName } from '../../hooks/use-team-name'
import { useTeamMode } from '../../hooks/use-team-mode'
import type { POI, SurfaceType } from '../../types'
import { useRouteStore, selectRoadStats, selectRouteStats, selectSurface } from '../../store/route-store'
import { useRoadbookEta } from '../../hooks/use-roadbook-eta'
import { useRouteQuality } from '../../hooks/use-route-quality'
import { SURFACE_TYPES, hasUsefulSurface, sliceSurface, unpavedKm } from '../../lib/surface'
import { crosswindFact, mainRoadsFact, surfaceFact, waterFact, type SheetBounds, type SheetFacts } from '../../lib/stage-facts'
import { legCrosswind } from '../../lib/final-card'
import { hasForecast } from '../../services/wind'
import { StageFactsLine } from './StageFactsLine'
import { formatStretch, unpavedVerdict } from '../../lib/unpaved-stretch'
import { GAIN_DEAD_BAND_M } from '../../lib/elevation-gain'
import { changeDeparture } from '../../hooks/use-ride-times'
import { DeparturePopover } from '../map/DepartureStat'
import { useRefillGaps } from '../../hooks/use-refill-gaps'
import { closeRoadbook, setRoadbookStage, useFinalCardOnly, useRoadbookOpen, useRoadbookRoad, useRoadbookStage } from '../../hooks/use-roadbook'
import { useRaceRoad } from '../../hooks/use-race-road'
import { RoadFeaturesSheet } from './RoadFeaturesSheet'
import { useStages } from '../../hooks/use-stages'
import { packStageOf, useTeamPackStore } from '../../store/team-pack-store'
import { clockValue, isClockValue, sliceProfile, type StageLeg } from '../../lib/stages'
import { roadbookClimbLine, useRouteClimbs } from '../../hooks/use-climb-names'
import { climbMax500 } from '../../lib/climb-time'
import { ClimbSideLine } from '../map/ClimbSideLine'
import { isRouteNote } from '../../lib/route-notes'
import { readCarNote } from '../../lib/staff-notes'
import { findRefillPasses, isAlwaysOpen, refillGapThreshold, type RefillGap } from '../../lib/refill-gaps'
import { fitRefillPasses, refillPlanFromPasses } from '../../lib/refill-export'
import { formatClock, formatPrintClock, formatPrintDayClock } from '../../lib/ride-eta'
import { useReconPackStore } from '../../store/recon-pack-store'
import { useRefillPrefs } from '../../store/refill-prefs-store'
import { presetLabel } from '../../lib/preset-label'
import {
  buildTimeline,
  capRows,
  formatElapsed,
  MAX_NOTE_ROWS,
  MAX_REFILL_ROWS,
  pickClimbs,
  sheetFigures,
  timelineStepKm,
} from '../../lib/roadbook'
import { NOTE_CATEGORIES, POI_CATEGORIES } from '../../config/constants'
import { RoadbookMap } from './RoadbookMap'
import { RoadbookProfile } from './RoadbookProfile'
import { RoadbookDescentRow } from './RoadbookDescentRow'
import { descentsAfterClimbs, descentsFor, profileDensity } from '../../lib/descents'
import { SoigneurLine, SoigneurShiftChip } from './SoigneurLine'
import { FinalCardBlock } from './FinalCardBlock'
import { PackCoverSheet } from './PackCoverSheet'
import { StaffSheet } from './StaffSheet'
import { NoStartChip } from './NoStartChip'
import { useFinalCard } from '../../hooks/use-final-card'
import { sheetFinalCard } from '../../lib/final-card'
import { hasGainData } from '../../lib/target-check'
import { noElevationText } from '../../lib/import-elevation'
import { useSoigneurWindows } from '../../hooks/use-soigneur'
import { isSoigneurNote, soigneurWindowText } from '../../lib/soigneur'
import { PRINT, SURFACE_COLORS, SURFACE_PATTERNS } from '../../config/palette'
import { useForecast, useNow } from '../../hooks/use-forecast'
import { ForecastStamp } from './ForecastStamp'
import { MeetingPoint, MeetingQr } from './MeetingPoint'
import { forecastText, forecastWindow } from '../../lib/forecast'

/** Printable area of A4 portrait with the 8 mm margins set below, in mm */
const PAGE_WIDTH_MM = 194
const PAGE_HEIGHT_MM = 280
const PX_PER_MM = 96 / 25.4

const km1 = (m: number) => (m / 1000).toFixed(1)
/** Crosswind sectors listed on the whole-route sheet before "+N more" */
const MAX_CROSSWIND_ROWS = 12

/** Full-screen print view of the current route, opened with `?print=roadbook` */
export function RoadbookView() {
  const open = useRoadbookOpen()
  // A pack page (cover, staff sheet) belongs to the roadbook it opened with: closed, the next
  // roadbook is a stage sheet again
  useEffect(() => {
    if (!open && useTeamPackStore.getState().packSheet !== null) useTeamPackStore.getState().setPackSheet(null)
  }, [open])
  if (!open) return null
  return <RoadbookScreen />
}

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function RoadbookScreen() {
  const { t } = useTranslation()
  const elevationData = useRouteStore((s) => s.elevationData)
  const addToast = useRouteStore((s) => s.addToast)
  const setStages = useRouteStore((s) => s.setStages)
  const { departure } = useRoadbookEta()
  const { splits, legs } = useStages()
  const stage = useRoadbookStage()
  // `&only=final10`: the final-10 km card alone, always the whole route's finish
  const cardOnly = useFinalCardOnly()
  // A race line's road features page after the sheet (Export and share's toggle, `&road=1`)
  const roadOn = useRoadbookRoad()
  const race = useRaceRoad()
  // `?stage=n` of a route without that many days (or none) falls back to the whole route
  const leg = !cardOnly && stage !== null && stage <= legs.length ? legs[stage - 1] : null
  const name = useRouteName()
  const hasRoute = elevationData.length >= 2
  const dayLabel = leg ? t('roadbook.dayOf', { n: leg.index + 1, total: legs.length }) : null
  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  const [teamName, setTeamName] = useTeamName(savedRouteId)
  // A team tool: solo riders get the plain title (a name they can't see isn't printed either)
  const teamMode = useTeamMode()
  // A Team pack row: "Stage 2 of 5" on its cover, in the pack order
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const packRows = useTeamPackStore((s) => s.rows)
  const packShown = useTeamPackStore((s) => s.shown)
  const packStage = packStageOf({ rows: packRows, shown: packShown }, routeCoords)
  const packLabel = packStage ? t('roadbook.packStage', { n: packStage.n, total: packStage.total }) : null
  // A recon pack run: the sheet is titled with the stage's file name ("Save as PDF" offers it)
  // and headed "Stage 3 · Col du Glandon"
  const recon = useReconPackStore((s) => s.print)
  const reconSheet = recon && !cardOnly ? recon : null
  const part = dayLabel ?? packLabel
  // The pack's own pages, instead of a stage sheet: Print all's stage list (cover) and the
  // staff sheet (also opened on its own from /team)
  const packSheet = useTeamPackStore((s) => s.packSheet)
  const coverRows = packSheet !== null && !cardOnly && packRows && packRows.length > 0 ? packRows : null
  const team = teamMode ? teamName.trim() : ''
  const printTitle = coverRows
    ? `${t('roadbook.title')} - ${packSheet === 'staff' ? t('staffSheet.title') : t('packCover.title')} - ${team || t('teamPack.title')}`
    : reconSheet
      ? reconSheet.title
      : `${cardOnly ? t('finalCard.title') : t('roadbook.title')} - ${part ? `${part} - ` : ''}${name}`
  // The route controls (day, departure, team name) belong to a stage sheet, not the cover
  const controls = hasRoute && !coverRows
  // A sheet to name the PDF after: the route, or the cover (it needs no profile on the map)
  const titled = hasRoute || coverRows !== null

  // Escape closes; the tab title becomes the default PDF file name
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRoadbook() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (!titled) return
    const previous = document.title
    document.title = printTitle
    return () => { document.title = previous }
  }, [titled, printTitle])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('roadbook.title')}
      data-route-name={name}
      data-cover={coverRows && packSheet === 'cover' ? 'true' : undefined}
      data-staff={coverRows && packSheet === 'staff' ? 'true' : undefined}
      data-print-title={titled ? printTitle : undefined}
      className="fixed inset-0 z-[1000] overflow-auto bg-ink/25 text-ink print:static print:overflow-visible print:bg-paper"
    >
      {/* Only applies while the roadbook is mounted: A4 page, and no app background
          behind the sheet when "Background graphics" is on */}
      <style>{'@page { size: A4 portrait; margin: 8mm; } @media print { html, body { background: var(--color-paper) !important; } }'}</style>

      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 px-3 py-2 bg-paper border-b border-ink/25 shadow-sm print:hidden">
        <button
          type="button"
          onClick={closeRoadbook}
          className="min-h-11 sm:min-h-9 px-3 flex items-center gap-1.5 rounded-lg border border-ink/25 text-[13px] font-medium hover:bg-ink/5"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {t('roadbook.back')}
        </button>
        {controls && !cardOnly && legs.length > 0 && (
          <label className="flex items-center gap-2 text-[13px]">
            <span className="text-ink/70">{t('stages.sheet')}</span>
            <select
              data-testid="roadbook-stage"
              value={leg ? leg.index + 1 : 0}
              onChange={(e) => setRoadbookStage(Number(e.target.value) || null)}
              className="min-h-11 sm:min-h-9 px-2 rounded-lg border border-ink/25 bg-paper text-[13px]"
            >
              <option value={0}>{t('stages.wholeRoute')}</option>
              {legs.map((l) => (
                <option key={l.index} value={l.index + 1}>
                  {t('roadbook.dayOf', { n: l.index + 1, total: legs.length })}{l.toName ? `, ${l.toName}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {controls && leg && leg.startSplitIndex !== null && (
          // Day 2+: its own start time (the date follows day 1)
          <label className="flex items-center gap-2 text-[13px]">
            <span className="text-ink/70">{t('roadbook.departure')}</span>
            <input
              type="time"
              value={clockValue(leg.departure)}
              onChange={(e) => {
                const index = leg.startSplitIndex
                if (index === null || !isClockValue(e.target.value)) return
                setStages(splits.map((s, i) => (i === index ? { ...s, departure: e.target.value } : s)))
              }}
              className="min-h-11 sm:min-h-9 px-2 rounded-lg border border-ink/25 bg-paper text-[13px]"
            />
          </label>
        )}
        {controls && (!leg || leg.startSplitIndex === null) && (
          <label className="flex items-center gap-2 text-[13px]">
            <span className="text-ink/70">{t('roadbook.departure')}</span>
            <input
              type="datetime-local"
              value={toLocalDatetimeValue(departure)}
              onChange={(e) => {
                const next = new Date(e.target.value)
                // Same path as the ride-time picker: the wind forecast follows the new hour
                if (!isNaN(next.getTime())) changeDeparture(next, () => addToast(t('wind.error'), 'error'))
              }}
              className="min-h-11 sm:min-h-9 px-2 rounded-lg border border-ink/25 bg-paper text-[13px]"
            />
          </label>
        )}
        {controls && teamMode && !cardOnly && (
          // Printed in the header when filled. Kept on this device, per route
          <label className="flex items-center gap-2 text-[13px]">
            <Users size={15} className="text-ink/70" aria-hidden="true" />
            <span className="sr-only">{t('roadbook.teamLabel')}</span>
            <input
              type="text"
              data-testid="roadbook-team"
              value={teamName}
              maxLength={TEAM_NAME_MAX}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder={t('roadbook.teamPlaceholder')}
              title={t('roadbook.teamHint')}
              className="min-h-11 sm:min-h-9 w-44 px-2 rounded-lg border border-ink/25 bg-paper text-[13px] placeholder:text-ink/55"
            />
          </label>
        )}
        <span className="hidden lg:block text-[12px] text-ink/65 ml-auto">{t('roadbook.printHint')}</span>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!hasRoute && !coverRows}
          className="min-h-11 sm:min-h-9 px-3.5 flex items-center gap-1.5 rounded-lg bg-accent text-accent-foreground text-[13px] font-bold hover:bg-accent-hover disabled:opacity-50 max-lg:ml-auto"
        >
          <Printer size={15} aria-hidden="true" />
          {t('roadbook.print')}
        </button>
      </div>

      <div className="p-4 print:p-0 flex justify-center-safe">
        {hasRoute || coverRows
          ? (
            // The paper margin is screen only: the sheet inside is the printable width
            <div className="shrink-0 bg-paper p-[6mm] shadow-xl print:p-0 print:shadow-none">
              {coverRows
                ? packSheet === 'staff' ? <StaffSheet rows={coverRows} team={team} /> : <PackCoverSheet rows={coverRows} team={team} />
                : cardOnly
                  ? <FinalCardSheet name={name} />
                  : (
                    <>
                      <RoadbookSheet name={name} leg={leg} days={legs.length} team={team} packLabel={packLabel} reconHeader={reconSheet?.header ?? null} />
                      {roadOn && race && !leg && <RoadFeaturesSheet race={race} />}
                    </>
                  )}
            </div>
          )
          : <p className="mt-16 text-[14px] text-ink/75" role="status">{t('roadbook.loading')}</p>}
      </div>
    </div>
  )
}

/**
 * The printed sheet, for the whole route or one day (`leg`). A day's sheet is the same
 * sheet on a slice of the profile, re-based to day km, with times from the day's departure
 */
function RoadbookSheet({ name, leg, days, team, packLabel, reconHeader }: { name: string; leg: StageLeg | null; days: number; team: string; packLabel: string | null; reconHeader: string | null }) {
  const { t, i18n } = useTranslation()
  const routeProfile = useRouteStore((s) => s.elevationData)
  const isHotDay = useRouteStore((s) => s.isHotDay)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const pois = useRouteStore((s) => s.pois)
  const routeStats = useRouteStore(selectRouteStats)
  const eta = useRoadbookEta()
  const addToast = useRouteStore((s) => s.addToast)
  const { hoursAt, withWind, ftpWkg, weightKg } = eta
  const preset = presetLabel(t, eta.effort, eta.position)
  const { etaOnLeg } = useStages()
  const { refill } = useRefillGaps()
  const quality = useRouteQuality()
  const roadStats = useRouteStore(selectRoadStats)
  const roadClasses = useRouteStore((s) => (s.routeData?.elevationData === s.elevationData ? s.routeData?.roadClasses : null))
  const windData = useRouteStore((s) => s.windData)
  const routeSurface = useRouteStore(selectSurface)
  // Still reading the tiles for this profile (no BRouter way tags): Print all waits for it
  const surfaceLoading = useRouteStore((s) => {
    const hasRouted = !!s.routeData?.surface?.length && s.routeData.elevationData === s.elevationData
    return s.elevationData.length >= 2 && !hasRouted && s.tileSurface?.for !== s.elevationData
  })
  // Temperature and rain at each ETA (Open-Meteo, raw): a second line under the time, never a
  // column of its own (it squeezed the map). Nothing at all without a start time
  const forecast = useForecast()
  const forecastOn = forecast.status !== 'none'
  // The clock for the 7-day forecast window, ticking once a minute
  const now = useNow()
  const offset = leg?.startM ?? 0
  const end = leg?.endM ?? Infinity
  const isLastDay = leg !== null && leg.index === days - 1
  // Keyed on the bounds, not the leg object: a new departure rebuilds the legs, and a new
  // slice would re-render the map snapshot for nothing
  const sliceStart = leg ? leg.startM : null
  const sliceEnd = leg ? leg.endM : null
  const elevationData = useMemo(
    () => (sliceStart !== null && sliceEnd !== null ? sliceProfile(routeProfile, sliceStart, sliceEnd) : routeProfile),
    [sliceStart, sliceEnd, routeProfile],
  )
  const routeEtaAt = eta.etaAt
  const etaAt = useCallback(
    (distance: number) => (leg ? etaOnLeg(leg, offset + distance) : routeEtaAt(distance)),
    [leg, offset, etaOnLeg, routeEtaAt],
  )
  const departure = leg ? leg.departure : eta.departure
  // "(assumed)": nobody picked this time, neither for the trip nor for this day
  const isDefaultDeparture = eta.isDefaultDeparture && !leg?.hasOwnDeparture
  // A Team pack stage with no start (none typed, none usable in its file): its sheet says
  // "No start set" and prints "—" for every clock, never the assumed 08:00. Durations stay
  const noStart = packLabel !== null && isDefaultDeparture
  const clockBlank = noStart ? '—' : '–'
  const stats = sheetFigures(leg, routeStats)
  // "(edited)": a /team row whose start was typed over the file's, while this sheet departs
  // at it. A stage with no usable start prints "—" and never "(edited)"
  const routeCoords = useRouteStore((s) => s.routeCoords)
  const editedStart = useTeamPackStore((s) => {
    if (leg || !s.shown || s.shown.coordinates !== routeCoords) return null
    const row = s.rows?.find((r) => r.id === s.shown?.id)
    return typeof row?.startOverride === 'number' ? row.startOverride : null
  })
  const isEditedDeparture = !noStart && editedStart !== null && departure.getTime() === editedStart
  // The /team row's car note, while this sheet shows that row's line: the note alone ("Car: …").
  // No car route is computed, so none is ever drawn or timed. No note: nothing printed
  const carNote = useTeamPackStore((s) => {
    if (leg || !s.shown || s.shown.coordinates !== routeCoords) return null
    return readCarNote(s.rows?.find((r) => r.id === s.shown?.id)?.carNote) ?? null
  })

  const total = stats.distance
  const kmStep = timelineStepKm(total)
  const { climbs: routeClimbs, names: climbNames, via: climbVia } = useRouteClimbs(elevationData)
  const climbs = useMemo(() => pickClimbs(routeClimbs), [routeClimbs])
  // The descent after each climb, on this sheet's profile (a day's slice on a stage sheet)
  const sheetDescents = useMemo(
    () => (profileDensity(elevationData) === 'ok' ? descentsFor(elevationData) : []),
    [elevationData],
  )
  const descentAfter = useMemo(() => descentsAfterClimbs(routeClimbs, sheetDescents), [routeClimbs, sheetDescents])
  // A day's sheet gets the day's stretch of the surface, in day km. Under 20% tagged there
  // is no band or legend, but the facts line says "Surface: mostly not tagged"
  const sheetSurface = useMemo(() => {
    if (!routeSurface || sliceStart === null || sliceEnd === null) return routeSurface
    return sliceSurface(routeSurface, sliceStart, sliceEnd)
  }, [routeSurface, sliceStart, sliceEnd])
  const surface = hasUsefulSurface(sheetSurface) ? sheetSurface : null
  // The facts line's bounds: null for the whole route, the day's metres otherwise
  const bounds: SheetBounds | null = useMemo(
    () => (sliceStart !== null && sliceEnd !== null ? { startM: sliceStart, endM: sliceEnd, last: isLastDay } : null),
    [sliceStart, sliceEnd, isLastDay],
  )
  // A fresh forecast's crosswind (route km), cut to the day on a day's sheet
  const routeSectors = eta.withWind ? eta.crosswindSectors : null
  const crosswindSectors = useMemo(
    () => (routeSectors && bounds ? legCrosswind(routeSectors, bounds) ?? [] : routeSectors ?? []),
    [routeSectors, bounds],
  )
  // "Unpaved 12 % · longest 9.4 km (km 62–71)", or why the longest can't be named (under
  // 70% known). None on an all-paved sheet: the surface legend already says Paved
  const unpavedLine = useMemo(() => {
    if (!surface) return null
    const verdict = unpavedVerdict(surface)
    const { pct } = unpavedKm(surface)
    if (verdict.state === 'unknown') return t('surface.roadbookUnknown', { pct, known: Math.round(verdict.knownShare * 100) })
    return verdict.stretch ? t('surface.roadbookLine', { pct, ...formatStretch(verdict.stretch) }) : null
  }, [surface, t])
  // A file without altitude: a flat 0 m line is missing data, not a flat route. The sheet
  // still prints (times, notes, refills), with the profile's empty state and no final card
  const hasElevation = useMemo(() => hasGainData(routeProfile), [routeProfile])
  // Why it has none (a file without heights, a failed lookup), while the profile is that line's
  const elevationMissing = useRouteStore((s) => (s.routeData?.elevationData === s.elevationData ? s.routeData?.elevationMissing : undefined))
  const noElevationCopy = noElevationText(elevationMissing, { print: true })
  // The final-10 km card of this sheet's finish: the route's, or the day's own (its last
  // climb, descent and km-to-go gradients from the day's finish). Wind only from a fresh
  // forecast (the route's, timed from day 1, like the footer says)
  const routeCrosswind = eta.withWind ? eta.crosswindSectors : null
  const finalCard = useMemo(
    () => (hasElevation
      ? sheetFinalCard({
          data: elevationData,
          climbs: routeClimbs,
          descents: sheetDescents,
          surface,
          crosswind: routeCrosswind,
          leg: sliceStart !== null && sliceEnd !== null ? { startM: sliceStart, endM: sliceEnd } : null,
          everyPage: packLabel !== null,
          names: climbNames,
        })
      : null),
    [hasElevation, elevationData, routeClimbs, sheetDescents, surface, routeCrosswind, sliceStart, sliceEnd, packLabel, climbNames],
  )
  const surfaceTypes = useMemo(
    () => (surface ? SURFACE_TYPES.filter((type) => surface.some((s) => s.surface === type)) : []),
    [surface],
  )
  const notes = useMemo(
    () => (selectedPois ?? [])
      .filter(isRouteNote)
      .filter((n) => inRange(n.distanceAlongRoute, offset, end, isLastDay))
      .map((n) => (offset ? { ...n, distanceAlongRoute: n.distanceAlongRoute - offset } : n))
      .sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute),
    [selectedPois, offset, end, isLastDay],
  )
  // At most 16 rows of binary searches: cheap enough to rebuild on each render
  const timeline = buildTimeline(elevationData, etaAt, departure, kmStep)
  const arrival = etaAt(total)
  const ridingSeconds = arrival ? (arrival.getTime() - departure.getTime()) / 1000 : null

  const refillReady = refill.status === 'ready'
  const foodStops = useRefillPrefs((s) => s.foodStops)
  // A day keeps the gaps that overlap it, cut at its ends, in day km
  const gaps: RefillGap[] = useMemo(() => {
    if (refill.status !== 'ready') return []
    if (!leg) return refill.gaps
    return refill.gaps
      .filter((g) => g.endDist > leg.startM && g.startDist < leg.endM)
      .map((g) => {
        const startDist = Math.max(g.startDist, leg.startM) - leg.startM
        const endDist = Math.min(g.endDist, leg.endM) - leg.startM
        return { startDist, endDist, length: endDist - startDist }
      })
  }, [refill, leg])
  // The facts line: each a figure measured on this sheet's stretch, or why there is none
  const facts: SheetFacts = useMemo(() => {
    const fetchedAt = windData && windData.length > 0 && windData.every(hasForecast)
      ? Math.min(...windData.map((p) => p.forecast.fetchedAt))
      : null
    return {
      water: waterFact(refill.status === 'ready' ? refill : null, bounds),
      surface: surfaceFact(routeSurface, bounds),
      surfaceLoading,
      mainRoads: mainRoadsFact({
        roadStats: quality.mainRoads ? roadStats : null,
        roadClasses,
        missing: quality.mainRoadsMissing,
      }, bounds),
      crosswind: crosswindFact({
        sectors: routeSectors,
        fetchedAt,
        // The forecast rule: nothing past the 7-day window, whatever the wind layer holds
        beyondWindow: forecastWindow(departure, now) === 'closed',
        stale: eta.windStale,
      }, bounds),
    }
  }, [refill, bounds, routeSurface, surfaceLoading, quality.mainRoads, quality.mainRoadsMissing, roadStats, roadClasses, routeSectors, windData, departure, now, eta.windStale])
  // The header stamp already prints the forecast's fetch time: the facts line doesn't repeat it
  const stampClock = forecast.status === 'ready' && forecast.fetchedAt !== null ? formatPrintClock(new Date(forecast.fetchedAt)) : null
  // The same stretch as the facts line, with its km range (a day's own start and end count)
  const longest = facts.water.state === 'measured' ? facts.water.longest : null
  // The refills the gaps count (refill-export fitRefillPasses: the water for the FIT, cafés
  // and shops with Food stops on): a water row never sits inside a "no refill" stretch
  const passes = useMemo(() => {
    if (!refillReady) return []
    const all = findRefillPasses(routeProfile, pois)
    const selected = selectedPois ?? []
    const total = routeProfile.length > 0 ? routeProfile[routeProfile.length - 1].distance : 0
    const plan = refillPlanFromPasses(all, selected, { food: foodStops, threshold: refillGapThreshold(isHotDay), total })
    return fitRefillPasses(all, plan, selected, { food: foodStops })
      .filter((p) => inRange(p.distance, offset, end, isLastDay))
      .map((p) => (offset ? { ...p, distance: p.distance - offset } : p))
  }, [refillReady, routeProfile, pois, selectedPois, foodStops, isHotDay, offset, end, isLastDay])

  // Scale the sheet down in print if a long day still overflows one page
  const sheetRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  useLayoutEffect(() => {
    const el = sheetRef.current
    if (!el) return
    const measure = () => {
      const height = el.offsetHeight
      const max = PAGE_HEIGHT_MM * PX_PER_MM
      setFit(height > max ? Math.floor((max / height) * 1000) / 1000 : 1)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const noteRows = capRows(notes, MAX_NOTE_ROWS)
  // Soigneur window on feed and meeting notes, in route km (a day's notes are re-based)
  const soigneur = useSoigneurWindows()
  const [startAnchor, setStartAnchor] = useState<DOMRect | null>(null)
  const closeStart = useCallback(() => setStartAnchor(null), [])
  const soigneurNotes = notes.filter(isSoigneurNote)
  const tripDeparture = eta.departure
  const copySoigneur = async () => {
    const rows = soigneurNotes.flatMap((n) => {
      const w = soigneur.windowAt(n.distanceAlongRoute + offset)
      return w ? [t('soigneur.copyRow', { km: km1(n.distanceAlongRoute), note: n.note || n.name, window: soigneurWindowText(t, w) })] : []
    })
    const start = soigneur.startAt(offset)
    if (rows.length === 0 || !start) return
    const text = [
      t('soigneur.copyTitle', { name: leg ? `${name}, ${t('roadbook.dayOf', { n: leg.index + 1, total: days })}` : name }),
      t('soigneur.copyHead', { time: formatClock(start), min: soigneur.margin }),
      ...rows,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      addToast(t('soigneur.copied'), 'success')
    } catch {
      addToast(t('soigneur.copyError'), 'error')
    }
  }
  const noteType = (poi: POI) => NOTE_CATEGORIES.includes(poi.category)
    ? t(`notes.types.${poi.category}`)
    : POI_CATEGORIES[poi.category]?.name ?? poi.category
  const printedOn = new Date().toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })

  const refillStatus = (poi: POI, eta: Date | null): { text: string; closed: boolean } => {
    if (isAlwaysOpen(poi)) return { text: t('roadbook.alwaysOpen'), closed: false }
    if (!eta) return { text: t('roadbook.unknown'), closed: false }
    const verdict = hoursAt(poi, eta)
    if (verdict.state === 'open') return { text: t('roadbook.open'), closed: false }
    if (verdict.state === 'closed') {
      const opens = verdict.opensAt
      // Same day: the time is enough. Otherwise say which day
      const time = opens && opens.toDateString() === eta.toDateString() ? formatPrintClock(opens) : opens ? formatPrintDayClock(opens, i18n.language) : null
      return { text: time ? t('roadbook.opens', { time }) : t('roadbook.closed'), closed: true }
    }
    return { text: t('roadbook.unknown'), closed: false }
  }

  // Refill passes and flagged gaps in route order, gaps as their own rows
  type RefillRow = { kind: 'refill'; distance: number; poi: POI } | { kind: 'gap'; distance: number; gap: RefillGap }
  const refillRows = capRows<RefillRow>(
    [
      ...passes.map((p) => ({ kind: 'refill' as const, distance: p.distance, poi: p.poi })),
      ...gaps.map((g) => ({ kind: 'gap' as const, distance: g.startDist + 0.5, gap: g })),
    ].sort((a, b) => a.distance - b.distance),
    MAX_REFILL_ROWS,
  )

  return (
    <div
      ref={sheetRef}
      data-testid="roadbook-sheet"
      style={{ '--fit': fit, width: `${PAGE_WIDTH_MM}mm` } as CSSProperties}
      className="bg-paper text-ink text-[8pt] leading-snug font-sans [print-color-adjust:exact] print:[zoom:var(--fit)]"
    >
      {/* Barlow Condensed for figures and headings, Geist for names and notes. No capitals:
          sentence case reads faster on a top tube and photocopies cleanly */}
      <header className="border-b-2 border-ink pb-1.5 mb-2">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <div data-testid="roadbook-eyebrow" className="text-[7.5pt] font-medium text-ink/80 truncate">
              {team ? t('roadbook.titleTeam', { team }) : t('roadbook.title')}
            </div>
            {packLabel && !reconHeader && (
              <div className="mt-0.5 flex items-center gap-2">
                <span data-testid="roadbook-pack-stage" className="font-display text-[10pt] font-semibold leading-none whitespace-nowrap">{packLabel}</span>
                {noStart && <NoStartChip label={t('roadbook.noStartSet')} />}
              </div>
            )}
            {noStart && reconHeader && <div className="mt-1"><NoStartChip label={t('roadbook.noStartSet')} /></div>}
            {reconHeader
              // A recon pack sheet: one heading, the stage and its name ("Stage 3 · Col du Glandon")
              ? <h1 data-testid="roadbook-recon-header" className="font-display leading-none truncate mt-0.5 text-[19pt] font-bold">{reconHeader}</h1>
              : (
                <h1 className="font-display leading-none truncate mt-0.5">
                  {leg && <span className="text-[19pt] font-bold mr-2">{t('roadbook.dayOf', { n: leg.index + 1, total: days })}</span>}
                  <span className={`text-[19pt] ${leg ? 'font-medium' : 'font-bold'}`}>{name}</span>
                </h1>
              )}
            {leg && (
              <div data-testid="roadbook-stage-range" className="mt-0.5 text-[7.5pt] truncate">
                {(leg.fromName || leg.toName) && <b>{leg.fromName ?? t('roadbook.start')} → {leg.toName ?? t('roadbook.finish')}, </b>}
                {t('stages.kmRange', { from: km1(leg.startM), to: km1(leg.endM) })}
              </div>
            )}
            {leg && (
              <div data-testid="roadbook-day-totals" className="text-[7.5pt] text-ink/85">
                {hasElevation
                  ? t('roadbook.dayTotals', { km: km1(leg.distance), gain: leg.gain, tripKm: km1(routeStats.distance), tripGain: routeStats.gain })
                  : t('roadbook.dayTotalsNoData', { km: km1(leg.distance), tripKm: km1(routeStats.distance) })}
              </div>
            )}
            {unpavedLine && <div data-testid="roadbook-unpaved" className="text-[7.5pt] text-ink/85 tabular-nums">{unpavedLine}</div>}
            {carNote && (
              <div data-testid="roadbook-car-note" className="mt-0.5 text-[8pt] break-words">
                <b className="font-display text-[9pt]">{t('roadbook.carNote')}</b>{' '}{carNote}
              </div>
            )}
          </div>
          <dl className="flex gap-4 shrink-0 text-right">
            <Stat label={leg ? t('roadbook.dayDistance') : t('roadbook.distance')} value={`${km1(total)} km`} />
            {/* No elevation data: "—", never a 0 m D+ (the app says "no data" too) */}
            <Stat testId="roadbook-gain" label={t('roadbook.gain')} value={hasElevation ? `${stats.gain} m` : '—'} />
            {ridingSeconds !== null && <Stat testId="roadbook-riding-time" label={t('roadbook.ridingTime')} value={formatElapsed(ridingSeconds)} note={preset} />}
            <Stat
              testId="roadbook-departure"
              label={t('roadbook.departure')}
              value={noStart ? '—' : formatPrintDayClock(departure, i18n.language)}
              note={isDefaultDeparture && !noStart ? t('roadbook.assumed') : isEditedDeparture ? t('roadbook.edited') : undefined}
            />
            {arrival && <Stat testId="roadbook-finish" label={t('roadbook.finish')} value={noStart ? '—' : formatPrintClock(arrival)} />}
          </dl>
        </div>
        {/* Its own line under the figures, in the header flow: the source and fetch time of
            the forecast beside the times it applies to */}
        <ForecastStamp status={forecast.status} fetchedAt={forecast.fetchedAt} stale={forecast.stale} onRefresh={forecast.refresh} className="mt-0.5 justify-end text-[7.5pt] text-ink/85" />
      </header>

      {/* minmax(0, …): the table's longest line can't widen its column and squeeze the map;
          in print the map keeps a 90 mm floor. 4:3 (map ~109 mm): room for the one-line forecast
          under each ETA and the column padding */}
      <div className="grid grid-cols-[minmax(0,4fr)_minmax(0,3fr)] print:grid-cols-[minmax(90mm,4fr)_minmax(0,3fr)] gap-3 items-start">
        <RoadbookMap elevationData={elevationData} climbs={climbs.all} notes={notes} kmStep={kmStep} />
        <Section title={t('roadbook.timeline')}>
          <Table
            testId="roadbook-timeline"
            head={[t('roadbook.col.km'), t('roadbook.col.elev'), t('roadbook.col.at'), t('roadbook.col.window'), t('roadbook.col.elapsed')]}
          >
            {timeline.map((row, i) => (
              <tr key={row.distance} className={i === 0 || i === timeline.length - 1 ? 'font-bold' : ''}>
                {/* "Start" and "Finish" alone: the header already gives the distance */}
                <Td num>{i === 0 ? t('roadbook.start') : i === timeline.length - 1 ? t('roadbook.finish') : Math.round(row.distance / 1000)}</Td>
                <Td num>{hasElevation ? `${row.elevation} m` : '–'}</Td>
                <Td num>
                  <Clock at={noStart ? null : row.eta} blank={clockBlank} />
                  {/* Under the ETA: the nearest sample's hour nearest that ETA. Nothing, never a
                      guess, when there is none (error, past the series) */}
                  {forecastOn && !noStart && <ForecastLine testId="roadbook-forecast" text={forecastText(t, forecast.at(offset + row.distance, row.eta))} />}
                </Td>
                {/* 24 h on paper: "09:11–09:14" stays on one line */}
                <Td num>{row.early && row.late && i > 0 && !noStart ? <span data-clock className="block whitespace-nowrap tabular-nums">{formatPrintClock(row.early)}–{formatPrintClock(row.late)}</span> : clockBlank}</Td>
                <Td num>{row.elapsed !== null ? formatElapsed(row.elapsed) : '–'}</Td>
              </tr>
            ))}
          </Table>
          <p data-testid="roadbook-window-note" className="mt-0.5 text-[6.5pt] text-ink/65">{t('roadbook.col.window')}: {t('roadbook.windowNote')}</p>
        </Section>
      </div>

      <Section
        title={t('roadbook.profile')}
        className="mt-2"
        aside={(
          <span className="flex items-center gap-3 font-sans text-[7pt] font-normal">
            <Legend pattern="hatch" label={t('roadbook.legendClimb')} />
            <Legend pattern="dots" label={t('roadbook.legendGap')} />
            <span className="flex items-center gap-1"><span className="px-1 bg-ink text-paper font-bold">N1</span>{t('roadbook.legendNote')}</span>
          </span>
        )}
      >
        {hasElevation
          ? <RoadbookProfile elevationData={elevationData} climbs={climbs.all} notes={notes} gaps={gaps} kmStep={kmStep} surface={surface} />
          : (
            <p data-testid="roadbook-no-elevation" className="py-3 text-center text-[9pt] italic border border-ink/40">
              {t(noElevationCopy.title)}{noElevationCopy.hint && <>. {t(noElevationCopy.hint)}</>}
            </p>
          )}
        {/* The band's legend; its shares are in the facts line under it */}
        {surface && (
          <p data-testid="roadbook-surface-legend" className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[7pt]">
            <b className="font-display text-[8.5pt]">{t('surface.title')}</b>
            {surfaceTypes.map((type) => <SurfaceLegend key={type} type={type} label={t(`surface.types.${type}`)} />)}
          </p>
        )}
        <StageFactsLine facts={facts} stampClock={stampClock} />
      </Section>

      {/* Each table keeps to its track (minmax(0,…): content never widens it) and to its fixed
          columns, so the climbs' ETA can't run over the water km. Climbs get 5/9: eight figure
          columns at their widest ("12.3 km", "1234 m") need about 390 px, water fits in 320 */}
      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-3 mt-2 items-start">
        <Section title={t('roadbook.climbs')}>
          {climbs.shown.length === 0
            ? <p>{t('roadbook.climbsNone')}</p>
            : (
              <Table
                testId="roadbook-climbs"
                head={['#', t('roadbook.col.km'), t('roadbook.col.length'), t('roadbook.col.gain'), t('roadbook.col.avg'), t('roadbook.col.max').replace(/ (?=\S+$)/, '\u00a0'), t('roadbook.col.top'), t('roadbook.col.at')]}
                cols={['', 'w-11', 'w-15', 'w-13', 'w-11', 'w-14', 'w-13', 'w-11']}
              >
                {climbs.shown.map((c) => {
                  const eta = etaAt(c.startDist)
                  const descent = descentAfter.get(c.peakIdx)
                  const name = climbNames.get(c.peakIdx)
                  const via = climbVia.get(c.peakIdx)
                  const max500 = climbMax500(elevationData, c, name)
                  const titled = !!name || !!via
                  return (
                    <Fragment key={c.number}>
                    <tr>
                      <Td num bold flush={titled}>C{c.number}</Td>
                      <Td num flush={titled}>{km1(c.startDist)}</Td>
                      <Td num flush={titled}>{km1(c.climbDist)} km</Td>
                      <Td num flush={titled}>{c.gain} m</Td>
                      <Td num flush={titled}>{c.avgGrad.toFixed(1)}%</Td>
                      {/* Precision rule: the steepest 500 m only (the column says so), "—" on climbs
                          too short for one. The climb card's figure (lib/climb-time climbMax500:
                          its listed side's when it rides one). The DEM caveat is the footnote */}
                      <Td num bold flush={titled}>{max500 ? `${max500.grade.toFixed(1)}%` : '—'}</Td>
                      <Td num flush={titled}>{c.peakElev} m</Td>
                      <Td num flush={titled}><Clock at={noStart ? null : eta} blank={clockBlank} /></Td>
                    </tr>
                    {/* A named col only ("C1" says enough for the others): its name and side on a
                        line of their own under the figures, so they never widen the # column. A
                        "via" col (passed on the way up) gets the line too, never a side */}
                    {titled && (
                      <tr>
                        <td colSpan={8} className="pb-[1px] pr-1.5 border-b border-ink/35">
                          <span data-testid="roadbook-climb-name" className="block font-sans whitespace-nowrap truncate">
                            {roadbookClimbLine(t, name, c.number, c.peakElev, via)}
                          </span>
                          <ClimbSideLine name={name} className="font-sans italic" />
                        </td>
                      </tr>
                    )}
                    {descent && <RoadbookDescentRow descent={descent} data={elevationData} colSpan={8} />}
                    </Fragment>
                  )
                })}
              </Table>
            )}
          {climbs.hidden > 0 && <p className="mt-0.5 italic">{t('roadbook.climbsHidden', { count: climbs.hidden })}</p>}
          {/* The method notes: gradients (with climbs), and the Gain rule, muted, always */}
          <p className="mt-0.5 italic">
            {climbs.shown.length > 0 && <><span data-testid="roadbook-grade-note">{t('roadbook.gradeNote')}</span>{' '}</>}
            <span data-testid="roadbook-gain-note" className="text-ink/70">{t('roadbook.gainNote', { band: GAIN_DEAD_BAND_M })}</span>
          </p>
        </Section>

        <Section title={t('roadbook.refills')}>
          {!refillReady && <p>{t('roadbook.refillsUnchecked')}</p>}
          {refillReady && refillRows.shown.length === 0 && <p>{t('roadbook.refillsNone')}</p>}
          {refillReady && refillRows.shown.length > 0 && (
            <Table
              testId="roadbook-refills"
              head={[t('roadbook.col.km'), t('roadbook.col.place'), t('roadbook.col.kind'), t('roadbook.col.at'), t('roadbook.col.hours')]}
              cols={['w-11', '', 'w-16', 'w-11', 'w-18']}
            >
              {refillRows.shown.map((row) => {
                if (row.kind === 'gap') {
                  return (
                    <tr key={`gap-${row.gap.startDist}`} className="font-bold">
                      <Td num>{km1(row.gap.startDist)}</Td>
                      <td colSpan={4} className="py-[1px] pr-1 border-b border-ink/35">
                        ▒ {t('roadbook.gapRow', { km: Math.round(row.gap.length / 1000) })} (→ km {km1(row.gap.endDist)})
                      </td>
                    </tr>
                  )
                }
                const eta = etaAt(row.distance)
                // No start: opening hours can't be read against a clock either
                const status = refillStatus(row.poi, noStart ? null : eta)
                return (
                  <tr key={`${row.poi.id}-${Math.round(row.distance)}`}>
                    <Td num>{km1(row.distance)}</Td>
                    <Td><span className="block truncate">{row.poi.name}</span></Td>
                    <Td><span className="capitalize">{t(`refill.missing.${row.poi.category}`, { defaultValue: row.poi.category })}</span></Td>
                    <Td num><Clock at={noStart ? null : eta} blank={clockBlank} /></Td>
                    <td className={`py-[1px] pr-1 border-b border-ink/35 ${status.closed ? 'font-bold' : ''}`}>
                      {status.closed ? `✕ ${status.text}` : status.text}
                    </td>
                  </tr>
                )
              })}
            </Table>
          )}
          {refillRows.hidden > 0 && <p className="mt-0.5 italic">{t('roadbook.moreRows', { count: refillRows.hidden })}</p>}
          {longest && (
            <p className="mt-1 font-bold">
              {t('roadbook.longest', { km: Math.round(longest.length / 1000), from: km1(longest.startDist), to: km1(longest.endDist) })}
            </p>
          )}
        </Section>
      </div>

      {crosswindSectors.length > 0 && (
        // The fresh forecast's sectors on this sheet (a day's in day km), like the facts line's km
        <Section title={t('routeStats.crosswind')} className="mt-2">
          <ul data-testid="roadbook-crosswind-sectors" className="flex flex-wrap gap-x-4 gap-y-0.5 tabular-nums">
            {crosswindSectors.slice(0, MAX_CROSSWIND_ROWS).map((s) => (
              <li key={s.fromKm} className="whitespace-nowrap">
                {t('routeStats.sector', { from: s.fromKm.toFixed(1), to: s.toKm.toFixed(1), side: t(`routeStats.echelon.${s.side}`) })}
              </li>
            ))}
            {crosswindSectors.length > MAX_CROSSWIND_ROWS && (
              <li className="italic">{t('routeStats.moreSectors', { count: crosswindSectors.length - MAX_CROSSWIND_ROWS })}</li>
            )}
          </ul>
          <p className="mt-0.5 italic">
            {[...new Set(crosswindSectors.map((s) => s.side))].map((side) => t(`routeStats.echelonHint.${side}`)).join('. ')}
          </p>
        </Section>
      )}

      {finalCard && (
        <Section title={t('finalCard.title')} className="mt-2">
          <FinalCardBlock card={finalCard} names={climbNames} size="sheet" windStale={eta.windStale} />
        </Section>
      )}

      <Section
        title={t('roadbook.notes')}
        className="mt-2"
        aside={soigneurNotes.length > 0 && soigneur.hasStart
          ? (
            <span className="flex items-center gap-1.5">
              <SoigneurShiftChip shift={soigneur.shift} />
              <button
                type="button"
                data-testid="soigneur-copy"
                onClick={() => void copySoigneur()}
                className="min-h-11 sm:min-h-7 px-2 flex items-center gap-1 rounded-lg border border-ink/25 font-sans text-[7.5pt] font-medium hover:bg-ink/5 print:hidden"
              >
                <ClipboardCopy size={12} aria-hidden="true" />
                {t('soigneur.copy')}
              </button>
            </span>
          )
          : undefined}
      >
        {notes.length === 0
          ? <p>{t('roadbook.notesNone')}</p>
          : (
            <Table testId="roadbook-notes" head={['#', t('roadbook.col.km'), t('roadbook.col.type'), t('roadbook.col.at'), t('roadbook.col.note')]}>
              {noteRows.shown.map((n, i) => {
                const eta = etaAt(n.distanceAlongRoute)
                return (
                  <tr key={n.id}>
                    <Td num bold>N{i + 1}</Td>
                    <Td num>{km1(n.distanceAlongRoute)}</Td>
                    <Td bold>{noteType(n)}</Td>
                    <Td num>
                      <Clock at={noStart ? null : eta} blank={clockBlank} />
                      {forecastOn && !noStart && <ForecastLine testId="roadbook-note-forecast" text={forecastText(t, forecast.at(n.distanceAlongRoute + offset, eta))} />}
                    </Td>
                    <td className="py-[1px] pr-1 border-b border-ink/35 w-full">
                      {/* Feed and meeting points: a 22 mm QR on paper (floats right of the note) */}
                      {isSoigneurNote(n) && <MeetingQr poi={n} />}
                      {n.note || n.name}
                      {isSoigneurNote(n) && (() => {
                        const routeM = n.distanceAlongRoute + offset
                        const start = soigneur.startAt(routeM)
                        return (
                          <SoigneurLine
                            window={soigneur.windowAt(routeM)}
                            start={start}
                            showDay={!!start && start.toDateString() !== tripDeparture.toDateString()}
                            margin={soigneur.margin}
                            readOnly={soigneur.readOnly}
                            onStart={(anchor) => setStartAnchor((a) => (a ? null : anchor))}
                          />
                        )
                      })()}
                      {isSoigneurNote(n) && <MeetingPoint poi={n} />}
                    </td>
                  </tr>
                )
              })}
            </Table>
          )}
        {noteRows.hidden > 0 && <p className="mt-0.5 italic">{t('roadbook.moreRows', { count: noteRows.hidden })}</p>}
        {/* The trip's departure picker, above the roadbook layer */}
        {startAnchor && <DeparturePopover anchor={startAnchor} trigger="[data-soigneur-start]" onClose={closeStart} layerClassName="z-[1010]" />}
      </Section>

      <footer className="mt-2 pt-1 border-t border-ink flex justify-between gap-4 text-[6.5pt] text-ink/85">
        <span>
          {t(withWind ? 'roadbook.footerWind' : 'roadbook.footer', { preset, ftp: ftpWkg, weight: weightKg })}
          {/* The forecast follows day 1's timing: later days only get it roughly */}
          {withWind && leg && leg.index > 0 && ` ${t('stages.windNote')}`}
          {forecast.status === 'ready' && forecast.fetchedAt !== null && (
            <span data-testid="roadbook-forecast-note"> {t('forecast.footnote', { time: formatPrintClock(new Date(forecast.fetchedAt)) })}</span>
          )}
        </span>
        <span className="shrink-0">{t('roadbook.printed', { date: printedOn })}</span>
      </footer>
    </div>
  )
}

/**
 * "Print final 10 km": the card alone, a quarter of an A4 page, big type, to cut out and tape
 * to the stem. The DEM caveat prints under it
 */
function FinalCardSheet({ name }: { name: string }) {
  const { t, i18n } = useTranslation()
  const eta = useRoadbookEta()
  const { card, names } = useFinalCard(eta.withWind ? eta.crosswindSectors : null)
  const total = useRouteStore(selectRouteStats).distance
  const printedOn = new Date().toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <div
      data-testid="final-card-sheet"
      className="w-[140mm] bg-paper text-ink font-sans border-2 border-ink p-[4mm] [print-color-adjust:exact] break-inside-avoid"
    >
      <header className="flex items-end justify-between gap-3 border-b-2 border-ink pb-1 mb-[2mm]">
        <h1 className="font-display text-[18pt] font-bold leading-none">{t('finalCard.title')}</h1>
        <span className="min-w-0 truncate text-[9pt]">{name} · {km1(total)} km</span>
      </header>
      {card
        ? <FinalCardBlock card={card} names={names} size="card" windStale={eta.windStale} />
        : <p className="text-[11pt]">{t('finalCard.tooShort')}</p>}
      <p data-testid="final-card-note" className="mt-[2mm] pt-1 border-t border-ink/60 text-[7pt] italic">
        {t('roadbook.gradeNote')} {t('roadbook.printed', { date: printedOn })}
      </p>
    </div>
  )
}

/** On a day's sheet: from its start up to its end (the last day includes the finish) */
function inRange(distance: number, start: number, end: number, includeEnd: boolean): boolean {
  return distance >= start && (distance < end || (includeEnd && distance <= end))
}

function Stat({ label, value, note, testId }: { label: string; value: string; note?: string; testId?: string }) {
  return (
    <div data-testid={testId}>
      <dt className="text-[7pt] font-medium text-ink/80">{label}</dt>
      <dd className="font-display text-[14pt] font-bold tabular-nums whitespace-nowrap leading-none mt-0.5">
        {value}
        {note && <span className="block mt-0.5 font-sans text-[6.5pt] font-normal italic leading-tight">({note})</span>}
      </dd>
    </div>
  )
}

function Section({ title, aside, className = '', children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`break-inside-avoid ${className}`}>
      <h2 className="flex items-center justify-between gap-2 font-display text-[11pt] font-bold leading-tight border-b border-ink mb-1">
        <span>{title}</span>
        {aside}
      </h2>
      {children}
    </section>
  )
}

/**
 * `cols`: fixed column widths (a width class, '' = takes the rest). The table then lays out
 * from them alone (table-fixed), never from its content, and headers may wrap
 */
function Table({ head, testId, cols, children }: { head: ReactNode[]; testId: string; cols?: string[]; children: ReactNode }) {
  return (
    <table data-testid={testId} className={`w-full border-collapse tabular-nums text-left ${cols ? 'table-fixed' : ''}`}>
      {cols && <colgroup>{cols.map((w, i) => <col key={i} className={w} />)}</colgroup>}
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} scope="col" className={`py-[1px] pr-1.5 text-[7pt] font-semibold text-ink/85 border-b border-ink align-bottom ${cols ? '' : 'whitespace-nowrap'}`}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}

/** A clock on paper: 24 h, one line, figures of equal width ("–" without a time) */
function Clock({ at, blank = '–' }: { at: Date | null; blank?: string }) {
  return at ? <span data-clock className="block whitespace-nowrap tabular-nums">{formatPrintClock(at)}</span> : <>{blank}</>
}

/**
 * A table cell. `num`: a figure, set in Barlow Condensed a notch larger than the names.
 * `flush`: no rule under it (a line of the same row follows)
 */
function Td({ bold = false, num = false, flush = false, children }: { bold?: boolean; num?: boolean; flush?: boolean; children: ReactNode }) {
  return <td className={`py-[1px] pr-1.5 whitespace-nowrap ${flush ? '' : 'border-b border-ink/35'} ${num ? 'font-display text-[9pt] leading-tight' : ''} ${bold ? 'font-bold' : ''}`}>{children}</td>
}

/**
 * The forecast's second line in an "At" cell: 6.5 pt sans under the time, on one line
 * ("14° · 10% rain", never broken before "rain"), nothing without a value
 */
function ForecastLine({ text, testId }: { text: string; testId: string }) {
  return text ? <span data-testid={testId} className="block font-sans text-[6.5pt] font-normal leading-tight whitespace-nowrap">{text}</span> : null
}

/** Swatch of the printed surface band: same fill and pattern as RoadbookProfile */
function SurfaceLegend({ type, label }: { type: SurfaceType; label: string }) {
  const pattern = SURFACE_PATTERNS[type]
  return (
    <span className="flex items-center gap-1">
      <svg width="14" height="8" aria-hidden="true">
        <rect x="0.5" y="0.5" width="13" height="7" fill={SURFACE_COLORS.light.fill[type]} stroke={PRINT.ink} strokeWidth="0.6" />
        {pattern === 'dots' && <g fill={PRINT.ink}>{[2.5, 6, 9.5].flatMap((cx) => [2.5, 5.5].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="0.7" />))}</g>}
        {pattern === 'checker' && <g fill={PRINT.ink} opacity="0.6">{[0, 5, 10].flatMap((cx) => [<rect key={`a${cx}`} x={cx + 0.5} y="0.5" width="2.5" height="3.5" />, <rect key={`b${cx}`} x={cx + 3} y="4" width="2.5" height="3.5" />])}</g>}
        {pattern === 'hatch' && <g stroke={PRINT.ink} strokeWidth="0.6" opacity="0.6">{[0, 4, 8, 12].map((cx) => <line key={cx} x1={cx - 3} y1="8" x2={cx + 5} y2="0" />)}</g>}
      </svg>
      {label}
    </span>
  )
}

function Legend({ pattern, label }: { pattern: 'hatch' | 'dots'; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <svg width="14" height="9" aria-hidden="true">
        {pattern === 'hatch'
          ? <g stroke={PRINT.ink} strokeWidth="1.2">{[0, 4, 8, 12, 16].map((x) => <line key={x} x1={x - 4} y1="9" x2={x + 5} y2="0" />)}</g>
          : <g fill={PRINT.ink}>{[2, 6, 10].flatMap((x) => [2.5, 6.5].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" />))}</g>}
        <rect x="0.5" y="0.5" width="13" height="8" fill="none" stroke={PRINT.ink} strokeWidth="0.6" />
      </svg>
      {label}
    </span>
  )
}
