import { useTranslation } from 'react-i18next'
import { SEGMENT, SEGMENT_TRACK, PAGE_TITLE } from '../components/ui/styles'
import { accountsEnabled } from '../lib/access'
import { hrefFor } from './use-hash-route'

const race = [
  ['races', 'raceNav.myRaces'], ['raceCalendar', 'raceNav.calendar'],
  ['ucr', 'ucrTab'],
] as const
const train = [
  ['workouts', 'navWorkouts'], ['coach', 'hub.calendar'],
  ['goals', 'goals'], ['readiness', 'readiness'],
] as const
const progress = [
  ['progress', 'progress.overview'], ['activities', 'progress.activities'], ['performance', 'hub.performance'],
  ['training', 'trainingLoad'], ['recovery', 'hub.recovery'], ['passport', 'passport'],
] as const

export const riderPages = [
  ['rider', 'kitTab'], ['profile', 'profile'], ['devices', 'devicesTitle'],
  ['connections', 'connections'], ['scenery', 'scenery'], ['settings', 'settingsTitle'],
] as const

type Page = (typeof race | typeof train | typeof progress | typeof riderPages)[number][0]

export function SectionNav({ page }: { page: Page }) {
  const { t } = useTranslation()
  const racing = race.some(([id]) => id === page)
  const training = train.some(([id]) => id === page)
  const personal = riderPages.some(([id]) => id === page)
  const title = t(racing ? 'rideApp.navRace' : training ? 'rideApp.navTrain' : personal ? 'rideApp.navRider' : 'rideApp.navProgress')
  const links = racing ? race : training ? train : personal
    ? riderPages.filter(([id]) => id !== 'connections' || accountsEnabled || page === id)
    : progress
  const headingId = page === 'races' ? 'ride-races-title' : !racing && !training && !personal ? 'history-title' : undefined
  return <>
    <h1 id={headingId} className={PAGE_TITLE}>{title}</h1>
    <nav aria-label={title} className={SEGMENT_TRACK + ' my-4 grid grid-cols-6 md:flex'}>
      {links.map(([id, label], index) => (
        <a key={id} href={hrefFor({ name: 'home', page: id })} aria-current={page === id ? 'page' : undefined}
          className={SEGMENT + ' grid min-w-0 flex-auto place-items-center px-1 text-center text-xs sm:text-sm ' +
            (links.length === 4 || (links.length === 5 && index < 2) ? 'col-span-3' : 'col-span-2')}>
          {t('rideApp.' + label)}
        </a>
      ))}
    </nav>
  </>
}
