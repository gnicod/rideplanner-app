import { SEATED_HIP, RAISED_HIP, ROAD_SHOULDER } from './rider-fit'
import type { PedalStroke } from '../shared/rider-motion'
import { MathUtils, Vector3, type Mesh, type Object3D } from 'three'

const hood = new Vector3(0.642, 0.895, 0.205)
const neck = ROAD_SHOULDER.clone().add(new Vector3(0.115, 0.06, 0))
const elbow = new Vector3(),
  along = new Vector3(),
  bend = new Vector3()
const hand = new Vector3(),
  shoulder = new Vector3(),
  mouth = new Vector3()
const { smoothstep, lerp } = MathUtils

// Slow-motion runout on the short apron beyond the timing line. Integrate
// the last pedal rate separately so freewheeling never restarts the cranks.
export function finishMotion(seconds: number, won: boolean, rate: number, teamWin = false) {
  const t = Math.max(0, seconds)
  const release = smoothstep(t, 0, 1.45)
  // Punch once before the winner opens both arms. Team-mates salute
  // with one hand and return to the bars. Others fold over the hoods.
  const salute = won ? smoothstep(t, .65, 1.4) * (1 - smoothstep(t, 1.6, 2.85))
    : teamWin ? smoothstep(t, 1.12, 1.88) * (1 - smoothstep(t, 2.75, 3.9)) : 0
  const spent = won || teamWin ? 0 : smoothstep(t, .5, 2.6) * (1 - .55 * smoothstep(t, 4, 7))
  return {
    distance: .52 * t + 2.6 * (1 - Math.exp(-t * 1.65)),
    crank: rate * (.48 * (1 - Math.exp(-t / .48)) + .065 * t),
    release, salute, spent,
    punch: salute * Math.sin((t - (won ? 1.4 : 1.88)) * 7),
    victory: won ? smoothstep(t, 1.35, 3.45) : 0,
    pulse: won ? smoothstep(t, 3.45, 4) * Math.sin((t - 4) * 3.6) : 0,
  }
}

type FinishMotion = ReturnType<typeof finishMotion>

/** Each action runs on moving time. Start only on easier sections, finish
 * returning the bottle before leaving the saddle. The TT rig stays separate. */
export class RiderMotion {
  private readonly style: number
  constructor(style = 0) {
    this.style = style
  }

  private time = 0
  private nextDrink = 39
  private nextLook = 12
  private sipping = Infinity
  private turning = Infinity
  private side = 1

  private glance = 0

  step(dt: number, easy: boolean, glance = 0) {
    this.glance = glance
    this.time += dt
    this.sipping += dt
    this.turning += dt
    if (easy && dt > 0) {
      if (this.time >= this.nextDrink && this.turning > 3) {
        this.sipping = 0
        this.nextDrink = this.time + 90 + 13 * Math.cos(this.time)
      } else if (this.time >= this.nextLook && this.sipping > 8) {
        this.turning = 0
        this.side *= -1
        this.nextLook = this.time + 21 + 7 * Math.sin(this.time)
      }
    }
  }

  get drinking() {
    return this.sipping < 5.7
  }

  pose(body: Object3D, head: Object3D, bottle: Object3D, mount: { grip: Vector3; angle: number }, crank: number, standing: number, speed: number, stroke?: PedalStroke, finish?: FinishMotion) {
    const reach = Math.min(this.sipping, 5.7 - this.sipping)
    const grasp = smoothstep(reach, 0, 0.78)
    const lift = smoothstep(reach, 0.79, 2.19)
    const tip = smoothstep(reach, 1.83, 2.44)
    const dip = grasp * (1 - smoothstep(lift, 0, 0.38))
    const look = smoothstep(Math.min(this.turning, 2.1 - this.turning), 0, 0.72)
    const breath = stroke?.breath ?? Math.sin(this.time * 2.35)
    // Pivot over the hip to reach the neck of the bottle. Keep the pelvis
    // aligned with the leg solver through the transition out of the saddle.
    const relax = finish?.release ?? 0
    const victory = finish?.victory ?? 0
    const spent = finish?.spent ?? 0
    const salute = finish?.salute ?? 0
    const effort = stroke?.effort ?? 0
    const load = (stroke?.drive ?? 0) * (1 - grasp) * (1 - relax)
    const sprint = smoothstep(stroke?.sprint ?? 0, 0, .88) * (1 - grasp) * (1 - relax)
    const tuck = (stroke?.tuck ?? 0) * (1 - grasp) * (1 - relax) * (1 - standing)
    const tired = (stroke?.fatigue ?? 0) * (1 - grasp) * (1 - relax) * (1 - tuck)
    const corner = (stroke?.lean ?? 0) * (1 - grasp) * (1 - relax)
    const transfer = Math.cos(crank + .18) * load
    const pump = Math.cos(2 * crank + .57) * load
    const slump = tired * (.12 + .038 * breath)
    const pitch = .105 * relax + .12 * salute - .305 * spent + .84 * victory + .016 * (finish?.pulse ?? 0) - .155 * standing - .307 * dip + .022 * tip + (.012 + .008 * tired) * breath - .087 * tired + .034 * this.style * load
      - .145 * tuck - .207 * sprint + (.004 * effort + .014 * standing) * pump
    const roll = transfer * (.013 * effort + .077 * standing + .035 * tired) - .24 * corner
    const twist = Math.cos(crank - .39) * load * (.024 * effort + .062 * standing + .025 * tired) + this.glance * .12
    body.rotation.set(roll, twist, pitch, 'XYZ')
    body.scale.z = 1 + .009 * breath + .004 * Math.min(1, speed / 10) * Math.sin(17 * this.time)
    // Rotate about the pelvis, not the bottom bracket. Unweight the
    // saddle before moving forward. The leg anchors use this same matrix.
    body.position.copy(SEATED_HIP).negate().applyQuaternion(body.quaternion).add(SEATED_HIP)
    body.position.x += standing * ((RAISED_HIP.x - SEATED_HIP.x) * standing + .006 * pump)
    body.position.y += standing * (RAISED_HIP.y - SEATED_HIP.y + .009 * pump)
    body.position.z += transfer * (.058 * standing + .011 * tired) - corner * .036
    body.updateMatrix()
    head.rotation.set(-roll * .65, this.glance * .88 - .64 * corner + .61 * look * this.side - twist * .81,
      -.72 * victory - .29 * spent + .17 * tip - .12 * dip + .02 * breath - slump + .117 * tuck + .095 * standing + .152 * sprint)
    head.position.copy(neck)
    mouth.set(0.136, -0.005, 0).applyQuaternion(head.quaternion).add(neck).applyMatrix4(body.matrix)
    // From cage to mouth, clear the frame on the right, then tilt.
    const angle = lerp(mount.angle, 1.24, lift) + 0.54 * tip
    bottle.rotation.z = angle
    bottle.position.copy(mount.grip)
    if (lift > 0) {
      mouth.x += 0.058 * Math.sin(angle)
      mouth.y -= 0.058 * Math.cos(angle)
      const arc = 4 * lift * (1 - lift)
      bottle.position.lerp(mouth, lift)
      bottle.position.x += 0.122 * arc
      bottle.position.z += 0.245 * arc
    }
    return grasp
  }
}

/** Solve in three dimensions. The outboard elbow bend keeps the arm clear
 * of the ribs as the hand moves in from the hood towards the cage. */
export function poseArm(
  side: number,
  body: Object3D,
  bottle: Object3D,
  grip: number,
  upper: Mesh,
  lower: Mesh,
  between: (m: Mesh, a: Vector3, b: Vector3) => void,
  sprint = 0,
  finish?: FinishMotion,
) {
  shoulder.copy(ROAD_SHOULDER).setZ(0.188 * side).applyMatrix4(body.matrix)
  // Slide one hand at a time around the bend from the hood into
  // the drop. The two grip points follow the actual bar dimensions.
  const shift = side > 0 ? smoothstep(sprint, .14, .58) : smoothstep(sprint, .55, 1)
  hand.copy(hood)
  hand.x += .032 * Math.sin(Math.PI * shift) - .014 * shift
  hand.y -= .146 * shift
  hand.z = (hand.z + .003 * shift) * side
  if (side > 0 && grip > 0) {
    hand.lerp(bottle.position, grip)
    hand.z += 0.031 * grip + 0.094 * grip * (1 - grip)
  }
  if (side > 0 && finish?.salute) {
    const k = finish.salute
    hand.x = lerp(hand.x, shoulder.x + .21, k)
    hand.y = lerp(hand.y, shoulder.y + .34 + .12 * finish.punch, k)
    hand.z = lerp(hand.z, shoulder.z + .16, k)
  }
  if (finish?.victory) {
    // Sweep out past the face, then extend into a V with soft elbows.
    const k = finish.victory
    const arc = Math.sin(Math.PI * k)
    hand.x = lerp(hand.x, shoulder.x + .06, k) + .13 * arc
    hand.y = lerp(hand.y, shoulder.y + .49 + .031 * finish.pulse, k)
    hand.z = lerp(hand.z, shoulder.z + .295 * side, k) + .21 * arc * side
  }
  along.subVectors(hand, shoulder)
  const length = along.length()
  along.normalize()
  bend.set(-0.6, -1, (0.46 + .15 * shift) * side)
  bend.addScaledVector(along, -bend.dot(along)).normalize()
  elbow
    .copy(shoulder)
    .lerp(hand, 0.51)
    .addScaledVector(bend, Math.sqrt(Math.max(0.0001, 0.305 ** 2 - 0.25 * length ** 2)))
  between(upper, shoulder, elbow)
  between(lower, elbow, hand)
}
