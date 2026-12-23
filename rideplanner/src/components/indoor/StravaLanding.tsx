import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/use-auth'
import { finishStravaLink } from '../../lib/indoor/strava'
import { registerIndoorStrings } from './strings'
import { ArrowLeft } from 'lucide-react'
import { CARD } from '../../ride/ride-ui'
import { ReviewLoading } from './StravaReview'
import { StravaButton } from './StravaButton'

// A saved ride is addressable after OAuth, a reload or reopening the activity log.
// Establishing a connection never authorizes a transfer by itself.
export default function StravaLanding({ rideId }: { rideId: string }) {
  registerIndoorStrings()
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const started = useRef(false)
  const [link, setLink] = useState<Awaited<ReturnType<typeof finishStravaLink>>>()
  useEffect(() => {
    if (started.current) return
    started.current = true
    void finishStravaLink(getToken, rideId).then(setLink)
  }, [getToken, rideId])
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [])
  return <main className="mx-auto flex min-h-full max-w-[36rem] flex-col px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-6" data-testid="strava-landing">
    <div className="mt-[clamp(0px,calc(35svh_-_12rem),9rem)]">
      <div className="mb-3 flex items-center justify-between">
        <a className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-text-muted hover:text-text-main focus-visible:outline-2 focus-visible:outline-accent" href="#/progress/activities">
          <ArrowLeft size={18} aria-hidden="true" />{t('rideApp.progress.activities')}
        </a>
        <div className="flex items-center gap-2 font-display text-lg font-semibold">
          <img alt="" src="/ride/icon.svg" width="26" height="26" />{t('rideApp.appName')}
        </div>
      </div>
      <section className={CARD + ' overflow-hidden shadow-2xl shadow-black/20'}>
        <h1 ref={title} tabIndex={-1} className="border-b border-border px-5 py-4 text-sm font-semibold text-orange-400 outline-none sm:px-8">
          {t('rideApp.history.strava.open')}
        </h1>
        {(!rideId || !isAuthenticated || link === 'failed' || link === 'denied') &&
          <p role="alert" className="bg-orange-400/10 px-5 py-3 text-sm sm:px-8">{t(link === 'denied' ? 'indoor.stravaDenied' : 'indoor.stravaLinkFailed')}</p>}
        {rideId && isAuthenticated && (link === undefined ? <ReviewLoading /> :
          <StravaButton getToken={getToken} rideId={rideId} detail />)}
      </section>
    </div>
  </main>
}
