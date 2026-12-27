import { SURFACES } from '@terrae/engine/simulation'

// Cosmetic motion only. A freewheeling rider keeps a still crank while the wheels turn.
export function pedalRate(speed: number, grade: number, watts: number, cadence?: number) {
  if (speed <= .05) return 0
  if (cadence !== undefined && Number.isFinite(cadence) && cadence >= 0 && cadence <= 220) return cadence * Math.PI / 30
  if (watts < 10) return 0
  const rpm = Math.max(59, Math.min(105, 86 - grade * 122 + (watts - 180) * .042))
  return rpm * Math.min(1, speed / 2.5) * Math.PI / 30
}

// Stand a little earlier on a steep climb. Hysteresis avoids repeatedly
// sitting down when the reported power oscillates near the threshold.
export function climbPosture(speed: number, grade: number, watts: number, standing: number) {
  const threshold = 349 - Math.max(0, Math.min(1, (grade - .036) / .064)) * 141
  return speed > 1.15 && watts >= threshold - (standing > .5 ? 24 : 0) ? 1 : 0
}

export function previewDistance(speed: number, lean: number) {
  return 3.2 + Math.min(3, speed * .19) + Math.min(2.2, Math.abs(lean) * 7)
}

// The normal chase lens tops out at 45 km/h. Ease out another two degrees downhill.
export function descentFov(speed: number, grade: number) {
  return 2 * Math.max(0, Math.min(1, (speed - 12.5) / 6)) * Math.max(0, Math.min(1, -grade / .05))
}

// World-distance phase prevents vibration on pause. Keep movement under
// two centimetres, with no displacement of the rider or contact points.
export function surfaceMotion(id: number, s: number, speed: number) {
  const road = SURFACES[id]
  const max = road === 'cobbles' ? .018 : road === 'paving' ? .011 :
    road === 'gravel' || road === 'path' ? .008 : 0
  if (!max) return road === 'asphalt' ? .005 * Math.max(0, Math.min(1, (speed - 12) / 6)) * Math.sin(s * .92) : 0
  return max * Math.min(1, speed / 5) * (.65 * Math.sin(s * 2.11) + .35 * Math.sin(s * 4.93))
}

// The crank phase belongs to the rider. Sensor updates only change its rate.
// These filtered values are visual and never feed the trainer or speed model.
export class PedalStroke {
  cadence?: number
  rate = 0
  private rise = 0
  standing = 0
  effort = 0
  drive = 0
  tuck = 0
  sprint = 0

  advance(dt: number, speed: number, grade: number, watts: number, seatedOnly = false) {
    if (dt <= 0) return 0
    const rate = pedalRate(speed, grade, watts, this.cadence)
    this.rate = rate
    const active = rate > 0
    const want = active && !seatedOnly ? climbPosture(speed, grade, watts, this.rise) : 0
    // A longer, eased weight transfer keeps the rider from popping out
    // of the saddle on one high sample. Ease back down on a gear change.
    this.rise = Math.max(0, Math.min(1, this.rise + dt * (want ? 1.55 : -1.94)))
    this.standing = this.rise * this.rise * (3 - 2 * this.rise)
    const effort = active ? Math.min(1, Math.max(0, watts / Math.max(180, rate * 40))) : 0
    this.effort += (effort - this.effort) * (1 - Math.exp(-dt * 4))
    this.drive += ((active ? 1 : 0) - this.drive) * (1 - Math.exp(-dt * 7))
    const coastTuck = !active && grade < -.016 && !seatedOnly ? Math.min(1, Math.max(0, (speed - 6) / 7)) : 0
    const dropsTuck = active && !want && grade < -.025 && !seatedOnly
      ? 0.55 * Math.min(1, Math.max(0, (-grade - .025) / .035)) * Math.min(1, Math.max(0, (speed - 11) / 6))
      : 0
    const lower = Math.max(coastTuck, dropsTuck)
    this.tuck += (lower - this.tuck) * (1 - Math.exp(-dt * 3))
    const attack = active && !seatedOnly && speed > 7 && grade < .065 && watts > (this.sprint > .5 ? 355 : 430)
    this.sprint = Math.max(0, Math.min(1, this.sprint + dt * (attack ? 1.36 : -1.6)))
    return rate * dt
  }

  // The bike rocks opposite the loaded leg around the tyre line. Right
  // crank horizontal and forward is the middle of its downward stroke.
  rock(crank: number) {
    return -Math.cos(crank + .18) * this.drive * (.004 * this.effort + this.standing * (.045 + .047 * this.effort))
  }
}
