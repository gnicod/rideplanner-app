import { useId, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Car, ChevronDown, NotebookPen, Plus, X } from 'lucide-react'
import { useTeamPackStore, type TeamPackRow } from '../../store/team-pack-store'
import { useRouteStore } from '../../store/route-store'
import { CAR_NOTE_MAX, cleanStaffText, parseStaffKm, STAFF_NOTE_KINDS, STAFF_NOTE_TEXT_MAX, stageLengthM, type StaffNote, type StaffNoteKind } from '../../lib/staff-notes'
import { km1 } from '../../lib/pack-cover'

// 44 px unless the pointer is a mouse: phones and anything that doesn't say it is fine
const FIELD = 'min-h-11 pointer-fine:min-h-9 px-2 bg-bg-main border border-border rounded-lg text-[12.5px] text-text-main outline-none focus:border-accent/50 disabled:opacity-50'

/**
 * A /team row's car note and "Added by staff" notes, folded under one toggle. The car note is
 * free text (no car route is computed, none is ever drawn). A staff note is a km typed on the
 * stage, a type and a text: nothing placed for them, no names. Both are kept with the pack
 * (this device), and print on the stage page (car note) and the staff sheet
 */
export function PackRowStaff({ row, disabled }: { row: TeamPackRow; disabled: boolean }) {
  const { t } = useTranslation()
  const setCarNote = useTeamPackStore((s) => s.setCarNote)
  const addStaffNote = useTeamPackStore((s) => s.addStaffNote)
  const removeStaffNote = useTeamPackStore((s) => s.removeStaffNote)
  const notes = row.staffNotes ?? []
  const carNote = row.carNote ?? ''
  const count = notes.length + (carNote.trim() ? 1 : 0)
  const [open, setOpen] = useState(false)
  const [km, setKm] = useState('')
  const [kind, setKind] = useState<StaffNoteKind>('feed')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const lengthM = useMemo(() => stageLengthM(row.data), [row.data])
  const maxKm = km1(Math.floor(lengthM / 100) * 100)
  const id = useId()
  const addToast = useRouteStore((s) => s.addToast)

  // No confirm dialog: the note goes at once, and the toast brings it back
  const remove = (note: StaffNote) => {
    removeStaffNote(row.id, note.id)
    addToast(t('staffNotes.removed', { km: km1(note.distance) }), 'info', {
      label: t('staffNotes.undo'),
      onClick: () => addStaffNote(row.id, note),
    })
  }

  const add = (e: FormEvent) => {
    e.preventDefault()
    const check = parseStaffKm(km, lengthM)
    if (!check.ok) { setError(t(`staffNotes.error.${check.reason}`, { max: maxKm })); return }
    const clean = cleanStaffText(text)
    if (!clean) { setError(t('staffNotes.error.text')); return }
    addStaffNote(row.id, { distance: check.distance, kind, text: clean })
    setKm('')
    setText('')
    setError(null)
  }

  return (
    <div data-testid="team-pack-staff" className="mt-1">
      <button
        type="button"
        data-testid="team-pack-staff-toggle"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        className="min-h-11 pointer-fine:min-h-7 -ml-1 px-1 inline-flex items-center gap-1.5 rounded-lg text-[12px] font-semibold text-text-main hover:bg-bg-main transition-colors"
      >
        <NotebookPen size={13} className="text-text-muted" aria-hidden="true" />
        {t('staffNotes.toggle')}
        {count > 0 && (
          <span data-testid="team-pack-staff-count" className="min-w-5 px-1.5 rounded-full bg-accent/10 text-accent text-[11px] font-mono-data tabular-nums text-center">{count}</span>
        )}
        <ChevronDown size={13} className={`text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={`${id}-panel`} className="mt-1 flex flex-col gap-2 p-2 rounded-lg border border-border bg-bg-main/40">
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-text-muted">
              <Car size={12} aria-hidden="true" /> {t('staffNotes.carLabel')}
            </span>
            <input
              type="text"
              data-testid="team-pack-car-note"
              value={carNote}
              maxLength={CAR_NOTE_MAX}
              onChange={(e) => setCarNote(row.id, e.target.value)}
              disabled={disabled}
              aria-label={t('staffNotes.carFor', { name: row.name })}
              placeholder={t('staffNotes.carPlaceholder')}
              className={`${FIELD} w-full placeholder:text-text-muted`}
            />
          </label>

          <div>
            <p className="text-[11.5px] font-semibold text-text-muted">{t('staffNotes.addedTitle')}</p>
            {notes.length === 0
              ? <p data-testid="team-pack-staff-empty" className="mt-0.5 text-[11.5px] text-text-muted leading-snug">{t('staffNotes.empty')}</p>
              : (
                <ul className="mt-0.5 flex flex-col">
                  {notes.map((n) => (
                    <li key={n.id} data-testid="team-pack-staff-note" className="flex items-center gap-2 min-h-11 pointer-fine:min-h-8">
                      <span className="w-12 shrink-0 text-right text-[12px] font-mono-data tabular-nums text-text-main">{km1(n.distance)}</span>
                      <span className="w-16 shrink-0 text-[11.5px] font-semibold text-text-muted truncate">{t(`staffSheet.filter.${n.kind}`)}</span>
                      <span className="flex-1 min-w-0 text-[12px] text-text-main break-words">{n.text}</span>
                      <button
                        type="button"
                        onClick={() => remove(n)}
                        disabled={disabled}
                        aria-label={t('staffNotes.remove', { km: km1(n.distance) })}
                        className="w-11 h-11 pointer-fine:w-8 pointer-fine:h-8 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:bg-bg-main hover:text-text-main disabled:opacity-30"
                      >
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>

          <form onSubmit={add} data-testid="team-pack-staff-form" className="flex flex-wrap items-center gap-1.5" noValidate>
            <input
              type="text"
              inputMode="decimal"
              data-testid="team-pack-staff-km"
              value={km}
              onChange={(e) => { setKm(e.target.value); setError(null) }}
              disabled={disabled}
              aria-label={t('staffNotes.kmLabel', { max: maxKm })}
              aria-invalid={error !== null || undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              placeholder="km"
              className={`${FIELD} w-16 tabular-nums`}
            />
            <select
              data-testid="team-pack-staff-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as StaffNoteKind)}
              disabled={disabled}
              aria-label={t('staffNotes.typeLabel')}
              className={`${FIELD} w-28`}
            >
              {STAFF_NOTE_KINDS.map((k) => <option key={k} value={k}>{t(`staffSheet.filter.${k}`)}</option>)}
            </select>
            <input
              type="text"
              data-testid="team-pack-staff-text"
              value={text}
              maxLength={STAFF_NOTE_TEXT_MAX}
              onChange={(e) => { setText(e.target.value); setError(null) }}
              disabled={disabled}
              aria-label={t('staffNotes.textLabel')}
              placeholder={t('staffNotes.textPlaceholder')}
              className={`${FIELD} flex-1 min-w-36 placeholder:text-text-muted`}
            />
            <button
              type="submit"
              data-testid="team-pack-staff-add"
              disabled={disabled}
              className="min-h-11 pointer-fine:min-h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-border text-[12px] font-semibold text-text-main hover:bg-bg-main disabled:opacity-50 transition-colors"
            >
              <Plus size={13} aria-hidden="true" /> {t('staffNotes.add')}
            </button>
            {error && <p id={`${id}-error`} role="alert" data-testid="team-pack-staff-error" className="w-full text-[11.5px] font-semibold text-danger">{error}</p>}
          </form>
        </div>
      )}
    </div>
  )
}
