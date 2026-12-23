import { create } from 'zustand'
import { cleanTarget, readTargets, writeTargets, type TargetKind, type Targets } from '../lib/target-check'
import { WEEK_SLOT } from '../lib/week-target'

// The rider's targets (distance, D+, riding time), kept on this device and held against
// any loaded route. Its own tiny store: route-store untouched. The week target (/team,
// Print all's cover) sits beside it under its own key: a week is not a ride

const storage = () => (typeof localStorage === 'undefined' ? undefined : localStorage)

interface TargetStore {
  targets: Targets
  /** Set (a number) or clear (null) one target, and keep the lot on this device */
  setTarget: (kind: TargetKind, value: number | null) => void
  /** The team's week target: km, D+ and riding time (minutes), each optional */
  weekTargets: Targets
  /** Replace the week target as a whole (the /team editor saves its three fields at once) */
  setWeekTargets: (targets: Targets) => void
}

export const useTargets = create<TargetStore>((set, get) => ({
  targets: readTargets(storage()),
  setTarget: (kind, value) => {
    const targets = { ...get().targets, [kind]: value === null ? null : cleanTarget(kind, value) }
    writeTargets(storage(), targets)
    set({ targets })
  },
  weekTargets: readTargets(storage(), WEEK_SLOT),
  setWeekTargets: (next) => {
    const weekTargets: Targets = {
      distance: cleanTarget('distance', next.distance, WEEK_SLOT.max),
      gain: cleanTarget('gain', next.gain, WEEK_SLOT.max),
      time: cleanTarget('time', next.time, WEEK_SLOT.max),
    }
    writeTargets(storage(), weekTargets, WEEK_SLOT)
    set({ weekTargets })
  },
}))
