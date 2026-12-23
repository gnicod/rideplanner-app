import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Download, ExternalLink, Loader2, Plane, Route as RouteIcon, ShieldCheck } from 'lucide-react'
import { selectRouteStats, useRouteStore } from '../../store/route-store'
import { useRaceLanding, type RaceLanding } from '../../store/race-landing-store'
import { useRouteExport } from '../../hooks/use-route-export'
import { useRaceWind } from '../../hooks/use-race-wind'
import { useShowCheck } from '../../hooks/use-check-file'
import { countRace } from '../../services/race-events'
import { FINALE_M, raceFitStem } from '../../lib/race-lines'
import { finaleFigures, finaleKmBlocks, noListedSides, raceClimbChips, type RaceClimbChip } from '../../lib/race-landing'
import { checkReceipt, type CheckItem } from '../../lib/check-card'
import { raceLineSource } from '../../lib/race-line-loader'
import { raceSourceCredit } from '../../lib/race-copy'
import { formatClock } from '../../lib/ride-eta'
import { flagOn } from '../../config/flags'
import { KmStrip } from '../ui/KmStrip'
import { RACE_MINE_EVENT } from './race-mine-event'

type Lang = 'en' | 'fr' | 'es'
const langOf = (language: string | undefined): Lang => {
  const l = (language ?? 'en').slice(0, 2)
  return l === 'fr' || l === 'es' ? l : 'en'
}

/** "Sat, Oct 10" in the rider's language (a calendar day: read in UTC, never shifted) */
function formatRaceDay(date: string, language: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(language, { ...opts, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
}

/** "Race · Sat, Oct 10": the dock header's and the sheet's eyebrow (nothing until the race's date is loaded) */
export function RaceEyebrow({ landing, className = '' }: { landing: RaceLanding; className?: string }) {
  const { t, i18n } = useTranslation()
  const date = landing.data?.date
  if (!date) return null
  return <p className={`text-label font-medium text-text-muted whitespace-nowrap truncate ${className}`}>{t('race.eyebrow', { date: formatRaceDay(date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }) })}</p>
}

type Variant = 'dock' | 'sheet'
const HEIGHT: Record<Variant, string> = { dock: 'h-9 pointer-coarse:h-11', sheet: 'h-11' }

/** Fly the finale: the flight over the final 20 km, opened paused. The only accent button of the landing */
export function RaceFlyButton({ variant, className = '' }: { variant: Variant; className?: string }) {
  const { t } = useTranslation()
  const landing = useRaceLanding()
  const elevationData = useRouteStore((s) => s.elevationData)
  if (!landing || elevationData.length < 2) return null
  const fly = () => {
    const s = useRouteStore.getState()
    const total = s.elevationData[s.elevationData.length - 1].distance
    s.startFlyover({ fromM: Math.max(0, total - FINALE_M), toM: total, paused: true })
    countRace('race_fly', landing.slug)
  }
  return (
    <button
      type="button"
      data-testid="race-fly"
      onClick={fly}
      className={`${HEIGHT[variant]} shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-control bg-accent text-accent-foreground text-[13px] font-bold whitespace-nowrap hover:bg-accent-hover active:scale-[0.98] transition-all ${className}`}
    >
      <Plane size={15} aria-hidden="true" />
      {t('race.flyFinale')}
    </button>
  )
}

/**
 * Get the FIT, in the Export slot: a tap downloads our line's FIT (no account), ▾ opens Export
 * and share for the other formats. Ink, never the accent (Fly owns it)
 */
export function RaceFitButton({ variant }: { variant: Variant }) {
  const { t } = useTranslation()
  const landing = useRaceLanding()
  const distance = useRouteStore((s) => selectRouteStats(s).distance)
  const isRouting = useRouteStore((s) => s.isRouting)
  const openExportShare = useRouteStore((s) => s.openExportShare)
  const { exportRoute, exporting, canExport } = useRouteExport()
  if (!landing || !canExport || isRouting) return null
  const getFit = async () => {
    const ok = await exportRoute('fit', [], { fileStem: raceFitStem(landing.title, distance) })
    if (ok) countRace('race_fit', landing.slug)
  }
  const part = `${HEIGHT[variant]} inline-flex items-center justify-center border border-border bg-bg-card text-text-main hover:border-accent/50 hover:text-accent transition-colors disabled:opacity-60`
  return (
    <span className="shrink-0 inline-flex">
      <button type="button" data-testid="race-fit" onClick={() => void getFit()} disabled={exporting !== null} className={`${part} gap-1.5 px-3 rounded-l-control text-[13px] font-semibold whitespace-nowrap`}>
        {exporting === 'fit' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
        {t('check.getFit')}
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('race.moreFormats')}
        title={t('race.moreFormats')}
        onClick={() => openExportShare({ section: 'export' })}
        className={`${part} ${variant === 'sheet' ? 'w-11' : 'w-9 pointer-coarse:w-11'} -ml-px rounded-r-control`}
      >
        <ChevronDown size={15} aria-hidden="true" />
      </button>
    </span>
  )
}

/** Make my version (RL2): behind `?ff=racemine` until signed off; RaceMineSheet listens for the event */
export function RaceMineButton({ variant }: { variant: Variant }) {
  const { t } = useTranslation()
  if (!flagOn('racemine')) return null
  return (
    <button
      type="button"
      data-testid="race-mine"
      onClick={() => window.dispatchEvent(new Event(RACE_MINE_EVENT))}
      className={`${HEIGHT[variant]} shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-control bg-ink text-paper text-[13px] font-semibold whitespace-nowrap hover:opacity-90`}
    >
      <RouteIcon size={15} aria-hidden="true" />
      {variant === 'sheet' ? t('race.mineShort') : t('race.mine')}
    </button>
  )
}

/** The race's climbs above the profile: name · km to go · summit, never a length or a gradient */
export function RaceClimbChips({ landing, onZoom }: { landing: RaceLanding; onZoom: (fromM: number, toM: number) => void }) {
  const { t } = useTranslation()
  const elevationData = useRouteStore((s) => s.elevationData)
  const climbs = landing.data?.climbs
  const chips = useMemo(() => (climbs ? raceClimbChips(elevationData, climbs) : []), [elevationData, climbs])
  if (!climbs || chips.length === 0) return null
  const total = elevationData[elevationData.length - 1]?.distance ?? 0
  const zoom = (c: RaceClimbChip) => onZoom(Math.max(0, c.atM - 3000), Math.min(total, c.atM + 1000))
  return (
    <div role="group" aria-label={t('elevation.climbs')} className="shrink-0 flex items-center gap-1.5 px-4 pt-2 overflow-x-auto [scrollbar-width:none]">
      {chips.map((c, i) => (
        <button
          key={`${c.name}-${c.atM}`}
          type="button"
          onClick={() => zoom(c)}
          className="shrink-0 inline-flex items-center gap-1.5 h-8 pointer-coarse:h-11 px-2.5 rounded-full border border-border bg-bg-card text-[12px] font-medium text-text-main tabular-nums whitespace-nowrap hover:border-accent/50"
        >
          <span className="w-4 h-4 rounded-full bg-bg-sunken text-[10px] font-semibold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
          {t('race.climbChip', { name: c.name, toGo: c.toGoKm.toFixed(1), elev: c.elev })}
        </button>
      ))}
      {noListedSides(climbs) && <span className="shrink-0 pl-1 text-[11.5px] text-text-muted whitespace-nowrap">{t('race.noSides')}</span>}
    </div>
  )
}

const ITEM_KEYS: Record<CheckItem, string> = {
  gain: 'check.itemGain',
  cols: 'check.itemCols',
  water: 'check.itemWater',
  surface: 'check.itemSurface',
  wind: 'check.itemWind',
}

function Section({ title, hideTitle = false, children }: { title: string; hideTitle?: boolean; children: ReactNode }) {
  return (
    <section className="self-stretch flex flex-col gap-1">
      <h3 className={hideTitle ? 'sr-only' : 'text-label font-medium text-text-muted'}>{title}</h3>
      {children}
    </section>
  )
}

/** Hour labels of the forecast in the race's zone: "15:00" or "15:00–16:00" */
function validLabel(hours: number[], timeZone: string): string {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const labels = [...new Set([...hours].sort((a, b) => a - b).map((h) => fmt.format(new Date(h))))]
  return labels.length > 1 ? `${labels[0]}–${labels[labels.length - 1]}` : labels[0] ?? ''
}

/**
 * The landing's figures, in Camille's order: finale figures and the 20-cell km strip, the road
 * line, the race-day wind, water, then About (source, what we measured, what we didn't). The
 * desktop figures column and the phone sheet's "Final 20 km" tab
 */
export function RaceFinalePanel({ landing, variant = 'dock', water, waterUnchecked, waterChecking, onCheckWater }: {
  landing: RaceLanding
  /** 'sheet': the phone tab already reads "Final 20 km", so the first section's title is hidden */
  variant?: Variant
  /** The refill figure once water was checked (RefillStat) */
  water: ReactNode
  /** No water search for this line yet: the offer, never "not checked" here */
  waterUnchecked: boolean
  waterChecking: boolean
  onCheckWater: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.language)
  const elevationData = useRouteStore((s) => s.elevationData)
  const showCheck = useShowCheck()
  const wind = useRaceWind(landing)
  const data = landing.data
  const blocks = useMemo(() => finaleKmBlocks(elevationData), [elevationData])
  const figures = useMemo(() => (data ? finaleFigures(elevationData, data.climbs) : null), [elevationData, data])
  const source = raceLineSource(landing.lineKey)
  const receipt = checkReceipt(true, false, !waterUnchecked)
  const summary = data?.road
  const roadList = summary?.finale.map(([g, n]) => t(`roadCount.${g}`, { count: n })).join(' · ')

  return (
    <div className="self-stretch flex flex-col gap-3">
      {landing.changedSince && (
        <p data-testid="race-changed" className="self-start inline-flex items-center min-h-7 px-2.5 rounded-full border border-text-main text-[12px] font-semibold text-text-main">
          {t('race.changed', { date: formatRaceDay(landing.changedSince, i18n.language, { day: 'numeric', month: 'short' }), what: t('race.changedLine') })}
        </p>
      )}

      <Section title={t('race.finale')} hideTitle={variant === 'sheet'}>
        {figures && figures.count > 0 && figures.lastToGoKm !== null && (
          <p className="text-[13.5px] font-semibold text-text-main tabular-nums">
            {t('race.finaleFigures', { count: figures.count, gain: figures.gain, km: figures.lastToGoKm.toFixed(1) })}
          </p>
        )}
        <KmStrip blocks={blocks} />
        {summary && roadList && (
          <p className="pt-1 text-[12.5px] leading-snug text-text-main">{t('race.roadLine', { list: roadList })}</p>
        )}
        {summary && data?.pageBase && (
            <a
              href={`${data.pageBase[lang]}/${landing.slug}/road`}
              target="_blank"
              rel="noopener"
              className="self-start inline-flex items-center gap-1 min-h-11 text-[12.5px] font-semibold text-accent hover:underline"
            >
              {t('race.roadAll', { count: summary.listed })}
              <ExternalLink size={12} aria-hidden="true" />
            </a>
        )}
      </Section>

      {wind.state !== 'none' && (
        <section data-testid="race-wind" className="self-stretch flex flex-col gap-1">
          <h3 className="text-label font-medium text-text-muted">{t('race.wind')}</h3>
          {wind.state === 'loading' && <p className="text-[12.5px] text-text-muted">{t('forecast.loading')}</p>}
          {wind.state === 'failed' && <p className="text-[12.5px] text-text-muted">{t('forecast.unavailable')}</p>}
          {wind.state === 'ready' && (
            <>
              <ul className="flex flex-col gap-0.5">
                {wind.rows.map((r) => {
                  const section = r.label.kind === 'climb' ? r.label.name : t('race.runIn')
                  const key = r.relation === 'head' ? 'race.windHead' : r.relation === 'tail' ? 'race.windTail' : 'race.windCross'
                  return <li key={`${section}-${r.kmh}`} className="text-[13px] text-text-main tabular-nums">{t(key, { section, kmh: r.kmh })}</li>
                })}
              </ul>
              <p className="text-[11.5px] text-text-muted">
                {t('race.windFetched', {
                  time: formatClock(new Date(wind.fetchedAt)),
                  valid: validLabel(wind.hours, wind.timeZone),
                  day: new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: wind.timeZone }).format(new Date(wind.hours[0])),
                })}
                {' · '}
                <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener" className="underline">CC BY 4.0</a>
              </p>
            </>
          )}
        </section>
      )}

      <Section title={t('race.water')}>
        {waterUnchecked ? (
          <>
            <p className="text-[12.5px] leading-snug text-text-muted">{t('race.waterHint')}</p>
            <button
              type="button"
              onClick={onCheckWater}
              disabled={waterChecking}
              className="self-start inline-flex items-center gap-1.5 min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-60"
            >
              {waterChecking && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
              {waterChecking ? t('check.checking') : t('check.checkWater')}
            </button>
          </>
        ) : water}
      </Section>

      {showCheck && (
        <button
          type="button"
          onClick={showCheck}
          className="self-stretch inline-flex items-center gap-2 min-h-11 px-3 rounded-control border border-border text-[13px] font-semibold text-text-main hover:bg-bg-main"
        >
          <ShieldCheck size={15} className="text-text-muted" aria-hidden="true" />
          <span className="flex-1 text-left">{t('check.reopen')}</span>
          <ChevronDown size={14} className="-rotate-90 text-text-muted" aria-hidden="true" />
        </button>
      )}

      <section className="self-stretch flex flex-col gap-1 pt-2 border-t border-border text-[11.5px] leading-snug text-text-muted">
        <p className="font-medium text-text-main">{t('race.measured')}</p>
        {source && <p>{raceSourceCredit(i18n.language, source.organiser, source.kind)}</p>}
        <p>
          {t('check.receipt', {
            checked: receipt.checked.map((i) => t(ITEM_KEYS[i])).join(', '),
            notChecked: receipt.notChecked.map((i) => t(ITEM_KEYS[i])).join(', '),
          })}
        </p>
        {data?.disclaimer && <p>{data.disclaimer[lang]}</p>}
      </section>
    </div>
  )
}
