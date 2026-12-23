import { useEffect, useMemo, useState } from 'react'
import { useRouteStore } from '../store/route-store'
import type { RaceLanding } from '../store/race-landing-store'
import { climbsFor } from '../lib/climbs'
import {
  parseRaceWind,
  raceWindOpen,
  raceWindUrl,
  sectionMid,
  sectionRelation,
  timetableEta,
  usableTimetable,
  windSections,
  type WindSection,
} from '../lib/race-landing'
import type { WindRelation } from '../lib/wind-class'

export interface RaceWindRow {
  label: WindSection['label']
  relation: WindRelation
  kmh: number
}

export type RaceWind =
  /** No organiser timetable checked by Léa, no race day, or outside the 7 days: no wind row at all */
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'failed' }
  | {
    state: 'ready'
    fetchedAt: number
    rows: RaceWindRow[]
    /** The forecast hours read (epoch ms), from the timetable's ETAs */
    hours: number[]
    timeZone: string
  }

/**
 * Race-day wind on the landing (council 24, ruling 2): only with the organiser's timetable
 * (start hour + rows, a source, Léa's check), only inside the forecast's 7 days. Head, tail or
 * cross for each final climb and the run-in at the hour the timetable puts the race there, from
 * one Open-Meteo call (best_match). No timetable: nothing, never a picked hour
 */
/** One fetch per landing: the phone's tab panel mounts again on every visit */
const FETCHED = new Map<number, RaceWind>()

export function useRaceWind(landing: RaceLanding | null): RaceWind {
  const elevationData = useRouteStore((s) => s.elevationData)
  // The 7-day window is read when the landing mounts: a forecast fetched once per landing
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => {
    const data = landing?.data
    const timetable = usableTimetable(data?.timetable)
    if (!landing || !data?.date || !timetable || elevationData.length < 2) return null
    const total = elevationData[elevationData.length - 1].distance
    const start = timetableEta(timetable, data.date, 0, total)
    if (!raceWindOpen(start, now)) return null
    const sections = windSections(elevationData, data.climbs, climbsFor(elevationData))
    if (sections.length === 0) return null
    const points = sections.map((s) => {
      const mid = sectionMid(elevationData, s)
      return { ...mid, eta: timetableEta(timetable, data.date as string, mid.atM, total) }
    })
    return { id: landing.id, sections, points, timeZone: timetable.timeZone }
  }, [landing, elevationData, now])

  const [result, setResult] = useState<{ id: number; value: RaceWind } | null>(null)
  useEffect(() => {
    if (!plan || FETCHED.has(plan.id)) return
    let cancelled = false
    const etas = plan.points.map((p) => p.eta)
    fetch(raceWindUrl(plan.points))
      .then((res) => {
        if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
        return res.json()
      })
      .then((json: unknown) => {
        if (cancelled) return
        const values = parseRaceWind(json, etas)
        const rows: RaceWindRow[] = []
        const hours: number[] = []
        plan.sections.forEach((s, i) => {
          const v = values[i]
          if (!v) return
          rows.push({ label: s.label, relation: sectionRelation(elevationData, s, v.from), kmh: Math.round(v.kmh) })
          hours.push(v.hour)
        })
        const value: RaceWind = rows.length > 0 ? { state: 'ready', fetchedAt: Date.now(), rows, hours, timeZone: plan.timeZone } : { state: 'failed' }
        FETCHED.set(plan.id, value)
        setResult({ id: plan.id, value })
      })
      .catch(() => { if (!cancelled) setResult({ id: plan.id, value: { state: 'failed' } }) })
    return () => { cancelled = true }
    // One call per landing: the plan only changes with it
  }, [plan, elevationData])

  if (!plan) return { state: 'none' }
  const fetched = FETCHED.get(plan.id)
  if (fetched) return fetched
  return result && result.id === plan.id ? result.value : { state: 'loading' }
}
