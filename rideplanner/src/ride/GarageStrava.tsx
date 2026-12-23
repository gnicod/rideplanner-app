import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConnectStrava } from '../components/indoor/ConnectStrava'
import { useAuth } from '../hooks/use-auth'
import { connectStrava, disconnectStrava, finishStravaLink, stravaStatus, type StravaStatus } from '../lib/indoor/strava'
import type { TokenGetter } from '../lib/indoor/ride-sync'
import { BUTTON_SECONDARY, CARD, H2, HINT } from './ride-ui'

async function load(getToken: TokenGetter) {
  const result = await finishStravaLink(getToken, null)
  const status = result === 'linked' ? { enabled: true, connected: true } : await stravaStatus(getToken)
  return { status, result }
}

export function GarageStrava() {
  const { getToken } = useAuth()
  const { t } = useTranslation()
  const [status, setStatus] = useState<StravaStatus | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<'denied' | 'failed' | null>(null)
  // StrictMode can run the effect twice. Share only this account's initial exchange.
  const initial = useRef<ReturnType<typeof load> | null>(null)
  useEffect(() => {
    let live = true
    initial.current ??= load(getToken)
    void initial.current.then(({ status, result }) => {
      if (!live) return
      setStatus(status)
      setBusy(false)
      if (!status?.connected && (result === 'denied' || result === 'failed')) setError(result)
    })
    return () => { live = false }
  }, [getToken])

  async function act() {
    if (busy) return
    setBusy(true)
    setError(null)
    if (!status?.enabled) setStatus(await stravaStatus(getToken))
    else if (status.connected) {
      if (await disconnectStrava(getToken)) setStatus({ ...status, connected: false })
      else setError('failed')
    } else if (await connectStrava(getToken, null)) return
    else setError('failed')
    setBusy(false)
  }

  return <section className={CARD + ' space-y-3 p-4'} data-testid="strava-link" aria-busy={busy} aria-labelledby="strava-title">
    <h2 className={H2} id="strava-title">Strava</h2>
    <p role="status" className="text-sm font-semibold">
      {t(busy ? 'indoor.stravaChecking' : !status?.enabled ? 'indoor.stravaUnavailable' :
        status.connected ? 'indoor.stravaLinked' : 'indoor.stravaUnlinked')}
    </p>
    {status?.enabled && <p className={HINT}>{t('indoor.stravaAccountConsent')}</p>}
    {error && <p role="alert" className="text-sm">
      {t(error === 'denied' ? 'indoor.stravaDenied' : 'indoor.stravaAccountFailed')}
    </p>}
    {status?.enabled && !status.connected ? <ConnectStrava disabled={busy} onClick={act} /> :
      (!busy || status) && <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={act}>
        {t(status?.connected ? 'indoor.stravaDisconnect' : 'indoor.stravaCheck')}
      </button>}
  </section>
}
