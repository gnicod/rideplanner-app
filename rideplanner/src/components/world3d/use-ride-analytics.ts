import { useEffect, useLayoutEffect, useRef } from 'react'
import { track } from '../../lib/analytics'

type RideState = {
  status: 'loading' | 'ready' | 'error'
  mode: 'preview' | 'sim' | 'trainer'
  course: 'world' | 'roads' | 'journey'
  activity: 'ride' | 'race' | 'workout'
  finished: boolean
}

// One attempt per transition out of preview. Rebuilding terrain, pausing
// and switching legs of a journey must not create new attempts.
export function useRideAnalytics({ status, mode, course, activity, finished }: RideState) {
  const ready = useRef(false)
  const attempt = useRef<{
    mode: 'sim' | 'trainer'
    activity: RideState['activity']
    course: RideState['course']
    finished: boolean
  } | null>(null)

  useEffect(() => {
    if (status === 'error') track('ride_load_error', { course })
    if (status === 'ready' && !ready.current) {
      ready.current = true
      track('ride_ready', { course })
    }
  }, [status, course])

  useEffect(() => {
    if (mode === 'preview') {
      const current = attempt.current
      if (current) {
        track('ride_exit', { mode: current.mode, activity: current.activity, course: current.course,
          outcome: current.finished ? 'finished' : 'ended' })
        attempt.current = null
        ready.current = false
      }
      return
    }
    if (!attempt.current) {
      attempt.current = { mode, activity, course, finished: false }
      track('ride_start', { mode, activity, course })
    }
    if (finished && !attempt.current.finished) {
      attempt.current.finished = true
      track('ride_finish', { mode, activity: attempt.current.activity, course })
    }
  }, [mode, activity, course, finished])

  // Close the previous ride before the next screen reports its view.
  useLayoutEffect(() => {
    function exit() {
      const current = attempt.current
      if (current || ready.current) {
        track('ride_exit', { mode: current?.mode, activity: current?.activity, course: current?.course,
          outcome: !current ? 'preview' : current.finished ? 'finished' : 'early' })
        attempt.current = null
        ready.current = false
      }
    }
    function hide(event: PageTransitionEvent) {
      if (!event.persisted) exit()
    }
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('pagehide', hide)
      exit()
    }
  }, [])
}
