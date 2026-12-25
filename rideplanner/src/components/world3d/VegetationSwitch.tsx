import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { SwitchIndicator } from '../ui/SwitchIndicator'

export function VegetationSwitch({ checked, onChange, pending = false }: {
  checked: boolean
  onChange: (enabled: boolean) => void
  pending?: boolean
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={id}
      aria-describedby={id + '-hint'} data-testid="world3d-vegetation" onClick={() => onChange(!checked)}
      className="flex w-full min-h-12 items-center justify-between gap-3 rounded-xl border border-current/20 px-3 py-2.5 text-left">
      <span>
        <span id={id} className="block text-[14px] font-semibold">{t('world3d.vegetation')}</span>
        <span id={id + '-hint'} className="block text-[13px] leading-snug opacity-80">
          {t('world3d.vegetationHint')} {pending && t('world3d.vegetationPending')}
        </span>
      </span>
      <SwitchIndicator checked={checked} />
    </button>
  )
}
