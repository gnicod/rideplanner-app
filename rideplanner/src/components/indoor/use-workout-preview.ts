import { createContext, useContext, useEffect, useRef } from 'react'

export interface WorkoutPreview {
  name: string
  minutes: number
  start?: () => void
}

// Report the coach's actual selection to Today, without running a second recommendation.
// Only a scheduled session cleared by the coach may replace the free-ride action.
export const WorkoutPreviewContext = createContext<((preview: WorkoutPreview | null) => void) | null>(null)

export function useWorkoutPreview(name: string | undefined, minutes: number, start?: () => void) {
  const publish = useContext(WorkoutPreviewContext)
  const action = useRef(start)
  const scheduled = !!start
  useEffect(() => { action.current = start }, [start])
  useEffect(() => {
    if (!publish || !name) return
    publish({ name, minutes, start: scheduled ? () => action.current?.() : undefined })
    return () => publish(null)
  }, [publish, name, minutes, scheduled])
}
