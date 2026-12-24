import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { WORLD_DATA_SOURCES } from '@terrae/engine/sources'

const PANEL = 'rounded-[10px] backdrop-blur-[6px] text-[#f6f7fa]'

/**
 * The 3D view's credits: one line on screen ("© OpenStreetMap contributors · Data sources"),
 * the full list in a small sheet. The "Data sources" word sits in an 11 px line, so its tap area
 * reaches past the text to 44 px
 */
export function CreditLine({ onOpen, open, onDark = false }: { onOpen: () => void; open: boolean; onDark?: boolean }) {
  const { t } = useTranslation()
  return (
    <p className={`px-1 font-sans text-[11px] leading-tight ${onDark ? 'text-white/65' : 'text-[#1d2330] [text-shadow:0_0_4px_rgba(255,255,255,0.8)]'}`} data-testid="world3d-credits">
      {t('world3d.creditOsm')}
      {' · '}
      <button
        type="button"
        onClick={onOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="world3d-sources-open"
        className={`pointer-events-auto relative font-semibold underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-4 before:content-[''] focus-visible:outline-2 ${onDark ? 'focus-visible:outline-white' : 'focus-visible:outline-[#1d2330]'}`}
      >
        {t('world3d.dataSources')}
      </button>
    </p>
  )
}

/** Every source with its attribution, verbatim (data-sources.ts). Bottom sheet on phones, a card bottom left on wider screens */
export function DataSourcesSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { closeRef.current?.focus() }, [])
  return (
    <>
      {/* Phones: a dim layer under the sheet, a tap closes it */}
      <button type="button" aria-hidden="true" tabIndex={-1} onClick={onClose} className="sm:hidden fixed inset-0 z-[1] bg-black/30" />
      <div
        role="dialog"
        aria-labelledby="world3d-sources-title"
        data-testid="world3d-sources"
        className={`${PANEL} z-[2] fixed inset-x-0 bottom-0 rounded-b-none bg-[rgba(14,17,23,0.9)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[75vh] overflow-y-auto font-sans sm:absolute sm:inset-x-auto sm:left-3 sm:bottom-[7.25rem] sm:w-[26rem] sm:max-h-[60vh] sm:rounded-[10px] sm:pb-3`}
      >
        <div className="sm:hidden mx-auto mb-2 h-1 w-10 rounded-full bg-white/40" aria-hidden="true" />
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="world3d-sources-title" className="font-display text-[20px] font-semibold leading-tight">{t('world3d.dataSources')}</h2>
            <p className="mt-0.5 text-[13px] text-white/80">{t('world3d.styled')}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('world3d.close')} title={t('world3d.close')} className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {WORLD_DATA_SOURCES.map((g) => (
          <section key={g.title} className="mt-3" aria-label={t(g.title)}>
            <h3 className="text-[12px] font-medium text-white/75">{t(g.title)}</h3>
            <ul className="mt-1 flex flex-col gap-1.5 text-[13px] leading-snug text-white" data-testid="world3d-source-list">
              {g.title === 'world3d.srcTerrain' && <li><a href="https://mapterhorn.com/attribution/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Mapterhorn · © Terrain data contributors</a></li>}
              {g.sources.map((s) => {
                const text = s.i18n ? t(s.text) : s.text
                return (
                  <li key={s.text} className="break-words">
                    {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white/80 focus-visible:outline-2 focus-visible:outline-white">{text}</a> : text}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
