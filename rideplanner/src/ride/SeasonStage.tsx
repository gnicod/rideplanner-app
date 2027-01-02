import { lazy, Suspense, useLayoutEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { RaceStageContext } from '../components/race-mode/use-race'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { results } from '../lib/race/race'
import { effortHours, nextStageRef } from '../lib/race/stage-race'
import { useRouteStore } from '../store/route-store'
import { BUTTON_SECONDARY, PAGE } from './ride-ui'
import { finishRide } from './season'
import { seasonFixtures } from './season-calendar'
import { seasonCourse, seasonRoute } from './season-course'
import { readSeason, storeSeason } from './season-save'
import { seasonWords } from './season-words'
import { hrefFor, navigate } from './use-hash-route'

const World3dView = lazy(() => import('../components/world3d/World3dView'))
const home = { name: 'home', page: 'season' } as const
const back = () => navigate(home)

export default function SeasonStage() {
  registerWorld3dStrings()
  const { i18n } = useTranslation()
  const words = seasonWords(i18n.language)
  const [save] = useState(readSeason)
  const [failed, setFailed] = useState(false)
  const setup = useMemo(() => {
    if (!save?.season.ride) return
    const s = save.season
    const f = seasonFixtures(s)[s.scores.length]
    const state = s.active[f.slug]
    const user = state.config.user!
    const course = seasonCourse(f, s.minutes, user.weightKg, user.ftpW, s.ride)
    const { route, profile } = seasonRoute(course)
    const stages = Array.from({ length: f.total }, () => ({
      name: course.name, routeId: course.id, format: course.format, distanceM: route.totalDistance, profile,
    }))
    const next = nextStageRef({ state, stages })!
    const stage: RaceStageContext = {
      n: next.n, total: f.total, raceName: f.name, config: next.config, seed: next.seed,
      onFinish(race) {
        try {
          storeSeason(save, finishRide(s, results(race), effortHours(race)))
        } catch {
          setFailed(true)
        }
      },
      onDone: back,
    }
    return { course, route, stage }
  }, [save])

  useLayoutEffect(() => {
    if (!setup) return back()
    const store = useRouteStore.getState()
    store.loadSavedRoute(setup.route, null)
  }, [setup])

  if (failed) return <main className={PAGE}>
    <p role="alert">{words.blocked}</p>
    <a className={BUTTON_SECONDARY} href={hrefFor(home)}>{words.back}</a>
  </main>
  const loading = <div className="fixed inset-0 bg-bg-main" aria-busy="true" />
  if (!setup) return loading
  return <Suspense fallback={loading}>
    <World3dView scenic={setup.course.style} openWorld={setup.course.world} points={setup.route.elevationData}
      raceStage={setup.stage} onClose={back} />
  </Suspense>
}
