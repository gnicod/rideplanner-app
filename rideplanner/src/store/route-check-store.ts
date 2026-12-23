import { create } from 'zustand'
import type { PlannerWaypoint, RouteData } from '../types'

/**
 * Whether the planner's last routing call failed, and a Retry channel to PlanPanel (which
 * owns the call). Kept out of route-store: the figures that read it (main roads, D+,
 * refills) only need "the line on screen is not for these vias, and routing gave up"
 */
interface RouteCheckStore {
  /** The waypoint list (by identity) whose routing call failed; any edit makes a new list */
  failedFor: PlannerWaypoint[] | null
  /** Bumped by Retry; PlanPanel routes again on each change */
  retryTick: number
  setFailedFor: (waypoints: PlannerWaypoint[] | null) => void
  retry: () => void
  /**
   * The refill check, shared by every useRefillGaps caller (ride card, export, roadbook) so
   * they all say the same thing: the route shape (routeCoords, by identity) the automatic
   * re-check last fired for, the one whose check failed, and the one being checked now
   */
  refillTriedFor: [number, number][] | null
  refillFailedFor: [number, number][] | null
  refillCheckingFor: [number, number][] | null
  setRefill: (patch: Partial<Pick<RouteCheckStore, 'refillTriedFor' | 'refillFailedFor' | 'refillCheckingFor'>>) => void
  /**
   * The planner line (route-store routeData, by identity) and the plan it was routed for
   * (lib/route-line-cache routeLineKey: points, profile, provider, zones). Written by
   * PlanPanel after a call and by the draft restore when it puts a saved line back.
   * PlanPanel skips its automatic call while the line on screen is this one for this key
   */
  routed: { data: RouteData; key: string } | null
  setRouted: (routed: { data: RouteData; key: string } | null) => void
}

export const useRouteCheckStore = create<RouteCheckStore>((set) => ({
  failedFor: null,
  retryTick: 0,
  setFailedFor: (waypoints) => set({ failedFor: waypoints }),
  retry: () => set((s) => ({ failedFor: null, retryTick: s.retryTick + 1 })),
  refillTriedFor: null,
  refillFailedFor: null,
  refillCheckingFor: null,
  setRefill: (patch) => set(patch),
  routed: null,
  setRouted: (routed) => set({ routed }),
}))
