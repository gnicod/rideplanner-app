import { CornerUpLeft, CornerUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { JunctionAhead, Side } from '../../lib/free-ride/turns'

// Free ride turns (slice 2): Left and Right at the screen's edges, thumb-sized, about 300 m
// before a junction with a side road. Optional: no press is straight on, nothing waits for one
// (founder, 2026-10-11). Mid-height at the edges: the road and the rider stay clear in the middle,
// under the map column and above the bottom strip
const BTN = 'pointer-events-auto flex h-[76px] w-[76px] flex-col items-center justify-center gap-0.5 rounded-2xl bg-[rgba(14,17,23,0.72)] text-[#f6f7fa] shadow-[0_1px_6px_rgba(0,0,0,0.35)] border-2 border-transparent aria-pressed:border-white aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-2 focus-visible:outline-white sm:h-[68px] sm:w-[68px]'

/** Distance to the junction as the buttons say it: metres to the ten, kilometres past 1 km */
function useDistance(): (m: number) => string {
  const { t } = useTranslation()
  return (m) => (m >= 1000 ? t('world3d.turnInKm', { km: (m / 1000).toFixed(1) }) : t('world3d.turnInM', { m: Math.max(10, Math.round(m / 10) * 10) }))
}

export function TurnButtons({ ahead, version, onTurn }: { ahead: JunctionAhead; version: number; onTurn: (side: Side) => void }) {
  const { t } = useTranslation()
  const distance = useDistance()
  const m = Math.max(10, Math.round(ahead.aheadM / 10) * 10)
  const button = (side: Side) => {
    const on = ahead.picked === side
    const Icon = side === 'left' ? CornerUpLeft : CornerUpRight
    return (
      <button
        type="button"
        data-keep
        className={BTN}
        aria-pressed={on}
        aria-label={t(side === 'left' ? 'world3d.turnLeft' : 'world3d.turnRight')}
        onClick={() => onTurn(side)}
      >
        <Icon size={28} strokeWidth={2.5} aria-hidden="true" />
        <span className="text-[13px] font-bold leading-none">{t(side === 'left' ? 'world3d.turnLeftShort' : 'world3d.turnRightShort')}</span>
        <span className="text-[11px] leading-none tabular-nums opacity-90" data-testid="free-ride-turn-in">{distance(ahead.aheadM)}</span>
      </button>
    )
  }
  return (
    <div
      role="group"
      aria-label={t('world3d.turnsAhead')}
      data-testid="free-ride-turns"
      data-path-version={version}
      data-ahead-m={Math.round(ahead.aheadM)}
      className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-between px-2 pointer-events-none font-sans sm:px-4"
    >
      <div className="w-[76px] sm:w-[68px]">{ahead.left && button('left')}</div>
      <p role="status" className="sr-only">
        {ahead.picked ? t(ahead.picked === 'left' ? 'world3d.turningLeft' : 'world3d.turningRight', { m }) : ''}
      </p>
      <div className="w-[76px] sm:w-[68px]">{ahead.right && button('right')}</div>
    </div>
  )
}
