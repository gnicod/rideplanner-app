import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Dumbbell, Earth, Flag, Play } from 'lucide-react'
import type { WorkoutPreview } from '../components/indoor/use-workout-preview'
import { localRaces } from '../lib/race/race-local'
import { coreSummary } from '../lib/race/stage-race'
import { hrefFor } from './use-hash-route'
import { BUTTON_PRIMARY } from './ride-ui'

async function latestStage(owner: string) {
  for (const race of await localRaces()) {
    if (race.owner !== owner) continue
    const { next, stagesTotal } = coreSummary(race)
    if (!next) continue
    const route = race.stages[next.n - 1]?.routeId
    return {
      name: race.name, next, stagesTotal, updatedAt: race.updatedAt,
      world: route?.match(/^world-([a-z]+)-/)?.[1],
      href: hrefFor({ name: 'stage', id: race.clientId, n: next.n }),
    }
  }
}

interface Props {
  repeat: boolean
  lastRide?: string
  tour: boolean
  owner?: string
  image: string
  title: string
  href: string
  progress?: string
  workout: WorkoutPreview | null
  change: () => void
}

export function RideLaunch({ repeat, lastRide, tour, owner, image, title, href, progress, workout, change }: Props) {
  const { t } = useTranslation()
  const [active, setRace] = useState<Awaited<ReturnType<typeof latestStage>>>()
  useEffect(() => {
    if (!owner) return
    let live = true
    void latestStage(owner).then(stage => { if (live) setRace(stage) })
    return () => { live = false }
  }, [owner])

  const race = active && (!lastRide || active.updatedAt >= Date.parse(lastRide)) && (tour || repeat) ? active : undefined
  const scheduled = workout?.start ? workout : null
  const Icon = race ? Flag : scheduled ? Dumbbell : Earth
  const photo = race?.world ? 'world-' + race.world : image
  const action = BUTTON_PRIMARY + ' min-h-14 w-full px-6 text-base sm:w-auto'
  return <section className="relative isolate flex min-h-88 items-end overflow-hidden rounded-3xl bg-[#112225] p-5 text-white sm:min-h-[clamp(22rem,44vh,30rem)] sm:items-center sm:p-[5%]" data-testid="ride-launch">
    <img alt="" className="absolute inset-y-0 right-0 -z-20 size-full object-cover sm:w-[78%]" src={'/ride/thumbs/' + photo + '.webp'} />
    <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#112225_6%,#112225cc_50%,transparent)] sm:bg-[linear-gradient(90deg,#112225_23%,#112225a8_51%,transparent_78%)]" />
    <div className="w-full min-w-0 sm:w-3/5">
      <div className="flex items-center gap-2 text-sm font-semibold text-accent">
        <Icon size={18} aria-hidden="true" />
        {race ? t('rideApp.raceNext', { n: race.next.n, total: race.stagesTotal })
          : scheduled ? t('indoor.wkToday') : t(tour ? 'rideApp.around.name' : 'rideApp.around.free')}
      </div>
      <h2 className="my-3 font-display text-[40px] font-bold leading-none text-balance wrap-anywhere sm:text-5xl lg:text-7xl">
        {race?.name ?? scheduled?.name ?? title}
      </h2>
      <p className="text-sm font-medium text-white/90 sm:text-base">
        {race ? race.next.name : scheduled ? title + ' · ' + scheduled.minutes + ' min' : progress}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 sm:justify-start">
        {!race && scheduled
          ? <button type="button" className={action} onClick={scheduled.start}><Play size={18} fill="currentColor" />{t('rideApp.hub.startWorkout')}</button>
          : <a className={action} href={race?.href ?? href}><Play size={18} fill="currentColor" />
            {race ? t('rideApp.rideStage', { n: race.next.n }) : t(progress ? 'rideApp.hub.continueRide' : repeat ? 'rideApp.hub.rideAgain' : 'rideApp.hub.rideNow')}
          </a>}
        <button type="button" className="flex min-h-11 items-center gap-1 font-semibold hover:text-accent" onClick={change}>
          {t('rideApp.hub.changeRide')} <ChevronRight size={17} />
        </button>
      </div>
    </div>
  </section>
}
