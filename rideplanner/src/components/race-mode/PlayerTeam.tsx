import { useId, useRef, useState } from 'react'
import { Check, Shirt, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TEAM_KITS, type PlayerTeam, type TeamKit } from '../../lib/race/riders'
import { readPlayerTeam, savePlayerTeam, TEAM_NAME_LIMIT } from '../../lib/race/player-team'
import { BUTTON_PRIMARY, FIELD, FOCUS, HINT, SECTION_TITLE } from '../ui/styles'
import { registerRaceStrings } from './strings'

function Maillot({ kit }: { kit: TeamKit }) {
  return (
    <svg aria-hidden="true" className="shrink-0" width="36" height="36" viewBox="0 0 36 36">
      <path d="M13 3Q18 9 23 3L30 6L35 15L29 18L27 15V33H9V15L7 18L1 15L6 6Z" fill={kit.primary} stroke="currentColor" strokeOpacity=".4" strokeLinejoin="round" />
      <path d="M9 15H27V20H9ZM2 13L8 16L7 18L1 15ZM34 13L28 16L29 18L35 15Z" fill={kit.secondary} />
      <path d="M18 6V33M9 30H27" stroke="#000" opacity=".24" />
    </svg>
  )
}

export function TeamLabel({ team }: { team: PlayerTeam }) {
  return <span className="inline-flex min-w-0 items-center gap-2 font-semibold [overflow-wrap:anywhere]"><Maillot kit={team.kit} />{team.name}</span>
}

export function PlayerTeamEditor() {
  registerRaceStrings()
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [team, setTeam] = useState(readPlayerTeam)
  const [name, setName] = useState('')
  const [kit, setKit] = useState(TEAM_KITS[0])
  const [error, setError] = useState(false)
  const action = t(team ? 'raceMode.editTeam' : 'raceMode.createTeam')
  const save = (next?: PlayerTeam) => {
    if (!savePlayerTeam(next)) return setError(true)
    setTeam(next)
    dialog.current?.close()
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={`flex min-h-12 w-full items-center gap-2 rounded-control border border-border-strong px-3 py-1 text-left text-sm hover:bg-bg-sunken ${FOCUS}`}
        onClick={() => {
          setName(team?.name ?? '')
          setKit(team?.kit ?? TEAM_KITS[0])
          setError(false)
          dialog.current?.showModal()
        }}>
        {team ? <TeamLabel team={team} /> : <Shirt size={20} className="text-accent" />}
        <span className="shrink-0 font-semibold text-accent last:ml-auto">{action}</span>
      </button>
      <dialog ref={dialog} aria-labelledby={title} className="m-auto w-[min(26rem,94vw)] rounded-card border border-border bg-bg-card p-4 text-text-main backdrop:bg-black/60">
        <div className="flex items-center justify-between">
          <h2 id={title} className={SECTION_TITLE}>{action}</h2>
          <button type="button" className={`grid size-11 place-items-center ${FOCUS}`} aria-label={t('raceMode.cancelTeam')} onClick={() => dialog.current?.close()}><X size={20} /></button>
        </div>
        <p className={HINT}>{t('raceMode.teamHint')}</p>
        <label className="mt-4 block text-sm font-semibold">
          {t('raceMode.teamName')}
          <input className={FIELD + ' mt-1'} maxLength={TEAM_NAME_LIMIT} value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (name.trim()) save({ name: name.trim(), kit })
              }
            }} />
        </label>
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">{t('raceMode.teamKit')}</legend>
          <div className="mt-2 grid grid-cols-4 gap-1.5 min-[380px]:grid-cols-6">
            {TEAM_KITS.map((option, i) => {
              const label = t('raceMode.kitColors').split('|')[i]
              return <button key={option.primary} type="button" title={label} aria-label={label} aria-pressed={kit === option}
                onClick={() => setKit(option)} className={`relative grid min-h-12 place-items-center rounded-lg border-2 border-transparent bg-bg-sunken hover:border-border-strong aria-pressed:border-accent ${FOCUS}`}>
                <Maillot kit={option} />
                {kit === option && <Check size={16} aria-hidden="true" className="absolute -right-1 -top-1 rounded-full bg-accent text-accent-foreground" />}
              </button>
            })}
          </div>
        </fieldset>
        {error && <p role="alert">{t('raceMode.teamError')}</p>}
        <button type="button" className={BUTTON_PRIMARY + ' mt-5 w-full'} disabled={!name.trim()} onClick={() => save({ name: name.trim(), kit })}>{t('raceMode.saveTeam')}</button>
        {team && <button type="button" className={`mt-1 min-h-11 w-full text-sm ${FOCUS}`} onClick={() => save()}>{t('raceMode.randomTeam')}</button>}
      </dialog>
    </>
  )
}
