import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Trash2, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore, type NoteEditorState } from '../../store/route-store'
import { NOTE_CATEGORIES, NOTE_MAX_LENGTH, POI_CATEGORIES } from '../../config/constants'
import { garminName, snapToRoute } from '../../lib/route-notes'
import { useVisualViewport } from '../../hooks/use-visual-viewport'
import type { POICategoryKey } from '../../types'
import { CategoryIcon } from '../ui/CategoryIcon'

/** Route note form: create from the map context menu, edit/delete from a popup or list */
export function RouteNoteDialog() {
  const editor = useRouteStore((s) => s.noteEditor)
  if (!editor) return null
  // Keyed so the form state resets when another note is opened
  return createPortal(<NoteForm key={editor.poiId ?? `${editor.lat},${editor.lng}`} editor={editor} />, document.body)
}

function NoteForm({ editor }: { editor: NoteEditorState }) {
  const { t } = useTranslation()
  const existing = useRouteStore((s) => (editor.poiId ? s.pois.find((p) => p.id === editor.poiId) ?? s.selectedPois.find((p) => p.id === editor.poiId) : undefined))
  const elevationData = useRouteStore((s) => s.elevationData)
  const closeNoteEditor = useRouteStore((s) => s.closeNoteEditor)
  const addRouteNote = useRouteStore((s) => s.addRouteNote)
  const updateRouteNote = useRouteStore((s) => s.updateRouteNote)
  const removePoi = useRouteStore((s) => s.removePoi)
  const addToast = useRouteStore((s) => s.addToast)

  const [category, setCategory] = useState<POICategoryKey>(existing?.category ?? 'danger')
  const [note, setNote] = useState(existing?.note ?? '')
  const textRef = useRef<HTMLTextAreaElement>(null)
  // Follow the visible area so the keyboard never covers the sheet or its Save button
  const viewport = useVisualViewport()

  useEffect(() => {
    // Once the keyboard has shrunk the sheet, bring the field back into view
    if (document.activeElement === textRef.current) textRef.current?.scrollIntoView({ block: 'nearest' })
  }, [viewport?.height])

  useEffect(() => {
    // Focus after the sheet animates in; skipped on touch so the keyboard doesn't hide the types
    if (window.matchMedia('(pointer: fine)').matches) textRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeNoteEditor() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeNoteEditor])

  const isEdit = Boolean(editor.poiId)
  if (isEdit && !existing) return null

  const types = NOTE_CATEGORIES.includes(category) ? NOTE_CATEGORIES : [category, ...NOTE_CATEGORIES]
  const km = existing
    ? existing.distanceAlongRoute
    : snapToRoute(elevationData, editor.lat, editor.lng)?.distanceAlongRoute ?? 0
  const kmLabel = (km / 1000).toFixed(1)
  const typeLabel = (c: POICategoryKey) => (NOTE_CATEGORIES.includes(c) ? t(`notes.types.${c}`) : POI_CATEGORIES[c].name)
  const preview = garminName({ name: existing?.name ?? POI_CATEGORIES[category].name, category, note })

  const save = () => {
    if (existing) {
      updateRouteNote(existing.id, { category, note })
      addToast(t('notes.updated'), 'success')
    } else {
      addRouteNote({ lat: editor.lat, lng: editor.lng, category, note })
      addToast(t('notes.added', { km: kmLabel }), 'success')
    }
    closeNoteEditor()
  }

  const remove = () => {
    if (!existing) return
    removePoi(existing.id)
    addToast(t('notes.deleted'), 'info')
    closeNoteEditor()
  }

  return (
    <div
      className="fixed inset-x-0 top-0 h-dvh z-[1100] flex items-end sm:items-center justify-center sm:p-4"
      style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
    >
      <div className="absolute inset-0 bg-scrim/45" onClick={closeNoteEditor} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="route-note-title"
        className="relative bg-bg-card border border-border rounded-t-2xl sm:rounded-xl shadow-2xl w-full sm:max-w-sm max-h-full flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2 shrink-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 id="route-note-title" className="text-base font-semibold text-text-main truncate">
              {t(isEdit ? 'notes.editTitle' : 'notes.addTitle')}
            </h2>
            <span className="font-mono-data text-xs text-text-muted shrink-0">{t('notes.atKm', { km: kmLabel })}</span>
          </div>
          <button
            onClick={closeNoteEditor}
            aria-label={t('notes.cancel')}
            className="w-11 h-11 -mr-2 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrolls when the keyboard leaves little room; the header and actions stay put */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-3 flex flex-col gap-4">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-xs text-text-muted mb-1.5">{t('notes.type')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {types.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                  className={`min-h-11 flex items-center gap-2 px-3 rounded-lg border text-sm font-medium text-left transition-colors ${
                    category === c
                      ? 'border-accent bg-accent-soft text-text-main'
                      : 'border-border text-text-muted hover:bg-bg-sunken'
                  }`}
                >
                  <CategoryIcon category={c} size="sm" />
                  <span className="truncate">{typeLabel(c)}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1">
            <label htmlFor="route-note-text" className="text-xs text-text-muted">{t('notes.text')}</label>
            <textarea
              id="route-note-text"
              ref={textRef}
              rows={3}
              maxLength={NOTE_MAX_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save() }}
              placeholder={t('notes.placeholder')}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg-main text-text-main text-base sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
            <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
              <span className="truncate">{t('notes.garmin', { name: preview })}</span>
              <span className="font-mono-data shrink-0">{note.length}/{NOTE_MAX_LENGTH}</span>
            </div>
          </div>
        </div>

        <div className="flex gap-2 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-border shrink-0">
          {isEdit && (
            <button
              type="button"
              onClick={remove}
              className="min-h-11 px-4 flex items-center justify-center gap-1.5 rounded-lg border border-border text-danger text-sm font-medium hover:bg-danger hover:text-text-inverse hover:border-danger transition-colors"
            >
              <Trash2 size={15} />
              {t('notes.delete')}
            </button>
          )}
          <button
            type="button"
            onClick={save}
            className="flex-1 min-h-11 px-4 flex items-center justify-center gap-1.5 rounded-lg bg-accent text-accent-foreground text-sm font-semibold hover:bg-accent-hover transition-colors"
          >
            <Check size={15} />
            {t('notes.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
