import { useTranslation } from 'react-i18next'
import { Check, Coffee } from 'lucide-react'
import { useRefillPrefs } from '../../store/refill-prefs-store'

/**
 * "Food stops too": cafés, bakeries and shops on the map and in the FIT (spaced 15 km).
 * Off by default, kept on this device. The refill gap figures count food only when it is on
 */
export function FoodStopsChip({ className = '', role }: { className?: string; role?: 'menuitemcheckbox' }) {
  const { t } = useTranslation()
  const on = useRefillPrefs((s) => s.foodStops)
  const setFoodStops = useRefillPrefs((s) => s.setFoodStops)
  return (
    <button
      type="button"
      role={role}
      data-testid="food-stops-chip"
      aria-pressed={role ? undefined : on}
      aria-checked={role ? on : undefined}
      title={t('refill.foodStopsHint')}
      onClick={() => setFoodStops(!on)}
      className={`min-h-11 pointer-fine:min-h-8 px-3 shrink-0 inline-flex items-center gap-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
        on ? 'border-accent bg-accent/10 text-text-main' : 'border-border text-text-muted hover:text-text-main'
      } ${className}`}
    >
      {on ? <Check size={13} aria-hidden="true" /> : <Coffee size={13} aria-hidden="true" />}
      {t('refill.foodStops')}
    </button>
  )
}

/** The empty state when no water place is within 500 m: what is missing and what to do */
export function NoWaterNote({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const food = useRefillPrefs((s) => s.foodStops)
  return (
    <p data-testid="no-water" className={`text-[12.5px] text-text-muted ${className}`}>
      {t(food ? 'refill.noWaterFoodOn' : 'refill.noWater')}
    </p>
  )
}
