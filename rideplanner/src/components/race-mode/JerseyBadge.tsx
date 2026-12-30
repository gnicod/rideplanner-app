import { useTranslation } from 'react-i18next'
import { jerseyColours, type Jersey, type JerseyPalette } from '../../lib/race/jerseys'

const maglia = { yellow: 'Maglia rosa', green: 'Maglia ciclamino', polka: 'Maglia azzurra', white: 'Maglia bianca' }
const standing = { yellow: 'gc', green: 'pointsTab', polka: 'komTab', white: 'youngTab' }

/** Keep classification keys stable for race results and saved standings. */
export function JerseyBadge({ jersey, palette, size = 18, decorative = false }: { jersey: Jersey; palette?: JerseyPalette; size?: number; decorative?: boolean }) {
  const { t } = useTranslation()
  const dots = jersey === 'polka' && palette !== 'giro'
  const ink = jerseyColours(palette)
  const body = dots ? '#ffffff' : ink[jersey]
  const label = palette === 'giro' ? maglia[jersey] + ' · ' + t(`raceMode.${standing[jersey]}`) : t(`raceMode.${jersey}`)
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0" {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label, 'data-testid': `jersey-${jersey}` })}>
      <path d="M8 3 4 5.5 2 10l3 1.5V21h14v-9.5L22 10l-2-4.5L16 3c-.6 1.4-2.2 2.3-4 2.3S8.6 4.4 8 3Z" fill={body} stroke="#1d2330" strokeWidth="1.2" strokeLinejoin="round" />
      {dots && [[9, 9], [14, 8], [11, 13], [16, 13], [8, 17], [13, 18]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill={ink.polka} />)}
    </svg>
  )
}
