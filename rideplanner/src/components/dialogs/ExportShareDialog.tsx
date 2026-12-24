import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Box, ChevronDown, Download, Droplet, Globe, Link2, Loader2, Lock, LogIn, Printer, Save, X } from 'lucide-react'
import { selectRouteStats, useRouteStore } from '../../store/route-store'
import { useRouteExport, type ExportFormat } from '../../hooks/use-route-export'
import { openFinalCard, openRoadbook } from '../../hooks/use-roadbook'
import { useStages } from '../../hooks/use-stages'
import { useDayFit } from '../../hooks/use-day-fit'
import { useRefillGaps } from '../../hooks/use-refill-gaps'
import { includeRefillsByDefault, refillPlanLines, shouldAutoCheckRefills } from '../../lib/refill-export'
import { useRefillPlan } from '../../hooks/use-refill-plan'
import { FoodStopsChip } from '../map/FoodStopsChip'
import { useRideTimes } from '../../hooks/use-ride-times'
import { useFinalSectors } from '../../hooks/use-final-sectors'
import { FinalSectorsToggle } from './FinalSectorsToggle'
import { DescentTopsToggle } from './DescentTopsToggle'
import { RoadFeaturesToggle } from './RoadFeaturesToggle'
import { useRaceRoad } from '../../hooks/use-race-road'
import { FIT_COURSE_POINT_BUDGET, readRoadFitChoice, roadFitPois, writeRoadFitChoice } from '../../lib/road-export'
import { ColsInFitRow } from './ColsInFitRow'
import { colSummitPois } from '../../lib/col-fit'
import { useDescents } from '../../hooks/use-descents'
import { descentTopPois } from '../../lib/descents'
import { defaultRaceDay, todayInputValue } from '../../lib/share-link-time'
import { useAuth } from '../../hooks/use-auth'
import { useVisualViewport } from '../../hooks/use-visual-viewport'
import { patchRoute, useRouteVisibility, visibilityOf, type Visibility } from '../../hooks/use-route-visibility'
import { apiClient } from '../../services/api-client'
import type { ExportShareTarget, POI } from '../../types'
import { ShareLinksList } from './ShareLinksList'
import { soigneurQuery } from '../../lib/soigneur'
import { useSoigneurMargin } from '../../hooks/use-soigneur'
import { SaveRouteDialog } from './SaveRouteDialog'
import { ReconPackRow } from '../ui/ReconPackRow'
import { useReconPack } from '../../hooks/use-recon-pack'
import { reconKey } from '../../lib/recon-pack'
import { useRouteName } from '../../hooks/use-route-name'
import { useLoginResume } from '../../hooks/use-login-resume'
import { useTeamMode } from '../../hooks/use-team-mode'
import { fitSummaryText } from '../../lib/fit-summary'
import { routeFitTotals } from '../../lib/course-coords'
import { flyLinkQuery } from '../../lib/fly-link'
import { useCheckStore } from '../../store/check-store'
import { checkFileStem, checkFitPois } from '../../lib/check-card'
import { raceFitStem, raceKeyOfFile, splitLineKey } from '../../lib/race-lines'
import { countRace } from '../../services/race-events'
import { useRouteClimbs } from '../../hooks/use-climb-names'
import { countCheck } from '../../services/check-events'
import { isExaggerated } from '../../lib/map-camera-state'

const VISIBILITY: { id: Visibility; icon: typeof Lock }[] = [
  { id: 'private', icon: Lock },
  { id: 'link', icon: Link2 },
  { id: 'public', icon: Globe },
]

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const NO_POIS: POI[] = []

/**
 * Mounted once (App). Opens on the store's `exportShare` target, and runs Save when the
 * rider asks to create links on an unsaved route, then comes back on Links
 */
export function ExportShareHost() {
  const target = useRouteStore((s) => s.exportShare)
  const close = useRouteStore((s) => s.closeExportShare)
  const openExportShare = useRouteStore((s) => s.openExportShare)
  const [saving, setSaving] = useState(false)
  // After Save: back on Links (asked from the links), or just closed (asked from Save)
  const [thenLinks, setThenLinks] = useState(true)
  // Share from the flight on an unsaved plan: back on Links after Save, the km still ticked
  const [thenFly, setThenFly] = useState<ExportShareTarget['fly']>(undefined)
  useLoginResume((resume) => { setThenLinks(resume === 'save-links'); setSaving(true) })

  return (
    <>
      {target && (
        <ExportShareDialog
          target={target}
          onClose={close}
          onSave={() => { close(); setThenLinks(true); setThenFly(target.fly); setSaving(true) }}
        />
      )}
      {saving && (
        <SaveRouteDialog
          onClose={() => {
            setSaving(false)
            if (thenLinks && useRouteStore.getState().savedRouteId) openExportShare({ section: 'links', fly: thenFly })
            setThenFly(undefined)
          }}
        />
      )}
    </>
  )
}

/** Arrow keys move between the rows of the export menu */
function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')]
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (items.length === 0) return
  e.preventDefault()
  const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
  items[next].focus()
}

function Group({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 id={id} className="text-label font-medium text-text-muted">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  )
}

interface DialogProps {
  target: ExportShareTarget
  onClose: () => void
  onSave: () => void
}

/**
 * One place to send a route anywhere: the bike computer (FIT first, then GPX), paper (the
 * roadbook, one day or all) and people (named links with Private / Link / Public). A
 * centred card on desktop, a bottom sheet on phones. Share opens it on Links
 */
function ExportShareDialog({ target, onClose, onSave }: DialogProps) {
  const { t, i18n } = useTranslation()
  const { isAuthenticated, loginTo } = useAuth()
  const dialogRef = useRef<HTMLDivElement>(null)
  const linksRef = useRef<HTMLElement>(null)
  const vv = useVisualViewport()

  const savedRouteId = useRouteStore((s) => s.savedRouteId)
  const userRoutes = useRouteStore((s) => s.userRoutes)
  const setUserRoutes = useRouteStore((s) => s.setUserRoutes)
  const addToast = useRouteStore((s) => s.addToast)
  const stats = useRouteStore(selectRouteStats)
  const { exportRoute, exporting, canExport } = useRouteExport()
  const { legs } = useStages()
  const [day, setDay] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const departureTime = useRouteStore((s) => s.departureTime)
  const elevationData = useRouteStore((s) => s.elevationData)
  const selectedPois = useRouteStore((s) => s.selectedPois)
  const plannerWaypoints = useRouteStore((s) => s.plannerWaypoints)
  const { refill, check: checkRefills, checking: checkingRefills } = useRefillGaps()
  // null = not touched: on for rides over four hours, as soon as the route has refills to add
  const [refillChoice, setRefillChoice] = useState<boolean | null>(null)

  // A saved route from My routes may not be the one on the map: then only Links apply
  const onMap = !target.routeId || target.routeId === savedRouteId
  const showFiles = onMap && canExport
  const routeId = target.routeId ?? savedRouteId
  const route = routeId ? userRoutes.find((r) => r.id === routeId) ?? null : null
  // The header adds the distance itself: a planned route's name without its km
  const routeName = useRouteName({ short: true })
  const name = target.routeName ?? route?.name ?? routeName
  const days = legs.length

  // Race day for a new link's default expiry: the plan's last day when the rider picked a
  // departure for the route on the map, else a week from today
  const lastDeparture = onMap && departureTime ? legs[legs.length - 1]?.departure ?? departureTime : null
  const raceDay = defaultRaceDay(lastDeparture)
  // A start picked for the route on the map travels with every copied link (t, e, m), so a
  // soigneur opening it sees the same feed windows on the roadbook
  const rideEffort = useRouteStore((s) => s.rideEffort)
  const { margin } = useSoigneurMargin()
  const timesQuery = onMap && departureTime ? soigneurQuery(departureTime, rideEffort, margin) : ''
  // Share from the flight: every copied link can open the 3D view at that km (ticked by default)
  const fly = onMap ? target.fly : undefined
  const [flyOn, setFlyOn] = useState(true)
  const linkQuery = timesQuery + (fly && flyOn ? flyLinkQuery(fly) : '')

  // Refills from the refill search for this line (after an edit they wait for the re-check)
  // Water clustered (2 km apart); cafés and shops (15 km apart) with "Food stops too". The same
  // plan as the refill popover and the phone Refills list, so the counts agree everywhere
  const refillsChecked = refill.status === 'ready'
  const plan = useRefillPlan(refillsChecked)
  const foodStops = plan.food
  const refillPois = plan.points
  const { totalSeconds } = useRideTimes()
  const dayFit = useDayFit(legs, totalSeconds)
  const recon = useReconPack('days', reconKey(dayFit.stems))
  // The checked file's course points and summit points travel through the single export.
  const session = useCheckStore(s => s.session)
  const coords = useRouteStore(s => s.routeCoords)
  const existing = useRouteStore(s => s.routeData?.existingCoursePoints)
  const checked = session?.coords === coords && onMap ? session : null
  const { climbs, names } = useRouteClimbs(elevationData)
  const includeRefills = refillsChecked && refillPois.length > 0 && (refillChoice ?? (!!checked || includeRefillsByDefault(totalSeconds)))
  // Long routes look for refills as the dialog opens, so the toggle is ready. Once per open:
  // a failed or throttled search is never retried by itself
  const autoChecked = useRef(false)
  useEffect(() => {
    if (!isAuthenticated || autoChecked.current || !showFiles || !shouldAutoCheckRefills(stats.distance, refill.status, checkingRefills)) return
    autoChecked.current = true
    void checkRefills()
  }, [isAuthenticated, showFiles, stats.distance, refill.status, checkingRefills, checkRefills])
  const refillExtras = includeRefills ? refillPois : NO_POIS
  // Final 20 km sectors: off until the rider asks, deduped against the POIs and refills
  const [sectorsOn, setSectorsOn] = useState(false)
  const sectors = useFinalSectors(selectedPois, refillExtras)
  // Descent tops: off until the rider asks (one "Desc 12k -7.1%" point per descent top)
  const [descentTopsOn, setDescentTopsOn] = useState(false)
  const { descents } = useDescents()
  const descentPois = useMemo(
    () => descentTopPois(elevationData, descents, selectedPois ?? []),
    [elevationData, descents, selectedPois],
  )
  // What goes into the file, counted from the course points themselves, beside what was found
  const refillHint: string[] = checkingRefills || (refill.status === 'stale' && refill.next === 'checking')
    ? [t('exportShare.refillsChecking')]
    : !refillsChecked
      ? [t('exportShare.refillsHint')]
      : refillPois.length === 0
        ? [foodStops ? t('exportShare.refillsNone') : t('refill.noWater')]
        : refillPlanLines(t, plan, foodStops, includeRefills)

  const { busyId, handleVisibility, confirmDialogs, confirming } = useRouteVisibility(() => setReloadKey((k) => k + 1))

  // Opened from the ride card before My routes ever loaded: fetch the list for the visibility
  const listTried = useRef(false)
  useEffect(() => {
    if (!routeId || route || listTried.current || !isAuthenticated) return
    listTried.current = true
    apiClient.listRoutes().then(setUserRoutes).catch(() => addToast(t('routes.loadError'), 'error'))
  }, [routeId, route, isAuthenticated, setUserRoutes, addToast, t])

  useEffect(() => {
    dialogRef.current?.focus()
    if (target.section !== 'links') return
    // After layout: the file rows above can still be growing in the first frame
    const id = requestAnimationFrame(() => linksRef.current?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(id)
  }, [target.section])

  useEffect(() => {
    // A confirm on top owns Escape
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !confirming) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, confirming])

  // A link made or copied for the checked route on the map is a shared check: counted once
  // per opening of the dialog, anonymously (the event name only)
  const sharedCounted = useRef(false)
  const onLinkShared = () => {
    if (sharedCounted.current) return
    const { session } = useCheckStore.getState()
    const s = useRouteStore.getState()
    // The sample ("Try a sample") has its own counter: the funnel counts riders' own files
    if (!session || session.shared || session.sample || session.coords !== s.routeCoords || routeId !== s.savedRouteId) return
    sharedCounted.current = true
    countCheck('check_shared')
  }

  // A race line's road features (council 22, RF2), from its landing file: off until asked. In
  // the FIT they only take the room the other points leave under the course point budget
  const race = useRaceRoad()
  // The rider's choice is kept on this device (Camille, RF2): off until asked once
  const [roadFitOn, setRoadFitOnState] = useState(readRoadFitChoice)
  const setRoadFitOn = (on: boolean) => { setRoadFitOnState(on); writeRoadFitChoice(on) }
  const [roadbookRoadOn, setRoadbookRoadOn] = useState(false)

  // What the toggles below add next to the selected POIs, for the whole route or per day
  const baseExtras = [
    ...refillExtras,
    ...(checked ? checkFitPois(elevationData, climbs, names, existing ?? [], [...(selectedPois ?? []), ...refillExtras]) : []),
    ...(sectorsOn && sectors.available ? sectors.pois : NO_POIS),
    ...(descentTopsOn ? descentPois : NO_POIS),
  ]
  const baseChosen = [...(selectedPois ?? []), ...baseExtras]
  const roadFit = race ? roadFitPois(race.road, baseChosen.length + colSummitPois(elevationData, plannerWaypoints, baseChosen).length) : null
  const extras = () => [...baseExtras, ...(roadFitOn && roadFit ? roadFit.pois : NO_POIS)]

  // The cols in the course: summit points in every FIT (the export adds them the same way)
  const chosen = [...(selectedPois ?? []), ...extras()]
  const colPois = colSummitPois(elevationData, plannerWaypoints, chosen)
  // The file in one line, from what the export sends (useRouteExport adds the same points)
  const fitSummary = fitSummaryText(t, {
    cols: colPois.length,
    distanceM: stats.distance,
    ascent: routeFitTotals(elevationData)?.ascent,
    coursePoints: chosen.length + colPois.length,
    // The same plan as the Refills row above, when the refills go in
    refills: includeRefills ? { water: plan.waterKept, food: foodStops ? plan.foodKept : null } : null,
  })
  // Race rows (final 20 km, descent tops): behind "More options" on phones, unless in team mode
  const teamMode = useTeamMode()
  const [moreOpen, setMoreOpen] = useState(teamMode || roadFitOn)
  const hasRaceRows = sectors.available || descentPois.length > 0 || !!roadFit

  const download = async (format: ExportFormat) => {
    if (format === 'fit' && checked) {
      const key = raceKeyOfFile(checked.parsed?.name)
      const raceLine = key && splitLineKey(key)
      const fileStem = raceLine && checked.parsed?.data.courseName
        ? raceFitStem(checked.parsed.data.courseName, stats.distance)
        : checkFileStem(routeName, stats.distance)
      const ok = await exportRoute(format, extras(), { fileStem })
      if (ok && raceLine) countRace('race_fit', raceLine.slug)
      else if (ok && !checked.sample) countCheck('check_fit')
    } else await exportRoute(format, extras())
    onClose()
  }

  const downloadDays = async () => {
    await dayFit.downloadAll(extras())
    onClose()
  }

  // The run outlives this dialog: it closes, and the roadbook takes the screen stage by stage
  const startRecon = (retry: boolean) => {
    const stages = dayFit.reconStages(extras())
    onClose()
    void (retry ? recon.retry(stages) : recon.start(stages))
  }

  const print = (stage?: number) => {
    onClose()
    openRoadbook(stage, { road: roadbookRoadOn && !!race && !stage })
  }

  const summary = [
    name,
    !showFiles && onMap && stats.distance > 0 ? `${(stats.distance / 1000).toFixed(1)} km` : null,
    onMap && days > 1 ? t('stages.dayCount', { count: days }) : null,
  ].filter(Boolean).join(', ')

  // Phones: a sheet sized to what the rider sees, so the link name field clears the keyboard
  const sheetStyle = vv ? { maxHeight: Math.round(vv.height * 0.92), marginBottom: Math.max(0, window.innerHeight - (vv.top + vv.height)) } : undefined

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-scrim/45" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-share-title"
        tabIndex={-1}
        style={sheetStyle}
        className="relative w-full sm:max-w-[30rem] max-h-[92dvh] sm:max-h-[88dvh] overflow-y-auto overscroll-contain bg-bg-card border border-border rounded-t-sheet sm:rounded-card shadow-2xl focus:outline-none pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {/* Sticky header: the way out stays in reach while the links list scrolls */}
        <div className="sticky top-0 z-10 bg-bg-card border-b border-border px-5 pt-2 sm:pt-4 pb-3">
          <div className="sm:hidden flex justify-center pb-2" aria-hidden="true">
            <span className="w-9 h-1 rounded-full bg-border-strong" />
          </div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 id="export-share-title" className="font-display text-[22px] leading-[26px] font-semibold text-text-main">
                {t('exportShare.title')}
              </h2>
              <p className="text-[13px] text-text-muted truncate">{summary}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('share.close')}
              className="w-11 h-11 -mr-2.5 -mt-1 shrink-0 flex items-center justify-center rounded-control text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="px-5 pt-4 flex flex-col gap-5">
          {showFiles && (
            <div role="menu" aria-label={t('export.menuLabel')} onKeyDown={onMenuKeyDown} className="flex flex-col gap-5">
              <Group id="export-share-device" title={t('exportShare.device')}>
                <p data-testid="fit-summary" className="px-0.5 text-[12.5px] leading-snug text-text-main tabular-nums">
                  <span className="text-text-muted">{t('exportShare.fitSummaryLabel')}: </span>
                  {fitSummary}
                </p>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!!exporting}
                  onClick={() => download('fit')}
                  className="min-h-14 w-full flex items-center gap-3 px-3 rounded-control bg-accent text-accent-foreground text-left hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card transition-colors disabled:opacity-70"
                >
                  <span className="w-11 h-9 shrink-0 rounded-md bg-accent-foreground/15 flex items-center justify-center font-display text-[17px] font-semibold">
                    {t('export.fit')}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] font-semibold leading-tight">{t('exportShare.fitTitle')}</span>
                    <span className="block text-[12px] leading-tight opacity-90">{t('export.fitHint')}</span>
                  </span>
                  {exporting === 'fit' ? <Loader2 size={18} className="animate-spin shrink-0" /> : <Download size={18} className="shrink-0" />}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!!exporting}
                  onClick={() => download('gpx')}
                  className="min-h-11 w-full flex items-center gap-3 px-3 rounded-control border border-border text-left text-text-main hover:border-accent/50 hover:bg-bg-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 transition-colors disabled:opacity-70"
                >
                  <span className="w-11 h-7 shrink-0 rounded-md bg-bg-sunken flex items-center justify-center font-display text-[15px] font-semibold">
                    {t('export.gpx')}
                  </span>
                  <span className="flex-1 min-w-0 text-[12.5px] text-text-muted leading-tight">{t('export.gpxHint')}</span>
                  {exporting === 'gpx' ? <Loader2 size={16} className="animate-spin shrink-0 text-text-muted" /> : <Download size={16} className="shrink-0 text-text-muted" />}
                </button>
                {/* Split route: one course per day, km from each morning's start (the day roadbooks' km) */}
                {days > 1 && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="export-days-zip"
                    disabled={!!exporting || dayFit.busy !== null}
                    onClick={() => { void downloadDays() }}
                    className="min-h-11 w-full flex items-center gap-3 px-3 rounded-control border border-border text-left text-text-main hover:border-accent/50 hover:bg-bg-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 transition-colors disabled:opacity-70"
                  >
                    <span className="w-11 h-7 shrink-0 rounded-md bg-bg-sunken flex items-center justify-center font-display text-[15px] font-semibold">
                      {t('export.fit')}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium leading-tight">{t('stages.fitZip')}</span>
                      <span className="block text-[12px] text-text-muted leading-tight">{t('exportShare.daysZipHint', { count: days })}</span>
                    </span>
                    {dayFit.busy === 'all' ? <Loader2 size={16} className="animate-spin shrink-0 text-text-muted" /> : <Download size={16} className="shrink-0 text-text-muted" />}
                  </button>
                )}
                {/* Every day's FIT and its roadbook, with the toggles below, one after the other */}
                {days > 1 && (
                  <ReconPackRow
                    role="menuitem"
                    unit="days"
                    stems={dayFit.stems}
                    run={recon.run}
                    disabled={!!exporting || dayFit.busy !== null}
                    onStart={() => startRecon(false)}
                    onRetry={() => startRecon(true)}
                  />
                )}
                {/* Refills as course points: water / food icons on the device, and wpt in GPX */}
                <div className="min-h-11 flex flex-wrap items-center gap-x-2 pl-3 pr-1.5 rounded-control border border-border">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={includeRefills}
                    aria-disabled={!refillsChecked || refillPois.length === 0}
                    onClick={() => { if (refillsChecked && refillPois.length > 0) setRefillChoice(!includeRefills) }}
                    className="flex-1 min-w-52 min-h-11 flex items-center gap-3 text-left text-text-main aria-disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded-md"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-8 h-5 shrink-0 rounded-full p-0.5 flex transition-colors ${includeRefills ? 'bg-accent justify-end' : 'bg-bg-sunken justify-start border border-border'}`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-bg-card shadow-sm" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-1 text-[13px] font-medium leading-tight">
                        <Droplet size={13} className="text-info shrink-0" aria-hidden="true" />
                        {t('exportShare.includeRefills')}
                      </span>
                      {refillHint.map((line) => (
                        <span key={line} data-testid="export-refill-line" className="block text-[12px] text-text-muted leading-tight">{line}</span>
                      ))}
                    </span>
                  </button>
                  {!refillsChecked && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={checkingRefills}
                      onClick={() => { void checkRefills() }}
                      className="min-h-11 pointer-fine:min-h-8 px-3 shrink-0 inline-flex items-center gap-1.5 rounded-control border border-border text-[12px] font-semibold text-text-main hover:border-accent/50 hover:text-accent transition-colors disabled:opacity-60"
                    >
                      {checkingRefills && <Loader2 size={13} className="animate-spin" />}
                      {t('exportShare.checkRefillsFirst')}
                    </button>
                  )}
                  {/* Wraps under the count on a phone */}
                  {refillsChecked && <FoodStopsChip role="menuitemcheckbox" className="ml-auto my-1" />}
                </div>
                {/* Phones: the race rows wait behind one disclosure, so a rider planning a ride
                    sees the file, the refills and the cols first */}
                {hasRaceRows && (
                  <button
                    type="button"
                    data-testid="export-more-options"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen(!moreOpen)}
                    className="sm:hidden min-h-11 w-full flex items-center gap-3 px-3 rounded-control border border-dashed border-border-strong text-left text-text-main hover:border-accent/50 transition-colors"
                  >
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium leading-tight">{t('exportShare.moreOptions')}</span>
                      <span className="block text-[12px] text-text-muted leading-tight">{t('exportShare.moreOptionsHint')}</span>
                    </span>
                    <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-text-muted transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
                  </button>
                )}
                <div data-testid="export-race-rows" className={moreOpen ? 'contents' : 'hidden sm:contents'}>
                {sectors.available && (
                  <FinalSectorsToggle
                    checked={sectorsOn}
                    count={sectors.pois.length}
                    climbLine={sectors.climb
                      ? t('exportShare.finalSectorsClimb', {
                          name: sectors.climb.name?.name ?? t('rideSheet.climb', { n: sectors.climb.n }),
                          km: sectors.climb.topKm,
                          toGo: sectors.climb.toGoKm,
                        })
                      : undefined}
                    windowMax={sectors.windowMax}
                    rows={sectors.rows}
                    climbLabel={sectors.climb
                      ? sectors.climb.name?.name ?? t('rideSheet.climb', { n: sectors.climb.n })
                      : undefined}
                    onToggle={() => setSectorsOn(!sectorsOn)}
                    onPrintCard={() => { onClose(); openFinalCard() }}
                  />
                )}
                {descentPois.length > 0 && (
                  <DescentTopsToggle checked={descentTopsOn} pois={descentPois} onToggle={() => setDescentTopsOn(!descentTopsOn)} />
                )}
                {roadFit && roadFit.total > 0 && (
                  <RoadFeaturesToggle
                    testId="road-features-fit-toggle"
                    checked={roadFitOn}
                    title={t('roadFeatures.title')}
                    hint={roadFit.pois.length < roadFit.total
                      ? t('roadFeatures.fitIncluded', { n: roadFit.pois.length, total: roadFit.total, budget: FIT_COURSE_POINT_BUDGET })
                      : t('roadFeatures.fitHint', { count: roadFit.total })}
                    onToggle={() => setRoadFitOn(!roadFitOn)}
                  />
                )}
                </div>
                <ColsInFitRow pois={colPois} />
              </Group>

              <Group id="export-share-print" title={t('exportShare.print')}>
                {days > 1 && (
                  <div role="group" aria-label={t('exportShare.whichDay')} className="flex flex-wrap gap-1.5">
                    {legs.map((leg) => {
                      const n = leg.index + 1
                      return (
                        <button
                          key={n}
                          type="button"
                          role="menuitemradio"
                          aria-checked={day === n}
                          onClick={() => setDay(n)}
                          className={`min-h-11 pointer-fine:min-h-9 px-3 rounded-control border text-[12.5px] font-semibold tabular-nums transition-colors ${
                            day === n ? 'bg-accent-soft text-accent border-accent' : 'border-border text-text-main hover:border-accent/50'
                          }`}
                        >
                          {t('exportShare.day', { n, km: (leg.distance / 1000).toFixed(0) })}
                        </button>
                      )
                    })}
                  </div>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => print(days > 1 ? day : undefined)}
                  className="min-h-11 w-full flex items-center gap-3 px-3 rounded-control border border-border text-left text-text-main hover:border-accent/50 hover:bg-bg-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 transition-colors"
                >
                  <span className="w-11 h-7 shrink-0 rounded-md bg-bg-sunken flex items-center justify-center"><Printer size={15} aria-hidden="true" /></span>
                  <span className="flex-1 min-w-0 text-[13px] font-medium">
                    {t('export.roadbook')}
                  </span>
                  {days > 1 && <span className="text-[12px] text-text-muted tabular-nums">{t('stages.dayOf', { n: day, total: days })}</span>}
                </button>
                {race && race.road.points.length > 0 && days <= 1 && (
                  <RoadFeaturesToggle
                    testId="road-features-roadbook-toggle"
                    checked={roadbookRoadOn}
                    title={t('roadFeatures.exportToggle')}
                    hint={t('roadFeatures.roadbookHint', { count: race.road.points.length })}
                    onToggle={() => setRoadbookRoadOn(!roadbookRoadOn)}
                  />
                )}
                {days > 1 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => print()}
                    className="min-h-11 w-full flex items-center gap-3 px-3 rounded-control border border-border text-left text-text-main hover:border-accent/50 hover:bg-bg-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 transition-colors"
                  >
                    <span className="w-11 h-7 shrink-0 rounded-md bg-bg-sunken flex items-center justify-center"><Printer size={15} aria-hidden="true" /></span>
                    <span className="flex-1 min-w-0 text-[13px] font-medium">{t('exportShare.allDays')}</span>
                    <span className="text-[12px] text-text-muted">{t('exportShare.wholeRoute')}</span>
                  </button>
                )}
              </Group>
            </div>
          )}

          <section ref={linksRef} aria-labelledby="export-share-links" className="flex flex-col gap-2.5 scroll-mt-24">
            <h3 id="export-share-links" className="text-label font-medium text-text-muted px-0.5">{t('exportShare.links')}</h3>
            {fly && (
              <label
                data-testid="share-fly-row"
                className={`min-h-11 flex items-center gap-3 px-3 py-2 rounded-control border border-border text-text-main ${routeId ? 'cursor-pointer hover:border-accent/50' : 'opacity-70'}`}
              >
                <input
                  type="checkbox"
                  checked={flyOn && !!routeId}
                  disabled={!routeId}
                  onChange={(e) => setFlyOn(e.target.checked)}
                  className="w-4 h-4 shrink-0 accent-accent"
                />
                <Box size={15} className="shrink-0 text-text-muted" aria-hidden="true" />
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-medium leading-tight tabular-nums">{t('exportShare.fly3D', { km: fly.km.toFixed(1) })}</span>
                  <span className="block text-[12px] text-text-muted leading-tight">
                    {!routeId
                      ? t('exportShare.fly3DSaveFirst')
                      : isExaggerated(fly.relief)
                        ? t('exportShare.fly3DHintRelief', { factor: fly.relief.toLocaleString(i18n.language) })
                        : t('exportShare.fly3DHint')}
                  </span>
                </span>
              </label>
            )}
            {!routeId ? (
              // Not available yet: one row that says how to get there (principle 3)
              <div className="flex items-center gap-3 rounded-control border border-dashed border-border-strong px-3 py-2.5">
                <Link2 size={16} className="text-text-muted shrink-0" />
                <span className="flex-1 text-[13px] text-text-main">{t(isAuthenticated ? 'exportShare.saveFirst' : 'exportShare.loginFirst')}</span>
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={onSave}
                    disabled={!canExport}
                    className="min-h-11 pointer-fine:min-h-9 px-3 inline-flex items-center gap-1.5 rounded-control bg-bg-inverse text-text-inverse text-[12.5px] font-semibold hover:bg-bg-inverse/85 transition-colors disabled:opacity-50"
                  >
                    <Save size={14} /> {t('exportShare.saveRoute')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => loginTo('save-links')}
                    className="min-h-11 pointer-fine:min-h-9 px-3 inline-flex items-center gap-1.5 rounded-control border border-border text-text-main text-[12.5px] font-semibold hover:border-accent/50 transition-colors"
                  >
                    <LogIn size={14} /> {t('auth.login')}
                  </button>
                )}
              </div>
            ) : (
              <>
                {route && (
                  <div role="radiogroup" aria-label={t('routes.visibility')} className="grid grid-cols-3 gap-1 p-0.5 rounded-control bg-bg-sunken">
                    {VISIBILITY.map(({ id, icon: Icon }) => {
                      const checked = visibilityOf(route) === id
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          disabled={busyId === route.id}
                          title={t(`routes.visibility${cap(id)}Hint`)}
                          onClick={() => handleVisibility(route, id)}
                          className={`min-h-11 pointer-fine:min-h-9 flex items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-semibold transition-colors disabled:opacity-60 ${
                            checked ? 'bg-bg-card text-accent shadow-sm ring-1 ring-accent/40' : 'text-text-muted hover:text-text-main'
                          }`}
                        >
                          {busyId === route.id && checked ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />}
                          {t(`routes.visibility${cap(id)}`)}
                        </button>
                      )
                    })}
                  </div>
                )}
                <ShareLinksList
                  routeId={routeId}
                  reloadKey={reloadKey}
                  onActiveLinksChange={(count, unopened) => patchRoute(routeId, { activeLinks: count, unopenedLinks: unopened })}
                  defaultRaceDay={raceDay}
                  raceDayFromPlan={lastDeparture !== null && raceDay === todayInputValue(lastDeparture)}
                  timesQuery={linkQuery}
                  onShared={onLinkShared}
                />
              </>
            )}
          </section>
        </div>
      </div>
      {confirmDialogs}
    </div>,
    document.body,
  )
}
