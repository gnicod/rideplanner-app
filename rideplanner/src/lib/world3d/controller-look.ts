import { LOOK_RAD_PER_PX } from '@terrae/engine/environment'
import type { ControllerAction } from '../indoor/controller-map'

// The chase camera orbits to the rider's right to look left across the bike.
export function controllerLook(action: ControllerAction): number | undefined {
  switch (action) {
    case 'lookLeft': return Math.PI / (2 * LOOK_RAD_PER_PX)
    case 'lookRight': return -Math.PI / (2 * LOOK_RAD_PER_PX)
    case 'lookBehind': return Math.PI / LOOK_RAD_PER_PX
  }
}
