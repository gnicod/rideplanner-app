import { landscapeStyle } from './src/shared-scene/landscape-style'
import { regionalGeometry } from './src/shared-scene/regional-models'

/** Reuse the authored four-metre bays. World v2 owns the close geometry
 * and already has a continuous mesh for the middle and far distances. */
export function roadsideWall(kind: 'bank' | 'field') {
  const style = landscapeStyle(kind === 'field' ? 'catalunya' : 'provence')!
  const geo = regionalGeometry(style.wall, style)
  // The regional model's white stones take the instance tint directly.
  // Bring the darker courses closer to that tint before a second coat of
  // local stone colour, leaving the lichen and recessed core untouched.
  const ink = geo.getAttribute('color')
  const pos = geo.getAttribute('position')
  const normal = geo.getAttribute('normal')
  for (let i = 0; i < ink.count; i++) {
    if (ink.getY(i) > ink.getX(i) || ink.getX(i) < .15) continue
    const foot = 1 - .28 * Math.max(0, .6 - pos.getY(i))
    const joint = 1 - .42 * Math.abs(normal.getX(i))
    const light = (.5 + .5 * ink.getX(i)) * foot * joint
    ink.setXYZ(i, light, light * .95, light * .83)
  }
  return geo
}
