import { useTranslation } from 'react-i18next'
import type { ResultLine } from '../../lib/race/race-view'

export function TeamReport({ report }: { report: NonNullable<ResultLine['report']> }) {
  const { t } = useTranslation()
  return <section className="mx-2 mb-3 rounded-xl border border-border p-3 text-sm">
    <div className="flex justify-between gap-2 font-semibold">
      <span>{report.position === 1 ? t('raceMode.ds.won') : '#' + report.position} · {report.name}</span>
      <span>{t('raceMode.ds.rating')} {report.rating}/10</span>
    </div>
    <p className="my-1 text-text-muted">{t('raceMode.ds.stats', { ...report })}</p>
    {t('raceMode.ds.trust')} {report.previous} → {report.hierarchy.trust}/100
    {report.wins !== undefined && <> · {t('raceMode.ds.wins')} {report.wins}</>}
  </section>
}
