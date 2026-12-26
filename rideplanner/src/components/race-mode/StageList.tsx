import { useTranslation } from 'react-i18next'
import type { ScenicWorldId } from '../../ride/scenic-rides'
import { ScenicThumb } from '../../ride/ScenicThumb'
import type { StageRaceState } from '../../lib/race/stage'
import { USER_ROSTER_ID } from '../../lib/race/season-roster'
import type { StageWire } from '../../lib/race/stage-race'

export interface StageCard {
  soloHref?: string
  name: string
  distanceM: number
  gainM?: number
  /** [distance m, elevation m] (race-local RaceStageRef.profile) */
  profile: ReadonlyArray<readonly [number, number]>
  /** A time trial stage (a prologue as stage 1) */
  format?: 'road' | 'itt'
  /** Optional scenic 3D world ID for postcard miniature rendering */
  scenicWorldId?: ScenicWorldId
}

/** A small elevation profile (an area under the line) in course magenta, for the stage cards */
function Profile({ profile, muted }: { profile: StageCard['profile']; muted: boolean }) {
  if (profile.length < 2) return null
  const W = 112
  const H = 36
  const end = profile[profile.length - 1][0] || 1
  let lo = Infinity
  let hi = -Infinity
  for (const [, e] of profile) {
    lo = Math.min(lo, e)
    hi = Math.max(hi, e)
  }
  const span = Math.max(50, hi - lo)
  const step = Math.max(1, Math.floor(profile.length / 120))
  const pts: string[] = []
  for (let i = 0; i < profile.length; i += step) {
    const [d, e] = profile[i]
    pts.push(`${((d / end) * W).toFixed(1)},${(H - ((e - lo) / span) * (H - 4) - 2).toFixed(1)}`)
  }
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className={`shrink-0 ${muted ? 'opacity-60' : ''}`}>
      <polygon points={`0,${H} ${pts.join(' ')} ${W},${H}`} className="fill-course/20" />
      <polyline points={pts.join(' ')} className="fill-none stroke-course" strokeWidth="1.5" />
    </svg>
  )
}

/**
 * The Stages tab of the race page (Ride app, A3): each stage's route with its distance, climbing
 * and profile; the next one outlined with a "Next" tag, and once ridden its winner and your place
 */
export function StageList({
  stages,
  state,
  results,
  riderHref,
}: {
  stages: readonly StageCard[]
  state: StageRaceState
  results: readonly StageWire[]
  riderHref?: (rosterId: string) => string
}) {
  const { t } = useTranslation()
  const userId = state.field.riders.findIndex((r) => r.isUser)
  const name = (id: number) => (id === userId ? t('raceMode.you') : state.field.riders[id]?.name ?? '')
  const rosterIdOf = (id: number) => (id === userId ? USER_ROSTER_ID : state.field.riders[id]?.rosterId)
  return (
    <ol className="flex flex-col gap-2" data-testid="stage-list">
      {stages.map((s, i) => {
        const res = results[i]
        const winner = res?.rows.find((r) => r.position === 1)
        const me = res?.rows.find((r) => r.id === userId)
        const isNext = i === results.length
        return (
          <li key={i} className={`flex items-center gap-3 rounded-xl border bg-bg-card px-4 py-3 ${isNext ? 'border-accent/70' : 'border-border'}`} data-testid="stage-card" aria-current={isNext ? 'step' : undefined}>
            {s.scenicWorldId && <ScenicThumb variant="compact" worldId={s.scenicWorldId} stageNumber={i + 1} muted={!!res} />}
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[13px] font-medium text-text-muted">
                {t('raceMode.stageN', { n: i + 1 })} · {s.format === 'itt' ? (i === 0 ? t('raceMode.prologue') : t('raceMode.stageItt')) : t('raceMode.stageRoad')}
                {isNext && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">{t('raceMode.nextTag')}</span>}
              </p>
              <p className="truncate text-[16px] font-semibold">{s.name}</p>
              <p className="text-[14px] text-text-muted tabular-nums">{(s.distanceM / 1000).toFixed(1)} km{s.gainM != null ? ` · ${s.gainM} m` : ''}</p>
              <p className="mt-0.5 text-[14px]" data-testid="stage-outcome">
                {res && winner ? (
                  <>
                    {(() => {
                      const rid = rosterIdOf(winner.id)
                      const label = name(winner.id)
                      if (rid && riderHref) {
                        return (
                          <>
                            {t('raceMode.stageWinner', { name: '' }).trimEnd()}{' '}
                            <a href={riderHref(rid)} className="rounded font-medium text-text-main hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                              {label}
                            </a>
                          </>
                        )
                      }
                      return t('raceMode.stageWinner', { name: label })
                    })()}
                    {me && me.id !== winner.id ? <span className="block text-text-muted">{t('raceMode.stageYou', { position: me.position })}</span> : ''}
                  </>
                ) : (
                  <span className="text-text-muted">{t('raceMode.notRidden')}</span>
                )}
              </p>
            </div>
            <div className="flex flex-col items-end">
              <Profile profile={s.profile} muted={!!res} />
              {s.soloHref && (
                <a href={s.soloHref} aria-label={t('rideApp.rideSolo') + ' · ' + s.name}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-accent hover:bg-accent-soft">
                  {t('rideApp.rideSolo')}
                </a>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
