import { PlayerTeamEditor } from './PlayerTeam'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { FIELD_SIZES, MIXES, TEAMMATES, type RaceMode } from './use-race'
import { DIFFICULTIES, type RaceDifficulty } from '../../lib/race/difficulty'
import { DifficultyChip } from './DifficultyChip'
import type { RaceConfig } from '../../lib/race/race'
import { ttStartOrder } from '../../lib/race/itt'

const SEG_BTN = 'min-h-11 px-2 bg-bg-card text-[14px] font-semibold leading-tight text-text-main hover:bg-bg-sunken aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
const COLS = ['grid-cols-1', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4']

/**
 * A labelled segmented choice (the race setup and the ride app's New race screen): equal cells in
 * a grid, hairline dividers, so a long option wraps inside its cell and never breaks the frame.
 * Four options with a long label go 2 × 2
 */
export function Choice<T extends string | number>({ label, value, options, text, onPick, testId }: { label: string; value: T; options: readonly T[]; text: (v: T) => string; onPick: (v: T) => void; testId: string }) {
  const labels = options.map(text)
  const cols = options.length <= 3 ? options.length : options.length === 4 && labels.some((l) => l.length > 9) ? 2 : Math.min(4, options.length)
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <span className="text-[13px] font-medium text-text-muted">{label}</span>
      <div role="group" aria-label={label} className={`grid ${COLS[cols]} gap-px overflow-hidden rounded-lg border border-border-strong bg-border-strong`}>
        {options.map((o, i) => (
          <button key={String(o)} type="button" aria-pressed={value === o} onClick={() => onPick(o)} className={SEG_BTN}>{labels[i]}</button>
        ))}
      </div>
    </div>
  )
}

const DIFFICULTY_HINT: Record<RaceDifficulty, string> = { easy: 'raceMode.hintEasy', normal: 'raceMode.hintNormal', hard: 'raceMode.hintHard', pro: 'raceMode.hintPro' }

/** The difficulty choice with a line on what the picked one means (the race setup and the New race screen) */
export function DifficultyChoice({ value, onPick, testId }: { value: RaceDifficulty; onPick: (d: RaceDifficulty) => void; testId: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5">
      <Choice label={t('raceMode.difficulty')} value={value} options={DIFFICULTIES} text={(v) => t(`raceMode.${v}`)} onPick={onPick} testId={testId} />
      <p className="text-[13px] leading-snug text-text-muted" data-testid={`${testId}-hint`}>{t(DIFFICULTY_HINT[value])}</p>
    </div>
  )
}

/**
 * Get ready, race mode (?ff=world3d,race): Free ride or Race, and for a race the field size,
 * the difficulty, the field's mix and team-mates. The field is built around the user's FTP and
 * weight from the planner profile (the default rider when there is none, said so)
 */
/** Where the user goes off in a stage's time trial: reverse GC (the leader last), or reverse strength on a prologue */
function TTSlot({ config }: { config: RaceConfig }) {
  const { t } = useTranslation()
  const riders = config.field?.riders ?? []
  const order = ttStartOrder(riders, config)
  const at = order.findIndex((id) => riders[id]?.isUser)
  if (at < 0) return null
  return <p className="text-[14px] text-text-muted" data-testid="race-tt-slot">{t(config.standing ? 'raceMode.ttGcSlot' : config.ucrRanks ? 'raceMode.ttUcrSlot' : 'raceMode.ttSlot', { n: at + 1, total: order.length })}</p>
}

/** Clearable per-race FTP input used in both Get Ready (RaceSetup) and New Race (RaceNewScreen) */
export function RaceFtpField({
  value,
  onChange,
  profileFtpW,
  ftpOk,
  testIdPrefix,
}: {
  value: string
  onChange: (next: string) => void
  profileFtpW: number | null
  ftpOk: boolean
  testIdPrefix: string
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5" data-testid={`${testIdPrefix}-ftp-field`}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={`${testIdPrefix}-ftp-input`} className="text-[13px] font-medium text-text-muted">{t('raceMode.ftpLabel')}</label>
        {profileFtpW !== null && value !== String(profileFtpW) && (
          <button
            type="button"
            onClick={() => onChange(String(profileFtpW))}
            data-testid={`${testIdPrefix}-ftp-use-profile`}
            className="min-h-8 px-1 text-[13px] font-semibold text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
          >
            {t('raceMode.ftpUseProfile', { ftp: profileFtpW })}
          </button>
        )}
      </div>
      <div className="relative">
        <input
          id={`${testIdPrefix}-ftp-input`}
          data-testid={`${testIdPrefix}-ftp-input`}
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder={t('raceMode.ftpAutoPlaceholder')}
          aria-invalid={!ftpOk}
          className={`min-h-11 w-full rounded-lg border bg-bg-main px-3 text-[15px] tabular-nums text-text-main placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-accent ${value !== '' ? 'pr-11' : ''} ${ftpOk ? 'border-border-strong' : 'border-danger'}`}
        />
        {value !== '' && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={t('raceMode.ftpClear')}
            title={t('raceMode.ftpClear')}
            data-testid={`${testIdPrefix}-ftp-clear`}
            className="absolute right-0.5 top-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-lg text-text-muted hover:bg-bg-sunken hover:text-text-main focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}

export function RaceSetup({ race }: { race: RaceMode }) {
  const { t } = useTranslation()
  const s = race.setup
  const u = race.user
  if (race.stage) {
    return (
      <div className="flex flex-col gap-1 rounded-xl border border-border bg-bg-card px-3 py-3" data-testid="race-stage-note">
        <p className="text-[13px] uppercase tracking-[0.06em] text-text-muted font-semibold">{t('raceMode.stageOf', { n: race.stage.n, total: race.stage.total })}</p>
        <p className="flex items-center gap-2 text-[16px] font-semibold">{race.stage.raceName}<DifficultyChip difficulty={race.difficulty} testId="race-stage-difficulty" /></p>
        {race.stage.config.format === 'itt' && <p className="text-[15px] font-semibold" data-testid="race-stage-itt">{race.stage.total === 1 ? t('raceMode.itt') : race.stage.n === 1 ? t('raceMode.prologue') : t('raceMode.stageItt')}</p>}
        {race.stage.config.format === 'itt' && <TTSlot config={race.stage.config} />}
        {race.stage.config.adaptive && (
          <p className="text-[14px] text-text-muted" data-testid="race-stage-adaptive">{t('raceMode.stageAdaptive')}</p>
        )}
        <Choice label={t('raceMode.controlMode')} value={s.controlMode} options={['sim', 'erg'] as const} text={(v) => t(v === 'erg' ? 'raceMode.modeErg' : 'raceMode.modeSim')} onPick={(controlMode) => race.setSetup({ controlMode })} testId="race-control-mode" />
        <p className="text-[14px] text-text-muted">{t('raceMode.stageCarry')}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-bg-card px-3 py-3" data-testid="race-setup">
      <Choice label={t('raceMode.rideType')} value={s.kind} options={['free', 'race'] as const} text={(v) => t(`raceMode.${v}`)} onPick={(kind) => race.setSetup({ kind })} testId="race-kind" />
      {s.kind === 'race' && (
        <>
          <Choice label={t('raceMode.format')} value={s.format} options={['road', 'itt'] as const} text={(v) => t(`raceMode.${v}`)} onPick={(format) => race.setSetup({ format })} testId="race-format" />
          {s.format === 'itt' && <p className="text-sm text-text-muted">{t('raceMode.ttUcrOrder')}</p>}
          <Choice label={t('raceMode.riders')} value={s.size} options={FIELD_SIZES} text={(v) => String(v)} onPick={(size) => race.setSetup({ size })} testId="race-size" />
          <DifficultyChoice value={s.difficulty} onPick={(difficulty) => race.setSetup({ difficulty })} testId="race-difficulty" />
          <Choice label={t('raceMode.field')} value={s.mix} options={MIXES} text={(v) => t(`raceMode.${v}`)} onPick={(mix) => race.setSetup({ mix })} testId="race-mix" />
          {s.format === 'road' && <Choice label={t('raceMode.teammates')} value={s.teammates} options={TEAMMATES} text={(v) => (v === 0 ? t('raceMode.solo') : String(v))} onPick={(teammates) => race.setSetup({ teammates })} testId="race-teammates" />}
          <PlayerTeamEditor />
          <RaceFtpField
            value={race.ftpText}
            onChange={(ftpOverride) => race.setSetup({ ftpOverride })}
            profileFtpW={u.profileFtpW}
            ftpOk={race.ftpOk}
            testIdPrefix="race"
          />
          <p className="text-[14px] text-text-muted" data-testid="race-built-around">
            {!race.ftpOk
              ? t('raceMode.ftpRange')
              : race.resolvedFtpW === null
                ? t('raceMode.builtAdaptive', { kg: u.kg })
                : t('raceMode.builtAround', { ftp: race.resolvedFtpW, kg: u.kg })}
          </p>
          <Choice label={t('raceMode.controlMode')} value={s.controlMode} options={['sim', 'erg'] as const} text={(v) => t(v === 'erg' ? 'raceMode.modeErg' : 'raceMode.modeSim')} onPick={(controlMode) => race.setSetup({ controlMode })} testId="race-control-mode" />
          <p className="text-[14px] text-text-muted">{t(s.controlMode === 'erg' ? 'raceMode.ergNote' : 'raceMode.simNote')}</p>
        </>
      )}
    </div>
  )
}
