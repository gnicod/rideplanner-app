import { useTranslation } from 'react-i18next'
import type { ShifterView } from '../../lib/indoor/shifter'
import { typeCode } from '../../lib/indoor/zwift-click'

/**
 * The Click's debug line (first real-Click tests): how many frames came in and the last type,
 * so the rider sees at a glance whether the Click sends anything at all
 */
export function ShifterFrames({ sh, className = '' }: { sh: ShifterView; className?: string }) {
  const { t } = useTranslation()
  const n = sh.frames ?? 0
  const text = n === 0 || sh.lastType === null || sh.lastType === undefined
    ? t('indoor.shifterNoFrames')
    : t('indoor.shifterFrames', { n, type: typeCode(sh.lastType) })
  return <p className={className} data-testid="indoor-shifter-frames">{text}{sh.encrypted ? ` · ${t('indoor.encryptedMode')}` : ''}</p>
}
