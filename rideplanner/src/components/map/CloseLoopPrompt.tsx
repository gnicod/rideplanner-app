import { Repeat } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { closeLoop } from '../../lib/close-loop-actions'
import { ConfirmDialog } from '../ui/ConfirmDialog'

/**
 * A tap on or next to the start, with a course to come back from: "Close the loop?" rather
 * than a second point dropped on A. Yes routes the last leg back to A with the current
 * profile (a real route, with Undo); Not now adds nothing
 */
export function CloseLoopPrompt({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const profile = useRouteStore((s) => s.routingProfile)
  return (
    <ConfirmDialog
      title={t('loop.askTitle')}
      body={t('loop.askBody', { profile: t(`plan.profileShort.${profile}`) })}
      icon={<Repeat size={17} className="text-accent" aria-hidden="true" />}
      confirmLabel={t('loop.action')}
      cancelLabel={t('loop.notNow')}
      onConfirm={() => { onClose(); closeLoop() }}
      onCancel={onClose}
    />
  )
}
