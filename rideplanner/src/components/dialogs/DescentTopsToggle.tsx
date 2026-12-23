import { useTranslation } from 'react-i18next'
import { TrendingDown } from 'lucide-react'
import type { POI } from '../../types'

interface Props {
  checked: boolean
  /** The course points it adds ("Desc 12k -7.1%"), listed while on */
  pois: POI[]
  onToggle: () => void
}

/**
 * "Descent tops" in Export and share -> Files, off by default: one course point per descent
 * top with its length and average gradient. Same row look as the final sectors toggle
 */
export function DescentTopsToggle({ checked, pois, onToggle }: Props) {
  const { t } = useTranslation()
  return (
    <div className="rounded-control border border-border">
      <div className="min-h-11 flex items-center gap-2 pl-3 pr-1.5">
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={checked}
          data-testid="descent-tops-toggle"
          onClick={onToggle}
          className="flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded-md"
        >
          <span
            aria-hidden="true"
            className={`w-8 h-5 shrink-0 rounded-full p-0.5 flex transition-colors ${checked ? 'bg-accent justify-end' : 'bg-bg-sunken justify-start border border-border'}`}
          >
            <span className="w-3.5 h-3.5 rounded-full bg-bg-card shadow-sm" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-1 text-[13px] font-medium leading-tight">
              <TrendingDown size={13} className="text-text-muted shrink-0" aria-hidden="true" />
              {t('descent.fitTops')}
            </span>
            <span className="block text-[12px] text-text-muted leading-tight">
              {t('descent.fitTopsHint', { count: pois.length })}
            </span>
          </span>
        </button>
      </div>
      {checked && pois.length > 0 && (
        <ol data-testid="descent-tops-list" className="mx-3 mb-2 pt-1.5 border-t border-border flex flex-col gap-1">
          {pois.map((p) => (
            <li key={p.id} data-testid="descent-tops-row" className="flex items-baseline gap-2 text-[12px] leading-tight">
              <span className="w-28 shrink-0 font-mono text-[11px] font-semibold text-text-main">{p.name}</span>
              <span className="flex-1 min-w-0 text-text-muted tabular-nums">km {(p.distanceAlongRoute / 1000).toFixed(1)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
