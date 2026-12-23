import { useTranslation } from 'react-i18next'
import { ExternalLink, Spline } from 'lucide-react'
import { useRaceRoad } from '../../hooks/use-race-road'
import { roadFitCount, roadLangOf } from '../../lib/road-export'

/**
 * The Check card's road features row on a race line (council 22, RF2): "Road features · 306
 * mapped · 24 in final 20 km" and "See list", which opens the race page's full list (km by km, with the honest
 * states) in a new tab. Nothing on any other route. Neutral glyph, no colour, no score
 */
export function RoadFeaturesRow() {
  const { t, i18n } = useTranslation()
  const race = useRaceRoad()
  if (!race || race.road.listed === 0) return null
  const lang = roadLangOf(i18n.language)
  const inFinal = roadFitCount(race.road)
  const href = race.pageBase ? `${race.pageBase[lang]}/${race.slug}/road` : null
  const label = (
    <span className="flex-1 min-w-0 flex items-center gap-2">
      <Spline size={15} className="shrink-0 text-text-muted" aria-hidden="true" />
      <span className="min-w-0 truncate">
        <span className="font-semibold">{t('roadFeatures.title')}</span>
        <span className="text-text-muted tabular-nums"> · {t('roadFeatures.countMapped', { n: race.road.listed })}</span>
        {/* The FIT's count (one point per spot, the toggle in Export and share says the same) */}
        {inFinal > 0 && <span className="text-text-muted tabular-nums"> · {t('roadFeatures.inFinal', { n: inFinal })}</span>}
      </span>
    </span>
  )
  if (!href) {
    return <p data-testid="check-road-features" className="min-h-11 flex items-center text-[13px] text-text-main">{label}</p>
  }
  return (
    <a
      data-testid="check-road-features"
      href={href}
      target="_blank"
      rel="noopener"
      className="min-h-11 flex items-center gap-2 px-3 rounded-control border border-border text-[13px] text-text-main hover:bg-bg-main"
    >
      {label}
      <span className="shrink-0 inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent">
        {t('roadFeatures.seeList')}
        <ExternalLink size={12} aria-hidden="true" />
      </span>
    </a>
  )
}
