import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

const PANEL = 'rounded-[10px] bg-[rgba(14,17,23,0.78)] shadow-[0_1px_6px_rgba(0,0,0,0.35)] text-[#f6f7fa]'

/**
 * The world's notes ("Shows the first 12 km…", "Map data did not load…"). Before a ride they
 * show in full; while riding they fold into one line you tap to open, so they never cover the
 * road (Camille, B3 review)
 */
export function WorldNotes({ notes, folded }: { notes: string[]; folded: boolean }) {
  const [open, setOpen] = useState(false)
  if (notes.length === 0) return null
  if (!folded) {
    return (
      <div className={`${PANEL} self-start px-3 py-1.5 text-[13px]`} data-testid="world3d-notes">
        {notes.map((n) => <p key={n}>{n}</p>)}
      </div>
    )
  }
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
      className={`${PANEL} pointer-events-auto self-start max-w-full min-h-11 px-3 py-1.5 text-left text-[13px] flex items-start gap-2 focus-visible:outline-2 focus-visible:outline-white`}
      data-testid="world3d-notes"
    >
      <span className={open ? '' : 'truncate'}>
        {open ? notes.map((n) => <span key={n} className="block">{n}</span>) : notes.join(' · ')}
      </span>
      {open ? <ChevronUp size={16} aria-hidden="true" className="shrink-0 mt-0.5" /> : <ChevronDown size={16} aria-hidden="true" className="shrink-0 mt-0.5" />}
    </button>
  )
}
