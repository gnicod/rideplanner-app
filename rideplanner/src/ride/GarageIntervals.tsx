import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { disconnectIntervals, linkPersonal, loadConnection, startIntervals, type Connection, type LinkFailure } from '../lib/indoor/intervals'
import type { TokenGetter } from '../lib/indoor/ride-sync'
import { BUTTON_SECONDARY, CARD, H2, HINT } from './ride-ui'

export function GarageIntervals() {
  const { getToken, isAuthenticated, user } = useAuth()
  if (!isAuthenticated || !user?.sub) return null
  return <LinkAccount key={user.sub} getToken={getToken} />
}

function LinkAccount({ getToken }: { getToken: TokenGetter }) {
  const { t } = useTranslation()
  const [connection, setConnection] = useState<Connection | null>(null)
  const [read, setRead] = useState(false)
  const [calendar, setCalendar] = useState(false)
  const [failure, setFailure] = useState<LinkFailure | null>(null)
  const [busy, setBusy] = useState(true)
  const initial = useRef<ReturnType<typeof loadConnection> | null>(null)

  useEffect(() => {
    let live = true
    initial.current ??= loadConnection(getToken)
    void initial.current.then(result => {
      if (!live) return
      setConnection(result.connection)
      setFailure(result.failure)
      setBusy(false)
    })
    return () => { live = false }
  }, [getToken])

  async function toggle() {
    if (busy) return
    setBusy(true)
    setFailure(null)
    if (!connection?.enabled) {
      const result = await loadConnection(getToken)
      setConnection(result.connection)
      setFailure(result.failure)
    } else if (connection.connected) {
      if (await disconnectIntervals(getToken)) {
        setConnection({ ...connection, connected: false, athleteId: undefined, calendarRead: false })
        setRead(false)
        setCalendar(false)
      } else setFailure('failed')
    } else if (await startIntervals(getToken, calendar, read)) return
    else setFailure('failed')
    setBusy(false)
  }

  async function personal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    form.reset()
    setBusy(true)
    setFailure(null)
    const result = await linkPersonal(getToken, String(fields.get('athleteId')).trim(), String(fields.get('apiKey')).trim(), read)
    if (result) setConnection(result)
    else setFailure('failed')
    setBusy(false)
  }

  if (!connection?.enabled) return (
    <section className={CARD + ' space-y-3 p-4'} data-testid="intervals-link" aria-busy={busy}>
      <h2 className={H2}>Intervals.icu</h2>
      <p role={failure ? 'alert' : 'status'} className="text-sm font-semibold">
        {t(busy ? 'rideApp.icu.checking' : 'rideApp.icu.unavailable')}
      </p>
      {!busy && <button type="button" className={BUTTON_SECONDARY} onClick={toggle}>
        {t('indoor.wkRetryBtn')}
      </button>}
    </section>
  )
  // The state nonce and sign-in session belong to the callback origin.
  const openRide = connection?.oauth && !connection.connected &&
    connection.oauthOrigin === 'https://ride.rideplanner.app' && location.origin !== connection.oauthOrigin
  const input = 'mt-1 block min-h-11 w-full rounded-lg border border-border bg-bg-sunken px-3 text-base'
  return (
    <section className={CARD + ' space-y-3 p-4'} data-testid="intervals-link" aria-busy={busy}>
      <h2 className={H2}>Intervals.icu</h2>
      <p role="status" className="text-sm font-semibold">
        {t(busy ? 'rideApp.icu.checking' : connection.connected ? 'rideApp.icu.connected' : 'rideApp.icu.disconnected')}
      </p>
      {failure && <p role="alert" className="text-sm font-semibold">{t('rideApp.icu.' + failure)}</p>}
      <p className={HINT}>{connection.connected
        ? t('rideApp.icu.linked', { id: connection.athleteId }) : t('rideApp.icu.hint')}</p>
      {connection?.oauth && <a href="/privacy" target="_blank" rel="noopener noreferrer" className="block text-sm text-accent underline">
        {t('rideApp.icu.privacy')}
      </a>}
      {openRide && <a className={BUTTON_SECONDARY} href="https://ride.rideplanner.app/ride/#/connections">
        {t('rideApp.icu.openRide')}
      </a>}
      {connection?.connected && !connection.calendarRead && <p className={HINT}>{t('rideApp.hub.relink')}</p>}
      {!openRide && connection && !connection.connected && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={read}
          onChange={event => setRead(event.target.checked)} />
        {t('rideApp.hub.readCalendar')}
      </label>}
      {!openRide && connection?.oauth && !connection.connected && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={calendar}
          onChange={event => setCalendar(event.target.checked)} />
        {t('rideApp.hub.permission')}
      </label>}
      {!openRide && (connection.connected || connection.oauth) &&
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={toggle}>
          {t(connection.connected ? 'rideApp.icu.disconnect' : 'rideApp.icu.connect')}
        </button>}
      {connection?.personal && !connection.oauth && !connection.connected &&
        <form className="grid gap-3 text-sm" autoComplete="off" onSubmit={personal}>
          <p className="text-text-muted">{t('rideApp.icu.personal')}</p>
          <label>{t('rideApp.icu.id')}<input className={input} name="athleteId" required autoCapitalize="none" spellCheck={false} /></label>
          <label>{t('rideApp.icu.key')}<input className={input} name="apiKey" type="password" autoComplete="off" required maxLength={256} /></label>
          <button type="submit" className={BUTTON_SECONDARY} disabled={busy}>{t('rideApp.icu.save')}</button>
        </form>}
    </section>
  )
}
