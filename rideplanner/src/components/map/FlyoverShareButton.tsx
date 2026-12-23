import { Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useReliefStore } from '../../store/relief-store'
import { flyKm } from '../../lib/fly-link'

interface Props {
  /** 'bar': the labelled desktop button at the bar's right end; 'menu': the last row of the phone ⋯ menu */
  variant: 'bar' | 'menu'
  className?: string
  /** Called after the dialog opened, e.g. to close the ⋯ menu it sits in */
  onDone?: () => void
}

const BAR = 'h-11 shrink-0 px-3 rounded-control border border-border items-center justify-center gap-1.5 text-[13px] font-semibold text-text-main hover:bg-bg-sunken active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-accent'
const MENU = 'w-full min-h-11 px-3 rounded-control flex items-center gap-2 text-left text-[14px] font-semibold text-text-main hover:bg-bg-sunken'

/**
 * The flight's Share: pauses, then opens Export and share on Links with "Open 3D at km N"
 * ticked (the same links, expiry and counters; no second dialog)
 */
export function FlyoverShareButton({ variant, className = '', onDone }: Props) {
  const { t } = useTranslation()
  const share = () => {
    const s = useRouteStore.getState()
    s.setFlyoverPlaying(false)
    // The sender's factor as the map shows it now: the link's view gets the same relief
    const relief = s.flyoverLink?.relief ?? useReliefStore.getState().relief
    s.openExportShare({ section: 'links', fly: { km: flyKm(s.flyoverDistanceM), relief } })
    onDone?.()
  }
  return (
    <button
      type="button"
      role={variant === 'menu' ? 'menuitem' : undefined}
      data-testid={`flyover-share-${variant}`}
      onClick={share}
      title={t('flyover.shareHint')}
      className={`${variant === 'menu' ? MENU : BAR} ${className}`}
    >
      <Share2 size={16} aria-hidden="true" />
      <span>{t('flyover.share')}</span>
    </button>
  )
}
