import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TrainingLoad } from '../lib/indoor/intervals'
import { hrefFor } from './use-hash-route'

export function LoadSummary({ load }: { load: TrainingLoad }) {
  const { t, i18n } = useTranslation()
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  if (load.ctl === null && load.atl === null) return null
  return (
    <a className="block border-t border-border py-4 hover:text-accent" data-testid="today-load"
      href={hrefFor({ name: 'home', page: 'progress' })}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <h2 className="font-semibold">{t('rideApp.history.load')}</h2>
        <span className="flex items-center gap-1 text-sm font-medium text-accent">
          {t('rideApp.navProgress')}<ChevronRight size={15} aria-hidden="true" />
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-3 divide-x divide-border text-center">
        {(['form', 'ctl', 'atl'] as const).map(key => (
          <div key={key}>
            <dt className="text-xs text-text-muted">{t('rideApp.history.' + key)}</dt>
            <dd className={'mt-1 font-display text-2xl font-semibold tabular-nums ' + (key === 'ctl' ? 'text-sky-300' : key === 'atl' ? 'text-violet-300' : '')}>
              {load[key] === null ? '—' : number.format(load[key])}
            </dd>
          </div>
        ))}
      </dl>
    </a>
  )
}
