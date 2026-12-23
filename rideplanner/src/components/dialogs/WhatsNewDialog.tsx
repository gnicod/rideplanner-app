import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CHANGELOG, localizedEntry } from '../../config/changelog'
import type { ChangelogEntry, ChangelogType } from '../../config/changelog'

interface WhatsNewDialogProps {
  onClose: () => void
}

const BADGE_CLASSES: Record<ChangelogType, string> = {
  new: 'bg-accent-soft text-accent',
  improved: 'bg-info/10 text-info',
  fixed: 'bg-success/10 text-success',
}

function groupByDate(entries: ChangelogEntry[]): [string, ChangelogEntry[]][] {
  const groups = new Map<string, ChangelogEntry[]>()
  for (const entry of entries) {
    const list = groups.get(entry.date) ?? []
    list.push(entry)
    groups.set(entry.date, list)
  }
  return [...groups.entries()]
}

export function WhatsNewDialog({ onClose }: WhatsNewDialogProps) {
  const { t, i18n } = useTranslation()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const formatDate = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })

  // Portal to body: the toolbar lives in a transformed <aside>, which would
  // otherwise become the containing block for this fixed overlay on mobile
  return createPortal(
    <div
      className="fixed inset-0 bg-scrim/45 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="bg-bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 pb-4 border-b border-border">
          <h2 id="whats-new-title" className="text-xl font-semibold text-text-main flex items-center gap-2">
            <Sparkles size={20} className="text-accent" />
            {t('whatsNew.title')}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-bg-main rounded-lg transition-colors text-text-muted"
            title={t('whatsNew.close')}
            aria-label={t('whatsNew.close')}
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto p-6 pt-4 space-y-6">
          {groupByDate(CHANGELOG).map(([date, entries]) => (
            <section key={date}>
              <h3 className="text-label font-medium text-text-muted mb-3">
                {formatDate(date)}
              </h3>
              <ul className="space-y-3">
                {entries.map((entry) => {
                  const { title, description } = localizedEntry(entry, i18n.language)
                  return (
                    <li key={entry.id} className="bg-bg-main border border-border rounded-xl p-3">
                      <div className="flex items-start gap-2 mb-1">
                        <span className={`shrink-0 mt-0.5 px-2 py-0.5 rounded-md text-label font-semibold ${BADGE_CLASSES[entry.type]}`}>
                          {t(`whatsNew.types.${entry.type}`)}
                        </span>
                        <p className="text-sm font-medium text-text-main">{title}</p>
                      </div>
                      <p className="text-sm text-text-muted">{description}</p>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
