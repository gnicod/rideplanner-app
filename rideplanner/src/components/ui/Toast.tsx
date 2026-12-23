import { useSyncExternalStore } from 'react'
import { useRouteStore } from '../../store/route-store'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Toast as ToastItem } from '../../types'

const TYPE_ICONS = {
  success: <CheckCircle2 size={18} className="text-success" />,
  error: <AlertCircle size={18} className="text-danger" />,
  info: <Info size={18} className="text-info" />,
}

const PHONE_QUERY = '(max-width: 639.98px)'

function subscribePhone(onChange: () => void) {
  const mq = window.matchMedia(PHONE_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

function useIsPhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false)
}

const SECONDARY_BTN = 'pointer-events-auto shrink-0 rounded-xl border border-border bg-bg-card text-text-main text-[13px] font-semibold hover:border-accent/50 active:scale-[0.97] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const PRIMARY_BTN = 'pointer-events-auto shrink-0 rounded-xl bg-accent text-accent-foreground text-[13px] font-bold tracking-tight hover:brightness-95 active:scale-[0.97] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/**
 * Toasts never take a tap meant for the map: the stacks and the cards are
 * pointer-events-none, only their buttons take taps (a toast right above the sheet can sit
 * over a water point or the line: a tap on its text reaches the map). Phones: the cards are
 * as wide as their text (centred), right above the ride sheet (--map-bottom-inset, set by
 * MapArea), so they cover as little map as possible. A 'top' toast (the plan restore prompt) is a small chip at the top of the map,
 * between the menu and the map buttons, away from the route. Desktop: centred pills near the
 * bottom, 'top' ones included
 */
export function Toast() {
  const toasts = useRouteStore((s) => s.toasts)
  const isPhone = useIsPhone()

  if (toasts.length === 0) return null
  const top = isPhone ? toasts.filter((x) => x.placement === 'top') : []
  const bottom = isPhone ? toasts.filter((x) => x.placement !== 'top') : toasts

  return (
    <>
      {top.length > 0 && (
        <div
          data-testid="toast-top"
          className="fixed z-[200] flex flex-col items-center gap-2 pointer-events-none left-16 right-16 top-[calc(env(safe-area-inset-top,0px)+0.75rem)]"
          role="status"
          aria-live="polite"
        >
          {top.map((toast) => <TopChip key={toast.id} toast={toast} />)}
        </div>
      )}
      {bottom.length > 0 && (
        <div
          data-testid="toast-stack"
          className="fixed z-[200] flex flex-col items-center gap-2 sm:gap-3 pointer-events-none left-3 right-3 bottom-[calc(var(--map-bottom-inset,0px)+env(safe-area-inset-bottom,0px)+0.5rem)] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:bottom-[calc(var(--ride-bottom-inset,0px)+2rem)]"
          role="status"
          aria-live="polite"
        >
          {bottom.map((toast) => <ToastCard key={toast.id} toast={toast} />)}
        </div>
      )}
    </>
  )
}

function ToastCard({ toast }: { toast: ToastItem }) {
  const { t } = useTranslation()
  const removeToast = useRouteStore((s) => s.removeToast)
  return (
    <div
      data-toast-card
      className="pointer-events-none max-w-full flex items-center gap-3 bg-bg-card/90 backdrop-blur-xl border border-border pl-4 pr-1.5 py-1.5 sm:pl-5 sm:pr-2 sm:py-2 rounded-2xl shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 sm:min-w-[300px] sm:max-w-md"
    >
      <div className="shrink-0">{TYPE_ICONS[toast.type]}</div>
      <div className="flex-1 min-w-0 py-2 text-sm font-medium text-text-main leading-snug">
        {toast.message}
      </div>
      {/* The neutral choice first, then the primary one: never two magenta buttons */}
      {toast.secondaryAction && (
        <button
          data-testid="toast-secondary"
          onClick={() => { removeToast(toast.id); toast.secondaryAction?.onClick() }}
          className={`${SECONDARY_BTN} min-h-11 sm:min-h-9 px-3`}
        >
          {toast.secondaryAction.label}
        </button>
      )}
      {toast.action && (
        <button
          onClick={() => { removeToast(toast.id); toast.action?.onClick() }}
          className={`${PRIMARY_BTN} min-h-11 sm:min-h-9 px-4`}
        >
          {toast.action.label}
        </button>
      )}
      {/* Two choices: the primary one is the way out, no third button */}
      {!toast.secondaryAction && <button
        onClick={() => removeToast(toast.id)}
        className="pointer-events-auto shrink-0 w-11 h-11 sm:w-9 sm:h-9 -ml-1 rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-bg-main transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        aria-label={t('toast.dismiss')}
        title={t('toast.dismiss')}
      >
        <X size={16} />
      </button>}
    </div>
  )
}

/** Phones: the message on one short line, the choices under it (neutral first) */
function TopChip({ toast }: { toast: ToastItem }) {
  const { t } = useTranslation()
  const removeToast = useRouteStore((s) => s.removeToast)
  return (
    <div
      data-toast-card
      className="pointer-events-none w-full max-w-72 flex flex-col gap-1.5 bg-bg-card/95 backdrop-blur-xl border border-border px-2 pt-1.5 pb-2 rounded-2xl shadow-lg animate-in fade-in slide-in-from-top-2 duration-300"
    >
      <div className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-text-main leading-snug">
        <span className="shrink-0 [&>svg]:w-4 [&>svg]:h-4">{TYPE_ICONS[toast.type]}</span>
        <span className="min-w-0 truncate">{toast.message}</span>
        {!toast.secondaryAction && !toast.action && (
          <button
            onClick={() => removeToast(toast.id)}
            className="pointer-events-auto shrink-0 ml-auto w-8 h-8 rounded-lg flex items-center justify-center text-text-muted hover:text-text-main cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={t('toast.dismiss')}
            title={t('toast.dismiss')}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {(toast.secondaryAction || toast.action) && (
        <div className="flex gap-2">
          {toast.secondaryAction && (
            <button
              data-testid="toast-secondary"
              onClick={() => { removeToast(toast.id); toast.secondaryAction?.onClick() }}
              className={`${SECONDARY_BTN} flex-auto min-h-11 px-2 whitespace-nowrap`}
            >
              {toast.secondaryAction.label}
            </button>
          )}
          {toast.action && (
            <button
              onClick={() => { removeToast(toast.id); toast.action?.onClick() }}
              className={`${PRIMARY_BTN} flex-auto min-h-11 px-2 whitespace-nowrap`}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
