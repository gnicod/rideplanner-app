import { BUTTON_COMPACT, FOCUS } from './styles'
import { useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ConfirmDialogProps {
  title: string
  body: string
  /** Small muted line under the body, e.g. the route name */
  detail?: string
  icon?: ReactNode
  confirmLabel: string
  cancelLabel: string
  /** `danger` for destructive confirms (revoking links) */
  tone?: 'accent' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}

/** Bottom sheet on phones, centered card on larger screens. Portaled: the sidebar is transformed on mobile */
export function ConfirmDialog({ title, body, detail, icon, confirmLabel, cancelLabel, tone = 'accent', onConfirm, onCancel }: ConfirmDialogProps) {
  const id = useId()
  const confirmClass = tone === 'danger'
    ? 'bg-danger text-text-inverse hover:bg-danger/90'
    : 'bg-accent text-accent-foreground hover:bg-accent-hover'

  return createPortal(
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-scrim/45" onClick={onCancel} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className="relative bg-bg-card border border-border rounded-t-sheet sm:rounded-card shadow-float w-full sm:max-w-sm p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-3"
      >
        <h2 id={`${id}-title`} className="text-base font-semibold text-text-main flex items-center gap-2">
          {icon} {title}
        </h2>
        <p id={`${id}-body`} className="text-sm text-text-main leading-relaxed">{body}</p>
        {detail && <p className="text-xs text-text-muted truncate">{detail}</p>}
        <div className="flex gap-2 mt-1">
          <button
            onClick={onCancel}
            className={BUTTON_COMPACT + ' flex-1'}
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 min-h-11 px-4 rounded-control text-sm font-semibold transition-colors ${FOCUS} ${confirmClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
