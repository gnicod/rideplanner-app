import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Radio, ChevronDown } from 'lucide-react'
import { commands, replies, type Command } from '../lib/race/team-commands'
import type { RaceHud } from '../lib/race/race-view'

/** One short call across ride tabs. The Race tab keeps the last message handy. */
export function TeamCall({ team, raceTab, disabled, send }: {
  team: NonNullable<RaceHud['team']>
  raceTab: boolean
  disabled: boolean
  send(cmd: Command): void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [recent, setRecent] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setRecent(false), 8000)
    return () => clearTimeout(timer)
  }, [])
  if (!recent && !raceTab && !open) return null
  return <div className={raceTab ? 'relative' : 'fixed inset-x-3 top-[max(6px,env(safe-area-inset-top))] z-10 mx-auto max-w-md'}>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="flex min-h-12 w-full items-center gap-2 rounded-xl bg-bg-card px-3 py-2 text-left text-sm font-semibold shadow-lg">
      <Radio aria-label={t('raceMode.ds.radio')} size={18} className="shrink-0 text-accent" />
      <span role="status">{t(`raceMode.ds.${team.call}`, { name: team.name })}</span>
      <ChevronDown size={16} aria-hidden className={`ml-auto shrink-0 text-text-muted ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div className="absolute inset-x-0 top-full z-10 mt-1 grid max-h-[58dvh] grid-cols-2 gap-2 overflow-auto rounded-xl bg-bg-card p-2 shadow-lg">
      {(team.captain ? commands : replies).map(cmd => <button key={cmd} type="button" disabled={disabled}
        className="min-h-12 touch-manipulation rounded-lg bg-white/10 px-2 text-sm font-semibold active:bg-white/20 disabled:opacity-40"
        onClick={() => { send(cmd); setOpen(false) }}>{t(`raceMode.ds.${cmd}`)}</button>)}
    </div>}
  </div>
}
