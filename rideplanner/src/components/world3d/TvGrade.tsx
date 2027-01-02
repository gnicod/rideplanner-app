import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import './tv-display.css'

/** One signed reading beside the on-air group. The wedge also shows direction. */
export const TvGrade = memo(function TvGrade({ percent }: { percent: number }) {
  const { t, i18n } = useTranslation()
  const format = useMemo(() => new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero',
  }), [i18n.language])
  if (!Number.isFinite(percent)) return null
  const label = format.format(percent) + '%'
  const color = percent < 0 ? '#79dfff' : percent >= 9.5 ? '#ff9079' : percent >= 5 ? '#ffd05e' : '#dafa20'
  return (
    <em className="ride-tv-grade" title={t('world3d.grade')} data-testid="tv-grade">
      <svg viewBox="0 0 24 16" aria-hidden="true" fill={color}>
        <path d={percent > 0 ? 'M1 15 23 1V15Z' : percent < 0 ? 'M1 1 23 15H1Z' : 'M1 10H23V15H1Z'} />
      </svg>
      {label}
    </em>
  )
})
