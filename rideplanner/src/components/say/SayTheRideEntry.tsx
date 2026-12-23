import { RAIL_BUTTON } from '../ui/styles'
import { useTranslation } from 'react-i18next'
import { Bike, ChevronRight, MessageSquareText } from 'lucide-react'
import { useSayAvailability, useSayTheRide } from '../../store/say-the-ride-store'
import { useCheckStore } from '../../store/check-store'
import { useAuth } from '../../hooks/use-auth'
import { useBuildLoops } from '../../hooks/use-build-loops'
import { SayLoginReason, SentenceBox } from './SayTheRidePanel'

// "Say the ride" entries: the desktop start card's box, the phone start sheet's row and the
// rail button. Each renders nothing until the backend says the feature is on

/** The Route Check card sits where the panel opens: one card on the map at a time */
function openSay() {
  useCheckStore.getState().setOpen(false)
  useSayTheRide.getState().openPanel()
}

/** Desktop start card: the box itself (logged out: why it needs an account, and the login) */
export function SayStartBox() {
  const { t } = useTranslation()
  const availability = useSayAvailability()
  const { isAuthenticated, isLoading } = useAuth()
  const { ready, build } = useBuildLoops()
  if (availability !== 'on') return null
  const send = () => {
    useCheckStore.getState().setOpen(false)
    build()
  }
  return (
    <section data-testid="say-start-box" aria-labelledby="say-start-title" className="flex flex-col gap-2 px-1">
      <div className="flex items-center gap-2">
        <MessageSquareText size={16} className="text-accent shrink-0" aria-hidden="true" />
        <h4 id="say-start-title" className="text-[14px] font-semibold text-text-main">{t('say.title')}</h4>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{t('say.betaTag')}</span>
      </div>
      {!isAuthenticated && !isLoading ? (
        <SayLoginReason compact />
      ) : (
        <>
          <SentenceBox id="say-sentence-start" rows={2} onSubmit={send} />
          <button
            type="button"
            data-testid="say-start-build"
            onClick={send}
            disabled={!ready}
            className="self-start min-h-11 inline-flex items-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover disabled:opacity-60"
          >
            <Bike size={16} />
            {t('say.build')}
          </button>
        </>
      )}
    </section>
  )
}

/** Phone start sheet: one row (two lines at 360 px), the panel opens over the map */
export function SayStartRow() {
  const { t } = useTranslation()
  const availability = useSayAvailability()
  if (availability !== 'on') return null
  return (
    <button
      type="button"
      data-testid="say-start-row"
      onClick={openSay}
      className="w-full min-h-14 flex items-center gap-3 px-2 py-2 rounded-control text-left hover:bg-bg-sunken transition-colors"
    >
      <span className="w-9 h-9 rounded-control bg-bg-sunken text-text-main flex items-center justify-center shrink-0" aria-hidden="true"><MessageSquareText size={17} /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] font-semibold leading-tight text-text-main">{t('say.title')}</span>
        <span className="block mt-0.5 text-[12px] leading-snug text-text-muted truncate">{t('say.rowHint')}</span>
      </span>
      <ChevronRight size={16} className="text-text-muted shrink-0" aria-hidden="true" />
    </button>
  )
}

/** The rail: opens the panel (on phones the menu closes first, the panel is on the map) */
export function SayRailButton({ onPicked }: { onPicked?: () => void }) {
  const { t } = useTranslation()
  const availability = useSayAvailability()
  const open = useSayTheRide((s) => s.open)
  if (availability !== 'on') return null
  const full = t('say.title')
  const short = t('say.rail')
  return (
    <button
      type="button"
      data-testid="rail-say"
      className={RAIL_BUTTON}
      onClick={() => { onPicked?.(); openSay() }}
      title={full}
      aria-label={full.toLowerCase().includes(short.toLowerCase()) ? full : `${short}, ${full}`}
      aria-expanded={open}
    >
      <MessageSquareText size={20} />
      <span className="text-xs leading-none max-w-full truncate px-0.5" aria-hidden="true">{short}</span>
    </button>
  )
}
