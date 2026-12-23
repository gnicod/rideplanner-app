import { useAuth } from '../hooks/use-auth'
import { useEffect, useState } from 'react'
import { Check, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { achievementHistory, CATEGORIES, TARGETS, type totals } from '../lib/indoor/achievements'
import { registerIndoorStrings } from '../components/indoor/strings'
import { career, chosenFinish, equip, FINISHES } from '../lib/indoor/career'
import { CARD } from './ride-ui'

export function TrophyShelf({ owner, bike = false, onEquip }: { owner: string; bike?: boolean; onEquip?(): void }) {
  registerIndoorStrings()
  const { getToken } = useAuth()
  const { t } = useTranslation()
  const [finish, setFinish] = useState(() => chosenFinish(owner).name)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(bike)
  const [stats, setStats] = useState<ReturnType<typeof totals>>()
  useEffect(() => {
    if (!open || stats) return
    let live = true
    void achievementHistory(owner, Date.now(), getToken).then(history => {
      if (live) setStats(history.stats)
    })
    return () => { live = false }
  }, [open, stats, owner, getToken])
  const total = CATEGORIES.reduce((sum, key) => sum + TARGETS[key].length, 0)
  const earned = stats && CATEGORIES.reduce((sum, key) => sum + TARGETS[key].filter(n => n <= stats[key]).length, 0)
  return <details open={open} className={CARD + ' min-w-0 px-4'} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-semibold">
      <Trophy size={18} className="mx-2 inline text-amber-400" aria-hidden="true" />
      {t(bike ? 'rideApp.bike' : 'indoor.awards.title')} · {earned !== undefined && earned + ' / '}{total}
    </summary>
    {open && <div className="pb-4 text-sm">
      {earned !== undefined && <>
        <h3 className="font-display text-xl font-bold">{t('rideApp.career.level', { n: career(earned).level })} · {t('rideApp.career.' + career(earned).title)}</h3>
        <p className="mt-1 text-text-muted">{t('rideApp.career.hint')}</p>
        {!bike ? <a href="#/bike" className="flex min-h-11 items-center font-semibold text-accent">{t('rideApp.bike')} ›</a> :
        <div className="my-3 grid grid-cols-2 gap-2 min-[380px]:grid-cols-3">
          {FINISHES.map(f => <button key={f.name} type="button" disabled={earned < f.trophies}
            aria-pressed={f.name === finish} className="rounded-xl border border-border p-2 text-xs aria-pressed:border-accent disabled:opacity-60"
            onClick={() => {
              const ok = equip(owner, f.name, earned)
              setError(!ok)
              if (ok) {
                setFinish(f.name)
                onEquip?.()
              }
            }}>
            <span className="mx-auto mb-2 block h-3 w-full rounded-full"
              style={{ background: 'linear-gradient(115deg,' + f.frame + ' 65%,' + f.helmet + ' 65%)' }} />
            {t('rideApp.career.' + f.name)}{earned < f.trophies && ' · ' + f.trophies}
          </button>)}
        </div>}
        {error && <p role="alert">{t('rideApp.journey.error')}</p>}
      </>}
      {(!bike || !stats) && <>
      <p className="mb-3 text-text-muted">{t('indoor.awards.scope')}</p>
      {!stats ? <p role="status">{t('rideApp.loading')}</p> : <div className="grid gap-3 sm:grid-cols-2">
        {CATEGORIES.map(key => {
          const next = TARGETS[key].find(n => n > stats[key])
          return <section key={key} className="rounded-xl bg-bg-sunken p-3">
            <h3 className="mb-2 font-semibold">{t('indoor.awards.' + key, { n: next ?? TARGETS[key].at(-1) })}</h3>
            <ul className="flex flex-wrap gap-1">
              {TARGETS[key].map(n => <li key={n} className={'rounded-md px-2 py-1 text-xs tabular-nums ' +
                (stats[key] >= n ? 'bg-accent-soft text-accent' : n === next ? 'ring-1 ring-border-strong' : 'text-text-muted')}>
                {stats[key] >= n && <><Check className="mr-1 inline" size={12} aria-hidden="true" /><span className="sr-only">{t('indoor.awards.unlocked')} </span></>}
                {n}
              </li>)}
            </ul>
            {next && <progress className="mt-3 h-1.5 w-full accent-accent" value={stats[key]} max={next}
              aria-label={t('indoor.awards.' + key, { n: next })} />}
          </section>
        })}
      </div>}
      </>}
    </div>}
  </details>
}
