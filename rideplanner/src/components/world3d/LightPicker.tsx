import type { RideSize } from '../../lib/world3d/ride-viewport'
import { ResolutionPicker } from './ResolutionPicker'
import type { RideFrameRate } from '../../lib/world3d/frame-pacer'
import { SwitchIndicator } from '../ui/SwitchIndicator'
import { useEffect, useRef } from 'react'
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Palette, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  SEASON_PICKS, type Season, type SeasonPick, TIME_PICKS, type TimeOfDayV2, type TimePickV2,
  DETAIL_PICKS, type DetailPick, type DetailTier, DEFAULT_WORLD_THEME, WORLD_THEMES, themeKey,
  type WorldTheme, type SkyKind,
} from '@terrae/engine/environment'
import type { LookInvert } from '../../lib/world3d/look-invert'
import { WEATHER_PICKS, weatherKey, type WeatherPick } from '../../lib/world3d/weather-pick'
import { TV_PICKS, tvKey, type TvPick } from '../../lib/world3d/tv-director'
import type { RaceViewMode } from '../../lib/world3d/view-prefs'
import { VegetationSwitch } from './VegetationSwitch'
import { SoundSettings } from './SoundSettings'

/** One icon per sky; Live wears the real sky's (the sun until it is known) */
function SkyIcon({ sky, size }: { sky: SkyKind; size: number }) {
  switch (sky) {
    case 'partly': return <CloudSun size={size} aria-hidden="true" />
    case 'overcast': return <Cloud size={size} aria-hidden="true" />
    case 'fog': return <CloudFog size={size} aria-hidden="true" />
    case 'rain': return <CloudRain size={size} aria-hidden="true" />
    case 'storm': return <CloudLightning size={size} aria-hidden="true" />
    case 'snow': return <CloudSnow size={size} aria-hidden="true" />
    default: return <Sun size={size} aria-hidden="true" />
  }
}

const tierKey = (t: DetailTier) => `world3d.detail${t[0].toUpperCase()}${t.slice(1)}`

const PANEL = 'rounded-[10px] bg-[rgba(14,17,23,0.52)] backdrop-blur-[6px] text-[#f6f7fa]'
const CHOICE = 'min-h-11 px-3 rounded-lg border border-white/20 text-[14px] font-semibold text-left aria-pressed:bg-accent aria-pressed:text-accent-foreground aria-pressed:border-accent hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white'

/** Dedicated Theme button in the 3D world bar so riders see and switch visual themes in one click */
export function ThemeButton({ open, onToggle, theme = DEFAULT_WORLD_THEME }: { open: boolean; onToggle: () => void; theme?: WorldTheme }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="world3d-theme-button"
      className="min-h-11 px-3 inline-flex items-center gap-2 rounded-lg bg-white/10 border border-white/20 text-[14px] font-semibold hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
    >
      <Palette size={18} aria-hidden="true" />
      <span>{t('world3d.theme')}</span>
      <span className="font-normal text-white/85" data-testid="world3d-theme-current">{t(themeKey(theme))}</span>
    </button>
  )
}

export function ThemeSheet({ onClose, themePick = DEFAULT_WORLD_THEME, onTheme }: {
  onClose: () => void
  themePick?: WorldTheme
  onTheme: (p: WorldTheme) => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
  }, [])
  return (
    <>
      <button type="button" aria-hidden="true" tabIndex={-1} onClick={onClose} className="sm:hidden fixed inset-0 z-[1] bg-black/30" />
      <div
        ref={ref}
        role="dialog"
        aria-label={t('world3d.theme')}
        data-testid="world3d-theme-sheet"
        className={`${PANEL} z-[2] fixed inset-x-0 bottom-0 rounded-b-none px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[75vh] overflow-y-auto sm:absolute sm:inset-x-auto sm:right-3 sm:bottom-[7.25rem] sm:w-[24rem] sm:rounded-[10px] sm:pb-3 bg-[rgba(14,17,23,0.86)]`}
      >
        <div className="sm:hidden mx-auto mb-2 h-1 w-10 rounded-full bg-white/40" aria-hidden="true" />
        <fieldset className="mb-3" data-testid="world3d-theme-quick">
          <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.theme')}</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {WORLD_THEMES.map((p) => (
              <button key={p} type="button" aria-pressed={themePick === p} onClick={() => onTheme(p)} className={CHOICE}>
                {t(themeKey(p))}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[13px] text-white/70">{t('world3d.themeHint')}</p>
        </fieldset>
        <button type="button" onClick={onClose} className="w-full min-h-11 rounded-lg bg-white/15 text-[15px] font-semibold hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white">
          {t('world3d.done')}
        </button>
      </div>
    </>
  )
}

/** The bar's one Light button: the weather's icon, "Light", the weather and (from tablet width) the season and time */
export function LightButton({ open, onToggle, season, time, weather = 'live', liveSky = null, broadcast = false }: { broadcast?: boolean; open: boolean; onToggle: () => void; season: Season; time: TimeOfDayV2; weather?: WeatherPick; liveSky?: SkyKind | null }) {
  const { t } = useTranslation()
  const sky = weather === 'live' ? liveSky ?? 'clear' : weather === 'showers' ? 'rain' : weather === 'fronts' ? 'storm' : weather
  const summary = t('world3d.lightSummary', { season: t(`world3d.${season}`), time: t(`world3d.${time}`) })
  const forecast = t(weatherKey(weather))
  if (broadcast) {
    const label = [t('world3d.light'), forecast, summary].join(' · ')
    return (
      <button type="button" className="tv-light" onClick={onToggle} data-testid="world3d-light"
        aria-haspopup="dialog" aria-expanded={open} aria-label={label} title={label}>
        <SkyIcon sky={sky} size={20} />
        <span className="tv-conditions">
          <span data-testid="world3d-light-weather">{forecast}</span>
          <small data-testid="world3d-light-summary">{summary}</small>
        </span>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="world3d-light"
      className="min-h-11 px-3 inline-flex items-center gap-2 rounded-lg bg-white/10 border border-white/20 text-[14px] font-semibold hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
    >
      <SkyIcon sky={sky} size={18} />
      <span>{t('world3d.light')}</span>
      <span className="font-normal text-white/85" data-testid="world3d-light-weather">{forecast}</span>
      <span className="hidden sm:inline font-normal text-white/75" data-testid="world3d-light-summary">
        {summary}
      </span>
    </button>
  )
}

/**
 * Season and time of day in one place: a bottom sheet on phones (the HUD stays clear until it
 * is opened), a small panel over the bar from tablet width. A pick re-grades the world live
 */
export function LightSheet({ onClose, themePick = DEFAULT_WORLD_THEME, onTheme, weatherPick = 'live', onWeather, liveSky = null, seasonPick, onSeason, autoSeason, timePick, onTime, autoTime, timePicks = TIME_PICKS, daylight, onDaylight, solarMinutes = null, onSolarMinutes, detailPick, onDetail, frameRate, onFrameRate, rideSize, onRideSize, autoDetail, vegetation, tvPick = 'sometimes', onTv, raceViewMode, onRaceViewMode, invert, onInvert }: {
  onClose: () => void
  /** Visual art-direction theme (Painted Facets, Realistic, Aquarelle, Riviera Poster, Ukiyo-e or Impressionist Oil) */
  themePick?: WorldTheme
  onTheme?: (p: WorldTheme) => void
  /** The weather (lib/world3d/weather-pick.ts): Live or a fixed sky */
  weatherPick?: WeatherPick
  onWeather?: (p: WeatherPick) => void
  liveSky?: SkyKind | null
  seasonPick: SeasonPick
  onSeason: (p: SeasonPick) => void
  autoSeason: Season
  timePick: TimePickV2
  onTime: (p: TimePickV2) => void
  autoTime: TimeOfDayV2
  daylight?: boolean
  onDaylight?: (on:boolean)=>void
  solarMinutes?: number | null
  onSolarMinutes?: (minutes: number) => void
  /** The picks shown (v2 adds Night; v1's six when absent) */
  timePicks?: readonly TimePickV2[]
  /** Detail level (lib/world3d/detail.ts): Auto picks by the GPU */
  detailPick: DetailPick
  onDetail: (p: DetailPick) => void
  frameRate?: RideFrameRate
  onFrameRate?: (rate: RideFrameRate) => void
  rideSize?: RideSize
  onRideSize?: (size: RideSize) => void
  autoDetail: DetailTier
  vegetation?: { checked: boolean; onChange: (v: boolean) => void; pending: boolean }
  /** TV cameras while riding (lib/world3d/tv-director.ts): Off, Sometimes or Often */
  tvPick?: TvPick
  onTv?: (p: TvPick) => void
  /** Broadcast graphics or the previous data HUD, shown only during a road race. */
  raceViewMode?: RaceViewMode
  onRaceViewMode?: (mode: RaceViewMode) => void
  /** Free look axis inversion, one switch per axis (lib/world3d/look-invert.ts) */
  invert?: LookInvert
  onInvert?: (inv: LookInvert) => void
}) {
  const { t, i18n } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
  }, [])
  return (
    <>
      {/* Phones: a dim layer under the sheet, a tap closes it */}
      <button type="button" aria-hidden="true" tabIndex={-1} onClick={onClose} className="sm:hidden fixed inset-0 z-[1] bg-black/30" />
      <div
        ref={ref}
        role="dialog"
        aria-label={t('world3d.light')}
        data-testid="world3d-light-sheet"
        className={`${PANEL} z-[2] fixed inset-x-0 bottom-0 rounded-b-none px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[75vh] overflow-y-auto sm:absolute sm:inset-x-auto sm:right-3 sm:bottom-[7.25rem] sm:w-[24rem] sm:rounded-[10px] sm:pb-3 bg-[rgba(14,17,23,0.82)]`}
      >
        <div className="sm:hidden mx-auto mb-2 h-1 w-10 rounded-full bg-white/40" aria-hidden="true" />
        {onTheme && (
          <fieldset className="mb-3" data-testid="world3d-theme">
            <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.theme')}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {WORLD_THEMES.map((p) => (
                <button key={p} type="button" aria-pressed={themePick === p} onClick={() => onTheme(p)} className={CHOICE}>
                  {t(themeKey(p))}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-white/70">{t('world3d.themeHint')}</p>
          </fieldset>
        )}
        {onWeather && (
          <fieldset className="mb-3" data-testid="world3d-weather">
            <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.weather')}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {WEATHER_PICKS.map((p) => (
                <button key={p} type="button" aria-pressed={weatherPick === p} onClick={() => onWeather(p)} className={`${CHOICE} inline-flex items-center gap-2 ${p === 'live' ? 'col-span-2' : ''}`}>
                  <SkyIcon sky={p === 'live' ? liveSky ?? 'clear' : p === 'showers' ? 'rain' : p === 'fronts' ? 'storm' : p} size={18} />
                  {p === 'live' ? (liveSky ? t('world3d.weatherLiveNow', { sky: t(weatherKey(liveSky)) }) : t('world3d.weatherLiveHint')) : t(weatherKey(p))}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset className="mb-3">
          <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.season')}</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {SEASON_PICKS.map((p) => (
              <button key={p} type="button" aria-pressed={seasonPick === p} onClick={() => onSeason(p)} className={`${CHOICE} ${p === 'auto' ? 'col-span-2' : ''}`}>
                {p === 'auto' ? t('world3d.seasonAuto', { season: t(`world3d.${autoSeason}`) }) : t(`world3d.${p}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="mb-3">
          <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.timeOfDay')}</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {timePicks.map((p) => (
              <button key={p} type="button" aria-pressed={solarMinutes === null && timePick === p} onClick={() => onTime(p)} className={`${CHOICE} ${p === 'auto' ? 'col-span-2' : ''}`}>
                {p === 'auto' ? t('world3d.timeAuto', { time: t(`world3d.${autoTime}`) }) : t(`world3d.${p}`)}
              </button>
            ))}
          </div>
          {onDaylight && <label className="mt-2 flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-3 text-sm">
            <input type="checkbox" className="size-4 accent-[#e54586]" checked={daylight} onChange={e=>onDaylight(e.target.checked)} />
            {i18n.language.startsWith('fr') ? 'Avancer le soleil en roulant (6×)' : i18n.language.startsWith('es') ? 'Avanzar el sol al pedalear (6×)' : 'Advance daylight while riding (6×)'}
          </label>}
          {onSolarMinutes && (
            <label className="mt-3 flex items-center gap-3 text-sm">
              <span>{t('world3d.solarTime')}</span>
              <input type="range" min={timePicks.includes('night') ? 0 : 300} max={timePicks.includes('night') ? 1425 : 1200}
                step={15} className="min-w-0 flex-1 accent-[#e54586]" value={solarMinutes ?? 720}
                onChange={event => onSolarMinutes(event.currentTarget.valueAsNumber)} />
              <output className="min-w-11 text-right tabular-nums">
                {solarMinutes === null ? '—' : `${String(Math.floor(solarMinutes / 60)).padStart(2, '0')}:${String(solarMinutes % 60).padStart(2, '0')}`}
              </output>
            </label>
          )}
        </fieldset>
        {frameRate && onFrameRate && (
          <fieldset className="mb-3" data-testid="world3d-frame-rate">
            <legend className="mb-1.5 text-[13px] uppercase tracking-[0.08em] text-white/70">{t('world3d.frameRate')}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" className={CHOICE} aria-pressed={frameRate === '30'} onClick={() => onFrameRate('30')}>
                {t('world3d.rate30')}
              </button>
              <button type="button" className={CHOICE} aria-pressed={frameRate === 'uncapped'} onClick={() => onFrameRate('uncapped')}>
                {t('world3d.rateUncapped')}
              </button>
            </div>
            <p className="mt-1.5 text-[13px] text-white/70">{t('world3d.rateHint')}</p>
          </fieldset>
        )}
        {rideSize && onRideSize && (
          <ResolutionPicker value={rideSize} onChange={onRideSize} button={CHOICE}
            label="text-[13px] uppercase tracking-[0.08em] text-white/70" hint="mt-1.5 mb-3 text-[13px] text-white/70" />
        )}
        <fieldset className="mb-3" data-testid="world3d-detail">
          <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.detail')}</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {DETAIL_PICKS.map((p) => (
              <button key={p} type="button" aria-pressed={detailPick === p} onClick={() => onDetail(p)} className={`${CHOICE} ${p === 'auto' || p === 'epic' ? 'col-span-2' : ''}`}>
                {p === 'auto' ? t('world3d.detailAuto', { tier: t(tierKey(autoDetail)) }) : t(tierKey(p))}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[13px] text-white/70">{t('world3d.detailHint')}</p>
          <p className="mt-1 text-[13px] text-white/70" data-testid="world3d-detail-epic-note">{t('world3d.detailEpicNote')}</p>
          {vegetation && <div className="mt-2"><VegetationSwitch {...vegetation} /></div>}
        </fieldset>
        {onTv && (
          <fieldset className="mb-3" data-testid="world3d-tv">
            <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.tvCameras')}</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {TV_PICKS.map((p) => (
                <button key={p} type="button" aria-pressed={tvPick === p} onClick={() => onTv(p)} className={`${CHOICE} text-center`}>
                  {t(tvKey(p))}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-white/70">{t(tvPick === 'always' ? 'world3d.tvAlwaysHint' : 'world3d.tvHint')}</p>
          </fieldset>
        )}
        {onRaceViewMode && raceViewMode && (
          <fieldset className="mb-3" data-testid="world3d-race-view-mode">
            <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.raceViewMode')}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {(['tv', 'data'] as const).map((mode) => (
                <button key={mode} type="button" aria-pressed={raceViewMode === mode} onClick={() => onRaceViewMode(mode)} className={`${CHOICE} text-center`} data-testid={`world3d-race-${mode}-mode`}>
                  {t(mode === 'tv' ? 'world3d.tvMode' : 'world3d.dataMode')}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-white/70">{t('world3d.raceViewModeHint')}</p>
          </fieldset>
        )}
        <fieldset className="mb-3" data-testid="world3d-sound">
          <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.soundTitle')}</legend>
          <SoundSettings variant="sheet" />
          <p className="mt-1.5 text-[13px] text-white/70">{t('world3d.soundNote')}</p>
        </fieldset>
        {invert && onInvert && (
          <fieldset className="mb-3" data-testid="world3d-look-invert">
            <legend className="text-[13px] uppercase tracking-[0.08em] text-white/70 mb-1.5">{t('world3d.lookSettings')}</legend>
            {(['h', 'v'] as const).map((axis) => (
              <button
                key={axis}
                type="button"
                role="switch"
                aria-checked={invert[axis]}
                onClick={() => onInvert({ ...invert, [axis]: !invert[axis] })}
                className="w-full min-h-11 flex items-center justify-between gap-3 rounded-lg px-2 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <span className="text-[15px]">{t(axis === 'h' ? 'world3d.invertH' : 'world3d.invertV')}</span>
                <SwitchIndicator checked={invert[axis]} />
              </button>
            ))}
          </fieldset>
        )}
        <button type="button" onClick={onClose} className="w-full min-h-11 rounded-lg bg-white/15 text-[15px] font-semibold hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white">
          {t('world3d.done')}
        </button>
      </div>
    </>
  )
}
