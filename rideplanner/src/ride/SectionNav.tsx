import { useTranslation } from 'react-i18next'
import { SEGMENT, SEGMENT_TRACK, PAGE_TITLE } from '../components/ui/styles'
import { accountsEnabled } from '../lib/access'
import { hrefFor } from './use-hash-route'

const train = [
  ['coach', 'hub.calendar'], ['workouts', 'navWorkouts'],
  ['goals', 'goals'], ['readiness', 'readiness'],
] as const
const progress = [
  ['progress', 'progress.overview'], ['activities', 'progress.activities'], ['performance', 'hub.performance'],
  ['training', 'trainingLoad'], ['recovery', 'hub.recovery'], ['passport', 'passport'],
] as const

const rider = [
  ['rider', 'kitTab'], ['profile', 'profile'], ['devices', 'devicesTitle'],
  ['connections', 'connections'], ['scenery', 'scenery'], ['settings', 'settingsTitle'],
] as const

type Page = (typeof train | typeof progress | typeof rider)[number][0]

export function SectionNav({ page }: { page: Page }) {
  const { t } = useTranslation()
  const training = train.some(([id]) => id === page)
  const personal = rider.some(([id]) => id === page)
  const title = t(training ? 'rideApp.navTrain' : personal ? 'rideApp.navRider' : 'rideApp.navProgress')
  const links = training ? train : personal
    ? rider.filter(([id]) => id !== 'connections' || accountsEnabled || page === id)
    : progress
  return <>
    <h1 id={!training && !personal ? 'history-title' : undefined} className={PAGE_TITLE}>{title}</h1>
    <nav aria-label={title} className={SEGMENT_TRACK + ' my-4 grid grid-cols-6 md:flex'}>
      {links.map(([id, label], index) => (
        <a key={id} href={hrefFor({ name: 'home', page: id })} aria-current={page === id ? 'page' : undefined}
          className={SEGMENT + ' grid flex-auto place-items-center px-1 text-center text-xs sm:text-sm ' +
            (links.length === 4 || (links.length === 5 && index >= 3)
              ? 'col-span-3' : 'col-span-3 min-[380px]:col-span-2') +
            (links.length === 5 && index === 4 ? ' max-[380px]:col-span-6' : '')}>
          {t('rideApp.' + label)}
        </a>
      ))}
    </nav>
  </>
}
