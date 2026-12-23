import { useState } from 'react'
import { ArrowUp, CornerUpLeft, Earth, Mountain, Ship, Tent } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isCrossing } from '../../../packages/terrae-worlds'
import { destination, nextStop, titleOf, type AroundLeg, type Direction } from '../../lib/free-ride/around-world'
import { LEG_METRES } from '../../lib/free-ride/around-distance'

export function AroundSign({
  leg,
  m,
  paused,
  choose,
  rest,
}: {
  leg: AroundLeg
  m: number
  paused: boolean
  choose: (dir: Direction) => void
  rest: () => void
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const { dir, days, metres } = leg.journal
  const fork = leg.forkM - m
  const target = nextStop(leg.id, dir)
  const ferry = !isCrossing(target) && !isCrossing(leg.id)
  const showTurn = fork > 18 && (expanded || fork < 320)
  return (
    <div
      data-testid="around-sign"
      data-leg={leg.id}
      className="absolute left-1/2 top-3 z-10 w-max max-w-[calc(100%-7.5rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-white/20 bg-[#061a2d]/90 text-center text-xs text-white shadow-lg sm:text-sm"
    >
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-center gap-2 px-3"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <Earth className="shrink-0 text-[#76f6d5]" size={17} />
        <span className="truncate font-bold">
          {titleOf(leg.id)} → {titleOf(destination(leg.id, dir))}
        </span>
        {ferry ? <Ship size={15} aria-label={t('rideApp.around.ferry')} /> : <Mountain size={15} />}
      </button>
      {(expanded || showTurn) && (
        <div className="border-t border-white/20 px-3 py-2">
          <div className="tabular-nums text-[#b3dfec]">
            {t('rideApp.around.day', { n: days || 1 })} · {(metres / 1000).toFixed(1)} km
          </div>
          {showTurn && (
            <>
              <div className="my-1 text-[11px]">
                {t('rideApp.around.choice')} · {fork < 1000 ? Math.round(fork) + ' m' : (fork / 1000).toFixed(1) + ' km'}
              </div>
              <div className="flex gap-1">
                {([-1, 1] as const).map((d) => (
                  <button
                    type="button"
                    key={d}
                    aria-pressed={dir === d}
                    onClick={() => choose(d)}
                    className="flex min-h-12 flex-1 flex-col items-center justify-center rounded-lg border border-white/25 px-2 py-1 font-bold aria-pressed:bg-[#93f4d6] aria-pressed:text-[#072c32]"
                  >
                    {d === -1 ? <CornerUpLeft size={17} /> : <ArrowUp size={17} />}
                    {titleOf(destination(leg.id, d))}
                    <small>{((LEG_METRES[leg.id][d === 1 ? 0 : 1] - m) / 1000).toFixed(1)} km</small>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="mt-1">
            {ferry
              ? t('rideApp.around.ferry')
              : isCrossing(target)
                ? t('rideApp.around.via', { name: titleOf(target) })
                : t('rideApp.around.pass')}
          </div>
          {expanded && leg.saved && (
            <button
              type="button"
              className="mt-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-white/10"
              onClick={rest}
            >
              <Tent size={16} />
              {t('rideApp.around.rest')}
            </button>
          )}
        </div>
      )}
      {!leg.saved && (paused || expanded) && (
        <p role="status" className="max-w-64 px-3 pb-2">
          {t('rideApp.around.memory')}
        </p>
      )}
    </div>
  )
}

export function CrossingView({ from, to, metres, ready }: { from: string; to: string; metres: number; ready: boolean }) {
  const { t } = useTranslation()
  const ferry = !isCrossing(from) && !isCrossing(to)
  return (
    <div
      data-keep
      data-testid="around-transfer"
      role="status"
      className={`absolute inset-0 z-[6] flex flex-col items-center justify-center bg-[#082637] text-white transition-opacity duration-500 pointer-events-none ${ready ? 'opacity-0' : ''}`}
    >
      <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-[#96ecd9]">
        {ferry ? <Ship /> : <Mountain />}
        {t(ferry ? 'rideApp.around.ferry' : 'rideApp.around.pass')}
      </div>
      <svg className="my-4 w-full max-w-2xl" viewBox="0 0 640 130" aria-hidden="true">
        <circle cx="376" cy="58" r="44" fill="#ffbc60" />
        <path d="M0 94 79 56 135 75 250 5 296 48 330 27 399 91 492 41 640 96V124H0Z" fill="#427387" />
        <path d="m193 40 57-35 42 39-35-16-8 9-7-11-24 13 6-9z" fill="#e1f6fc" />
        <path d="M0 89 109 62 206 81 265 44 380 97 474 57 515 75 580 28 640 61V126H0Z" fill="#204b5a" />
        {ferry ? (
          <>
            <path d="M0 89H640V130H0Z" fill="#1e6e82" />
            <g fill="#f3f5e6">
              <path d="M263 86h114l-17 16h-85zm14-4V68h78l8 14zM298 65V54h34v11z" />
              <path d="M287 71h8v6h-8zm17 0h8v6h-8zm17 0h8v6h-8zm17 0h8v6h-8z" fill="#214566" />
              <path d="M310 51V40h12v11z" fill="#ff744a" />
            </g>
            <path d="M189 105h187m-267 6h122m12 6h101m52-15h83" stroke="#8bded4" strokeWidth="2" />
          </>
        ) : (
          <path
            d="M0 112q190-20 240-38t82-4q35 16-87 30t405 12"
            fill="none"
            stroke="#ffcc71"
            strokeWidth="3"
            strokeDasharray="9 6"
          />
        )}
      </svg>
      <h2 className="px-4 text-center font-display text-3xl font-semibold sm:text-5xl">
        {titleOf(from)} → {titleOf(to)}
      </h2>
      <p className="mt-4 text-sm text-[#9fcdde]">
        {(metres / 1000).toFixed(1)} km · {t('rideApp.around.name')}
      </p>
    </div>
  )
}
