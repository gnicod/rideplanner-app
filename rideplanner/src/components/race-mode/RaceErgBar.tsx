import { Minus, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { RACE_ERG_PRESETS, RACE_ERG_STEP_W, presetWatts } from '../../lib/race/race-erg'
import { GLASS, type HudLayout } from '../world3d/strip-style'
import type { RaceErgController } from './use-race-erg'

/**
 * Compact tactical Race ERG effort bar shown directly above the RideStrip during races.
 * Intentionally keeps no countdown inside — battery drain time sits next to the battery bar.
 */
export function RaceErgBar({ erg, layout }: { erg: RaceErgController; layout: HudLayout }) {
  const { t } = useTranslation()
  if (!erg.available || (!erg.active && !erg.used)) return null

  const rounding = layout === 'portrait' ? 'rounded-t-xl' : 'rounded-xl'
  const BTN = 'pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white'

  if (!erg.active) {
    return (
      <div
        className={`pointer-events-auto ${GLASS} ${rounding} flex items-center justify-between gap-3 px-3 py-1.5 font-sans`}
        data-testid="race-erg-sim-pill"
      >
        <span className="text-[13px] font-semibold text-white/85">{t('raceMode.ergFreeSprint')}</span>
        <button
          type="button"
          onClick={() => erg.setActive(true)}
          data-testid="race-erg-resume"
          className="pointer-events-auto min-h-11 rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-accent-foreground hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-white"
        >
          {t('raceMode.ergResume')}
        </button>
      </div>
    )
  }

  return (
    <div
      role="region"
      aria-label={t('raceMode.ergBar')}
      data-testid="race-erg-bar"
      className={`pointer-events-auto ${GLASS} ${rounding} flex w-full flex-wrap items-center justify-between gap-2 px-2 py-1.5 font-sans`}
    >
      <button
        type="button"
        onClick={() => erg.setActive(false)}
        data-testid="race-erg-sim"
        className="pointer-events-auto min-h-11 shrink-0 rounded-lg border border-white/20 bg-white/[0.08] px-3 text-[13px] font-semibold hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
      >
        {t('raceMode.ergSimButton')}
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap">
        {RACE_ERG_PRESETS.map((p, i) => {
          const selected = erg.state.presetIndex === i
          const w = presetWatts(erg.state.ftpW, i)
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={selected}
              onClick={() => erg.selectPreset(i)}
              data-testid={`race-erg-preset-${p.id}`}
              className={`pointer-events-auto flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-white ${
                selected
                  ? 'border-white/30 bg-accent text-accent-foreground'
                  : 'border-white/10 bg-white/[0.06] text-white/85 hover:bg-white/15'
              }`}
            >
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
              <span>{t(`raceMode.ergPreset_${p.id}`)}</span>
              <span className={`tabular-nums text-[12px] ${selected ? 'text-white/90' : 'text-white/65'} hidden sm:inline`}>{w}</span>
            </button>
          )
        })}
      </div>

      <div className="flex shrink-0 items-center gap-0.5 tabular-nums">
        <button
          type="button"
          onClick={() => erg.nudge(-RACE_ERG_STEP_W)}
          aria-label={t('raceMode.ergLowerW')}
          title={t('raceMode.ergLowerW')}
          data-testid="race-erg-down"
          className={BTN}
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <div className="min-w-[4.5rem] px-1 text-center leading-tight">
          <b className="block font-display text-[17px] font-bold text-white" data-testid="race-erg-watts">{erg.watts} W</b>
          <span className="block text-[11px] font-medium text-white/70">{erg.pct}%</span>
        </div>
        <button
          type="button"
          onClick={() => erg.nudge(RACE_ERG_STEP_W)}
          aria-label={t('raceMode.ergRaiseW')}
          title={t('raceMode.ergRaiseW')}
          data-testid="race-erg-up"
          className={BTN}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
