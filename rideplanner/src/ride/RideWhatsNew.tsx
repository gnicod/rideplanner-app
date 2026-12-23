import { useEffect } from 'react'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { localizedEntry, type ChangelogEntry, type ChangelogType } from '../config/changelog'
import { RIDE_CHANGELOG } from './ride-changelog'
import { useRideWhatsNew } from './use-ride-whats-new'
import { hrefFor } from './use-hash-route'
import { BACK, CARD, PAGE, TAB_TITLE } from './ride-ui'

// Type chips: accent for new (an action colour on a soft tint, 5.6:1 in dark), info and success tints for the rest
const TYPE_CHIP: Record<ChangelogType, string> = {
  new: 'bg-accent-soft text-accent',
  improved: 'bg-info/15 text-info',
  fixed: 'bg-success/15 text-success',
}

function byDate(entries: ChangelogEntry[]): [string, ChangelogEntry[]][] {
  const groups = new Map<string, ChangelogEntry[]>()
  for (const e of entries) groups.set(e.date, [...(groups.get(e.date) ?? []), e])
  return [...groups.entries()]
}

/** A small sparkle link with the unread dot: Home's header and the Garage's settings */
export function WhatsNewDot() {
  return <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-bg-main" aria-hidden="true" data-testid="ride-whats-new-dot" />
}

/** Home's header button: a 44 px sparkle, a dot while something is unread (its name says so too) */
export function WhatsNewLink() {
  const { t } = useTranslation()
  const { hasUnread } = useRideWhatsNew()
  const label = `${t('whatsNew.title')}${hasUnread ? t('rideApp.whatsNewUnread') : ''}`
  return (
    <a href={hrefFor({ name: 'whatsNew' })} aria-label={label} title={t('whatsNew.title')} className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl text-text-muted hover:bg-bg-card hover:text-text-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <Sparkles size={22} aria-hidden="true" />
      {hasUnread && <WhatsNewDot />}
    </a>
  )
}

/**
 * What's new in RidePlanner Ride (#/whats-new): the entries of ride-changelog.ts, newest first,
 * grouped by day, in the rider's language. Opening it marks the newest entry as seen
 */
export default function RideWhatsNew() {
  const { t, i18n } = useTranslation()
  const { markSeen } = useRideWhatsNew()
  useEffect(() => { markSeen() }, [markSeen])
  const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <main className={`${PAGE} pb-12`} data-testid="ride-whats-new">
      <a href={hrefFor({ name: 'home' })} className={BACK}>
        <ArrowLeft size={18} aria-hidden="true" />
        {t('rideApp.backHome')}
      </a>
      <header className="mt-1 flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent" aria-hidden="true">
          <Sparkles size={22} />
        </span>
        <div className="min-w-0">
          <h1 className={TAB_TITLE}>{t('whatsNew.title')}</h1>
          <p className="text-[14px] text-text-muted">{t('rideApp.whatsNewHint')}</p>
        </div>
      </header>
      {byDate(RIDE_CHANGELOG).map(([date, entries]) => (
        <section key={date} className="mt-7" aria-label={day(date)}>
          <h2 className="text-[13px] font-medium text-text-muted">{day(date)}</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {entries.map((e) => {
              const { title, description } = localizedEntry(e, i18n.language)
              return (
                <li key={e.id} className={`${CARD} px-4 py-3`} data-testid="ride-whats-new-entry">
                  <span className={`inline-block rounded-md px-2 py-0.5 text-[12px] font-semibold ${TYPE_CHIP[e.type]}`}>{t(`whatsNew.types.${e.type}`)}</span>
                  <h3 className="mt-1.5 text-[16px] font-semibold leading-snug">{title}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-text-muted">{description}</p>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </main>
  )
}
