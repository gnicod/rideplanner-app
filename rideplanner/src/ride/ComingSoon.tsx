import { TAB_TITLE } from './ride-ui'
import { useTranslation } from 'react-i18next'

/** /ride/ without ?ff=rideapp: what is coming, and the way back to the planner */
export function ComingSoon() {
  const { t } = useTranslation()
  return (
    <main className="min-h-dvh bg-bg-main text-text-main flex items-center justify-center px-6">
      <div className="max-w-sm text-center" data-testid="ride-coming-soon">
        <img src="/ride/icon.svg" alt="" className="mx-auto size-10" />
        <p className="mt-4 text-[13px] font-semibold uppercase tracking-[0.08em] text-text-muted">{t('rideApp.appName')}</p>
        <h1 className={TAB_TITLE + ' mt-1'}>{t('rideApp.soonTitle')}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-text-muted">{t('rideApp.soonBody')}</p>
        <a
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-[10px] bg-accent px-5 text-[15px] font-semibold text-accent-foreground hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t('rideApp.backToPlanner')}
        </a>
      </div>
    </main>
  )
}
