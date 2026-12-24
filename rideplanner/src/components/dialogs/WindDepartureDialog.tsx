import { useEffect, useRef, useState } from 'react'
import { Wind, X, Loader } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { refreshWind } from '../../hooks/use-ride-times'
import { defaultDeparture } from '../../lib/ride-eta'
import { accountsEnabled } from '../../lib/access'
import { useAuth } from '../../hooks/use-auth'
import { BUTTON_PRIMARY, FIELD, SECTION_TITLE } from '../ui/styles'

function localTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function WindDepartureDialog() {
  const open = useRouteStore(s => s.showWindDepartureDialog)
  const hasRoute = useRouteStore(s => s.routeCoords.length > 1)
  if (!open || !hasRoute) return null
  return <WindDepartureForm />
}

function WindDepartureForm() {
  const { t } = useTranslation()
  const { isAuthenticated, login } = useAuth()
  const close = useRouteStore(s => s.setShowWindDepartureDialog)
  const loading = useRouteStore(s => s.isLoadingWind)
  const [value, setValue] = useState(() => localTime(useRouteStore.getState().departureTime ?? defaultDeparture()))
  const [failed, setFailed] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const trigger = document.activeElement
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close(false) }
    const outside = (e: PointerEvent) => { if (!form.current?.contains(e.target as Node)) close(false) }
    window.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    form.current?.focus()
    return () => {
      window.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [close])

  async function submit() {
    const departure = new Date(value)
    if (!Number.isFinite(departure.getTime()) || loading) return
    const state = useRouteStore.getState()
    // Never use a previous departure's forecast if the replacement fails.
    state.setDepartureTime(departure)
    state.setWindData(null)
    setFailed(false)
    await refreshWind(() => setFailed(true))
    if (form.current && useRouteStore.getState().windData) close(false)
  }

  return (
    <form role="dialog" aria-labelledby="wind-title" data-testid="wind-setup" ref={form} tabIndex={-1}
      onSubmit={e => { e.preventDefault(); void submit() }}
      className="absolute z-40 left-3 right-3 top-16 sm:left-auto sm:right-20 sm:top-5 sm:w-80 max-h-[calc(100dvh-6rem)] overflow-auto bg-bg-card border border-border rounded-card shadow-float p-4 text-text-main outline-none">
      <div className="flex items-center gap-2">
        <Wind size={19} className="text-accent" />
        <h2 className={SECTION_TITLE} id="wind-title">{t('wind.dialogTitle')}</h2>
        <button type="button" className="size-11 -mr-2 ml-auto grid place-items-center text-text-muted hover:text-text-main" onClick={() => close(false)} aria-label={t('wind.cancel')}><X size={18} /></button>
      </div>
      <p className="mt-1 mb-3 text-[13px] leading-relaxed text-text-muted">{t('wind.hint')}</p>
      {isAuthenticated ? (
        <>
          <label className="text-sm">{t('wind.departureLabel')}
            <input type="datetime-local" required value={value} onChange={e => setValue(e.target.value)} className={FIELD + ' mt-1.5'} />
          </label>
          {failed && <p role="alert" className="mt-3 text-sm text-warning">{t('wind.error')}</p>}
          <button type="submit" className={BUTTON_PRIMARY + ' w-full mt-4'} disabled={loading || !value}>
            {loading && <Loader size={16} className="animate-spin" />}{t(loading ? 'wind.loading' : failed ? 'wind.refresh' : 'wind.fetch')}
          </button>
        </>
      ) : (
        <>
          <p role="status" className="text-sm">{t('wind.account')}</p>
          {accountsEnabled && <button type="button" className={BUTTON_PRIMARY + ' w-full mt-4'} onClick={login}>{t('auth.login')}</button>}
        </>
      )}
    </form>
  )
}
