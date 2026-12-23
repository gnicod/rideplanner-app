import { buildWorldV2 as build, type WorldV2Options as BaseOptions } from '@terrae/engine/renderer'
import type { RoutePoint } from '@terrae/engine'
import type { RiderKit } from './riders'
import { cyclingPlugin } from './src/v2-scene/cycling-plugin'

export { cyclingPlugin }
export interface WorldV2Options extends BaseOptions {
  riderKit?: RiderKit
}

export function buildWorldV2(stage: HTMLElement, points: readonly RoutePoint[], options: WorldV2Options) {
  const { riderKit, ...world } = options
  return build(stage, points, world, cyclingPlugin(riderKit))
}
