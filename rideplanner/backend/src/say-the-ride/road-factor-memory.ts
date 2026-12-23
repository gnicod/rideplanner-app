import type { Coordinate } from '../shared/types'

/** Road factors remembered (per pod, lost on restart): about 28 x 20 km cells in the Alps */
const ROAD_FACTOR_CELL_DEG = 0.25
const MAX_ROAD_FACTORS = 500

/**
 * Routed km over straight km measured by earlier requests, per profile and start cell: the
 * next request from the same area starts its first headings at the right size (one wave of
 * calls fewer, often). Only steers the search; nothing here reaches a receipt
 */
export class RoadFactorMemory {
  private readonly factors = new Map<string, number>()

  constructor(private readonly max = MAX_ROAD_FACTORS) {}

  private key(start: Coordinate, profile: string): string {
    const cell = (v: number) => Math.floor(v / ROAD_FACTOR_CELL_DEG)
    return `${profile}:${cell(start.lat)}:${cell(start.lng)}`
  }

  get(start: Coordinate, profile: string): number | null {
    return this.factors.get(this.key(start, profile)) ?? null
  }

  set(start: Coordinate, profile: string, factor: number): void {
    const key = this.key(start, profile)
    // Most recent last, the oldest dropped first
    this.factors.delete(key)
    this.factors.set(key, factor)
    if (this.factors.size > this.max) this.factors.delete(this.factors.keys().next().value as string)
  }
}
