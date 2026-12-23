import { useTranslation } from 'react-i18next'
import { JERSEY_COLOURS, type Jersey } from '../../lib/race/jerseys'

/** A small jersey: yellow, green, white with red dots, or white (with its name for screen readers; `decorative` beside its own label) */
export function JerseyBadge({ jersey, size = 18, decorative = false }: { jersey: Jersey; size?: number; decorative?: boolean }) {
  const { t } = useTranslation()
  const body = jersey === 'polka' ? '#ffffff' : JERSEY_COLOURS[jersey]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0" {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t(`raceMode.${jersey}`), 'data-testid': `jersey-${jersey}` })}>
      <path d="M8 3 4 5.5 2 10l3 1.5V21h14v-9.5L22 10l-2-4.5L16 3c-.6 1.4-2.2 2.3-4 2.3S8.6 4.4 8 3Z" fill={body} stroke="#1d2330" strokeWidth="1.2" strokeLinejoin="round" />
      {jersey === 'polka' && [[9, 9], [14, 8], [11, 13], [16, 13], [8, 17], [13, 18]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill={JERSEY_COLOURS.polka} />)}
    </svg>
  )
}
