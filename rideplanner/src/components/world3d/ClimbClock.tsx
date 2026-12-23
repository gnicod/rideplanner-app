import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Mountain, Trophy } from 'lucide-react'
import type { ElevationPoint } from '../../types'
import type { ClimbMark } from '../../../packages/terrae-cycling/riding'
import { useAuth } from '../../hooks/use-auth'
import { saveSummit } from '../../lib/free-ride/region-progress'
import { OPEN_WORLDS } from '../../../packages/terrae-worlds'
import { clock } from '../../lib/indoor/ghosts'
import type { Announce } from '../../lib/indoor/live-notices'
import { ClimbRecords, timedClimbs, type ClimbSplit } from '../../lib/indoor/climb-records'
import type { HudState } from './world-scene'

interface Props {
  announce?: Announce
  points: ElevationPoint[]
  marks: ClimbMark[]
  hud: HudState
  scope: string
  trainer: boolean
  enabled: boolean
  paused: boolean
  hidden: boolean
  ghostRef?: { current: number | undefined }
  storage: Storage | null
}

export function ClimbClock({ announce, points, marks, hud, scope, trainer, enabled, paused, hidden, storage, ghostRef }: Props) {
  const { t } = useTranslation()
  const { user, isLoading } = useAuth()
  const account = user?.sub ?? 'guest'
  const climbs = useMemo(() => timedClimbs(points, marks, scope + '/' + account), [points, marks, scope, account])
  const records = useMemo(() => new ClimbRecords(storage, trainer ? 'trainer' : 'practice', user?.sub), [storage, trainer, user?.sub])
  const saved = useRef<ClimbSplit | null>(null)
  const [split, setSplit] = useState<ClimbSplit | null>(null)
  useEffect(() => {
    // A pause command precedes the final distance update. Only freeze
    // once the engine reports its stopped pose, or this last fraction
    // of a metre could be mistaken for seeking while paused.
    const stopped = paused && hud.speedKmh === 0
    const next = records.sample(climbs, { m: hud.distanceM, now: performance.now(), paused: stopped, enabled: enabled && !isLoading })
    if (ghostRef) ghostRef.current = next?.ghostM
    if (next?.finish && saved.current !== next) {
      saved.current = next
      if (Object.hasOwn(OPEN_WORLDS, scope)) saveSummit(storage, scope, account, trainer, next)
      if (next.record && next.time !== null) {
        const name = next.climb.name || t('world3d.climbRise', { m: Math.round(next.climb.gain) })
        announce?.({ title: t('world3d.climbRecord'), detail: name + ' · ' + clock(next.time) })
      }
    }
    // Keep storage and crossing detection at the HUD sample time. Paint on
    // the next frame, cancelling stale displays if the route changes.
    const frame = requestAnimationFrame(() => setSplit(next))
    return () => {
      cancelAnimationFrame(frame)
      if (ghostRef) ghostRef.current = undefined
    }
  }, [records, climbs, hud, paused, enabled, isLoading, storage, scope, account, trainer, ghostRef, announce, t])
  if (!split || hidden || !enabled) return null
  const { climb, left, time, delta, best, record, finish, persistent } = split
  const distance = left >= 1000 ? (left / 1000).toFixed(1) + ' km' : Math.ceil(left) + ' m'
  const title = climb.name || t('world3d.climbRise', { m: Math.round(climb.gain) })
  return (
    <div data-testid="climb-clock" className={'pointer-events-none absolute left-3 top-16 z-[1] w-[min(56vw,15rem)] rounded-2xl bg-[#102528]/95 px-3 py-2 text-white shadow-lg sm:top-3' +
      (record && finish ? ' lg:w-[26rem] lg:px-6 lg:py-5 lg:[&>div]:text-lg lg:[&_svg]:size-8 lg:[&_strong]:text-5xl lg:[&_span]:text-xl' : '')}>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#d3efb1]" role={finish ? 'status' : undefined}>
        {record ? <Trophy size={15} /> : <Mountain size={15} />}
        <span className="truncate">{record ? t('world3d.climbRecord') : title}</span>
        <span className="ml-auto shrink-0 text-[11px] text-white/80">{climb.avgGrad.toFixed(1)}%</span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-1 tabular-nums">
        <strong className="text-xl">{time === null ? distance : clock(time)}</strong>
        <span className="text-xs">{time === null ? t('world3d.climbAhead') : finish ? record ? title : t('world3d.climbComplete') : t('world3d.climbLeft', { distance })}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-1 text-[11px] font-medium tabular-nums text-white/80">
        <span>{t(trainer ? 'world3d.climbBest' : 'world3d.climbPractice')} {best === null ? record && time !== null ? clock(time) : '—' : clock(best)}</span>
        {delta !== null && <span className={delta <= 0 ? 'text-[#bdfa78]' : 'text-[#ffd59d]'}>{delta < 0 ? '−' : '+'}{clock(Math.abs(delta))}</span>}
        {!persistent && <span>{t('world3d.climbSession')}</span>}
      </div>
    </div>
  )
}
