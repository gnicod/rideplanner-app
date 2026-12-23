import { Spline } from 'lucide-react'

interface Props {
  testId: string
  checked: boolean
  title: string
  /** What it adds, counted from what goes in ("54 course points…", "40 of 54 in the file…") */
  hint: string
  onToggle: () => void
  role?: 'menuitemcheckbox'
}

/**
 * A race line's road features in Export and share (council 22, RF2): the FIT's course points or
 * the roadbook's page, off by default. Same row look as the descent tops toggle; a neutral
 * glyph, never a warning shape. The whole row is the 44 px target
 */
export function RoadFeaturesToggle({ testId, checked, title, hint, onToggle, role = 'menuitemcheckbox' }: Props) {
  return (
    <div className="rounded-control border border-border">
      <div className="min-h-11 flex items-center gap-2 pl-3 pr-1.5">
        <button
          type="button"
          role={role}
          aria-checked={checked}
          data-testid={testId}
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
              <Spline size={13} className="text-text-muted shrink-0" aria-hidden="true" />
              {title}
            </span>
            <span data-testid={`${testId}-hint`} className="block text-[12px] text-text-muted leading-tight tabular-nums">{hint}</span>
          </span>
        </button>
      </div>
    </div>
  )
}
