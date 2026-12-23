import { useTranslation } from 'react-i18next'
import { MonitorPlay, X } from 'lucide-react'
import { exitPresent } from '../../hooks/use-present-mode'

const KEY = 'inline-flex items-center justify-center min-w-7 h-7 px-1.5 rounded-md border border-border-strong bg-bg-sunken font-sans text-[13px] font-semibold text-text-main'

/**
 * Present mode's only chrome: what the keys do, and a way out for a mouse. Top centre,
 * clear of the route (the map fit pads for it)
 */
export function PresentBar() {
  const { t } = useTranslation()
  return (
    <div className="absolute top-4 inset-x-0 z-10 flex justify-center pointer-events-none">
      <div
        role="region"
        aria-label={t('present.title')}
        data-testid="present-bar"
        className="pointer-events-auto flex items-center gap-4 h-14 pl-4 pr-2 rounded-card border border-border bg-bg-card/92 backdrop-blur-[12px] shadow-float text-[15px] text-text-main"
      >
        <span className="flex items-center gap-2 font-semibold">
          <MonitorPlay size={18} className="text-accent" aria-hidden="true" />
          {t('present.title')}
        </span>
        <span className="flex items-center gap-1.5 text-text-muted">
          <kbd className={KEY} aria-label={t('present.keyPrev')}>←</kbd>
          <kbd className={KEY} aria-label={t('present.keyNext')}>→</kbd>
          <span className="ml-1">{t('present.climbKeys')}</span>
        </span>
        <span className="flex items-center gap-1.5 text-text-muted">
          <kbd className={KEY}>Esc</kbd>
          <span>{t('present.escKey')}</span>
        </span>
        <button
          type="button"
          onClick={exitPresent}
          className="h-10 px-3 flex items-center gap-1.5 rounded-control border border-border text-[14px] font-semibold hover:border-accent/60 hover:text-accent transition-colors"
        >
          <X size={16} aria-hidden="true" />
          {t('present.exit')}
        </button>
      </div>
    </div>
  )
}
