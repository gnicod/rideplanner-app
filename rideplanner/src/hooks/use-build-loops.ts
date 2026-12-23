import { useCallback } from 'react'
import { useRouteStore } from '../store/route-store'
import { useSayTheRide } from '../store/say-the-ride-store'
import { MIN_SENTENCE_LENGTH } from '../lib/say-the-ride'

/**
 * "Build loops" (Say the ride): sends the sentence with the plan's start, or, with no start
 * yet, opens the panel asking for one (never a guessed start). `ready`: a sentence to send
 */
export function useBuildLoops() {
  const sentence = useSayTheRide((s) => s.sentence)
  const ready = sentence.trim().length >= MIN_SENTENCE_LENGTH
  const build = useCallback(() => {
    const say = useSayTheRide.getState()
    if (say.sentence.trim().length < MIN_SENTENCE_LENGTH) return
    const start = useRouteStore.getState().plannerWaypoints[0]
    if (!start) { say.askForStart(); return }
    void say.submit({ lat: start.lat, lng: start.lng })
  }, [])
  return { ready, build }
}
