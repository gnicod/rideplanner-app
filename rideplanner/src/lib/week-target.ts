// The week target on Print all's cover: a team's km, D+ and riding time goal for a week,
// set once on /team and kept on this device, held against each week of the pack.
//
// A week is an ISO week, Monday 00:00 to Sunday 24:00 in this device's time zone (the
// zone the print clocks use), and a stage belongs to the week of its usable start. A
// stage with no usable start is in no week: we never guess one. A pack where no stage has
// a usable start prints the pack total against the target instead, and says why.
//
// The figures are the cover rows', which are the stage pages': km as printed (tenths),
// D+ from the shared gain function, riding time in still air rounded as the page rounds
// it. A stage without elevation data adds its km but no D+ and no time; the week counts it
// so the figure carries a footnote star. Nothing here estimates anything new.

import type { CoverRow } from './pack-cover'
import { kmTenths } from './pack-cover'
import { targetCheck, type TargetCheck, type TargetKind, type TargetSlot, type Targets } from './target-check'

export const WEEK_TARGETS_KEY = 'rideplanner:week-targets:v1'

/** A week holds more than a ride: 60,000 m of D+ is a hard grand-tour week, 100 h a lot */
export const WEEK_TARGET_MAX: Record<TargetKind, number> = { distance: 5000, gain: 60000, time: 100 * 60 }

export const WEEK_SLOT: TargetSlot = { key: WEEK_TARGETS_KEY, max: WEEK_TARGET_MAX }

/** The sums of a set of cover rows: what a week (or the pack) prints */
export interface WeekFigures {
  stages: number
  /** Tenths of a km, the sum of the km the rows print */
  kmTenths: number
  /** Metres, the stages with elevation data only */
  gain: number
  /** Stages left out of gain and minutes (no elevation data) */
  missing: number
  /** Whole minutes, the sum of each stage page's riding time */
  minutes: number
}

export interface CoverWeek {
  /** Local Monday 00:00 (ms) */
  monday: number
  /** Local Sunday 00:00 (ms): the week's last day */
  sunday: number
  figures: WeekFigures
}

export type CoverWeeks =
  /** At least one stage has a usable start; `undated` sums the stages that have none */
  | { mode: 'weeks'; weeks: CoverWeek[]; undated: WeekFigures | null }
  /** No stage has a usable start: the pack total only */
  | { mode: 'pack'; total: WeekFigures }

/** Local Monday 00:00 of the ISO week holding `ms` */
export function weekStart(ms: number): number {
  const d = new Date(ms)
  const back = (d.getDay() + 6) % 7
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime()
}

/** The sums of `rows` (stages without elevation data add km, and a count) */
export function weekFigures(rows: readonly CoverRow[]): WeekFigures {
  return rows.reduce<WeekFigures>(
    (f, r) => {
      const known = r.gain !== null && r.minutes !== null
      return {
        stages: f.stages + 1,
        kmTenths: f.kmTenths + kmTenths(r.distance),
        gain: f.gain + (known ? r.gain ?? 0 : 0),
        missing: f.missing + (known ? 0 : 1),
        minutes: f.minutes + (known ? r.minutes ?? 0 : 0),
      }
    },
    { stages: 0, kmTenths: 0, gain: 0, missing: 0, minutes: 0 },
  )
}

/** The pack's stages grouped by the week of their usable start, weeks in date order */
export function coverWeeks(rows: readonly CoverRow[]): CoverWeeks {
  const dated = rows.filter((r) => r.start !== null)
  if (dated.length === 0) return { mode: 'pack', total: weekFigures(rows) }
  const byWeek = new Map<number, CoverRow[]>()
  for (const r of dated) {
    const monday = weekStart(r.start as number)
    byWeek.set(monday, [...(byWeek.get(monday) ?? []), r])
  }
  const weeks = [...byWeek.entries()]
    .sort(([a], [b]) => a - b)
    .map(([monday, weekRows]) => {
      const m = new Date(monday)
      return { monday, sunday: new Date(m.getFullYear(), m.getMonth(), m.getDate() + 6).getTime(), figures: weekFigures(weekRows) }
    })
  const undated = rows.filter((r) => r.start === null)
  return { mode: 'weeks', weeks, undated: undated.length > 0 ? weekFigures(undated) : null }
}

/**
 * The figures as printed, in target units: km to one decimal, whole metres, whole
 * minutes. D+ and time are null when no stage of the set has elevation data ("—")
 */
export function shownWeek(f: WeekFigures): Targets {
  const none = f.missing === f.stages
  return { distance: f.kmTenths / 10, gain: none ? null : f.gain, time: none ? null : f.minutes }
}

/** Each figure against its week target: gap = the figure as printed minus the target */
export function weekChecks(f: WeekFigures, targets: Targets): Record<TargetKind, TargetCheck> {
  const shown = shownWeek(f)
  return {
    distance: targetCheck('distance', shown.distance, targets.distance),
    gain: targetCheck('gain', shown.gain, targets.gain),
    time: targetCheck('time', shown.time, targets.time),
  }
}

/** Whether the cover prints the week block: a target is set, or the pack spans weeks */
export function showWeekBlock(weeks: CoverWeeks, targets: Targets): boolean {
  const anyTarget = targets.distance !== null || targets.gain !== null || targets.time !== null
  return anyTarget || (weeks.mode === 'weeks' && weeks.weeks.length > 1)
}
