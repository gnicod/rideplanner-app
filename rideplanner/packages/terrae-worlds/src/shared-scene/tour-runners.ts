import { dirtyInstances } from '../../instance-updates'
import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'

const capacity = 16, parts = 41
export function runAlong(t: number, speed: number) {
  // A short acceleration, four to six seconds alongside, then a gradual
  // return to the verge. Integrate both ramps so the feet stop with the fan.
  const a = Math.max(0, Math.min(7, t))
  const out = Math.max(0, a - 5.5)
  const stride = a < 1 ? (a * a) / 2 : a - 0.5 - (out * out) / 3
  const effort = Math.min(1, a, (7 - a) / 1.5)
  return { advance: stride * speed, effort, lane: 3.34 - 0.72 * effort }
}

type Runner = { s: number; side: number; speed: number; kit: string; t: number }

// One cycle per 2.22 m, with ground contact for the first 32%.
// During stance the foot moves back as fast as the pelvis moves forward.
// The return arc starts at toe-off, with more heel lift on the backswing.
export function footfall(advance: number, effort: number, side: number) {
  const phase = (advance / 2.22 + (side < 0 ? 0.5 : 0)) % 1
  const flight = Math.max(0, (phase - 0.32) / 0.68)
  const lift = Math.sin(Math.PI * flight)
  const x = 2.22 * (0.16 - phase + flight * flight * (3 - 2 * flight))
  const height = lift * lift * (0.215 + 0.13 * Math.cos(Math.PI * flight))
  return { x: x * effort, height: height * effort, pitch: -0.63 * effort * Math.sin(2 * Math.PI * flight) * lift }
}

// A single rounded profile for the whole articulated crowd, including
// the sun pass. Its broad middle rings take the shirt and shorts stripes.
function runnerForm() {
  const section = [[0, -0.5], [0.32, -0.5], [0.48, -0.32], [0.5, 0.24], [0.41, 0.41], [0.24, 0.5], [0, 0.5]]
  return new THREE.LatheGeometry(section.map(([x, y]) => new THREE.Vector2(x, y)), 8)
}

export function runners(parent: THREE.Group, track: Track, material: THREE.Material) {
  const people: Runner[] = []
  const form = runnerForm()
  const kit = new THREE.InstancedMesh(form, material, capacity * parts)
  kit.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(kit.count * 3), 3)
  kit.instanceColor = colors.setUsage(THREE.DynamicDrawUsage)
  kit.name = 'summit-runners'
  kit.userData.caster = true
  kit.frustumCulled = false
  kit.count = 0
  parent.add(kit)
  const paint = new Map<string, THREE.Color>()
  const slots: string[] = []
  const owners: Runner[] = [], times: number[] = []
  const skins = ['#c9845c', '#e7a171', '#89472d', '#ffbf89']
  const navy = '#18243a', white = '#fff8e9', rubber = '#263140'
  const transform = new THREE.Matrix4()
  let first = 0, lastInk = -1
  function pose(r: Runner) {
    const { advance, effort, lane } = runAlong(r.t, r.speed)
    const s = r.s + advance
    const p = trackAt(track, s), [tx, tz] = tangentAt(track, s)
    const grade = trackAt(track, s + .5).y - trackAt(track, s - .5).y
    const slope = Math.atan(grade)
    const skin = skins[Math.floor(r.s) % skins.length]
    const phase = (advance / 2.22 - .16) * Math.PI * 2
    const hip = .898 - .039 * effort * Math.cos(2 * phase)
    const lean = -.225 * effort
    const sway = r.side * lane + .035 * effort * Math.cos(phase)
    const along = Math.cos(lean), forward = -Math.sin(lean)
    const hair = Math.floor(r.s) % 3 === 0 ? '#633622' : '#231e2b'

    // Write the road basis and the hinge rotation together. No scene
    // nodes, quaternion decompositions or extra draws for individual limbs.
    function piece(x: number, y: number, z: number, w: number, h: number, d: number, colour: string, angle = 0, turn = 0) {
      const c = Math.cos(angle), a = Math.sin(angle)
      const u = tx * Math.cos(turn) - tz * Math.sin(turn)
      const v = tz * Math.cos(turn) + tx * Math.sin(turn)
      transform.set(
        u*c*w, -u*a*h, -v*d, p.x + tx*x - tz*(sway+z),
          a*w,    c*h,    0, p.y + y + .012,
        v*c*w, -v*a*h,  u*d, p.z + tz*x + tx*(sway+z),
            0,      0,    0, 1,
      )
      const i = kit.count++
      kit.setMatrixAt(i, transform)
      if (slots[i] === colour) return
      slots[i] = colour
      let ink = paint.get(colour)
      if (!ink) paint.set(colour, (ink = new THREE.Color(colour)))
      kit.setColorAt(i, ink)
      if (lastInk < 0) first = i
      lastInk = i
    }
    function shirt(y: number, w: number, h: number, d: number, colour: string) {
      piece(forward*y, hip+along*y, 0, w, h, d, colour, lean)
    }
    shirt(.015, .266, .212, .351, navy)
    shirt(.27, .304, .578, .423, r.kit)
    shirt(.133, .314, .072, .433, white)
    shirt(.196, .318, .025, .436, navy)
    shirt(.539, .205, .054, .236, white)
    shirt(.588, .142, .168, .143, skin)
    // Turn towards the riders, with an independent cap brim and shades.
    const gaze = -r.side * (.55 + .17 * Math.cos(phase * .5))
    const hx = forward * .615 + .024, hy = hip + along * .57 + .149
    function head(x: number, y: number, w: number, h: number, d: number, colour: string) {
      piece(hx+x*Math.cos(gaze), hy+y, x*Math.sin(gaze), w, h, d, colour, 0, gaze)
    }
    head(0, 0, .24, .285, .212, skin)
    head(-.05, .024, .176, .223, .231, hair)
    head(.055, .013, .171, .061, .231, navy)
    head(.116, -.014, .059, .062, .046, skin)
    head(0, .112, .267, .132, .242, r.kit)
    head(0, .078, .274, .029, .249, white)
    head(.116, .073, .208, .027, .213, r.kit)

    for (const dir of [-1, 1]) {
      const foot = footfall(advance, effort, dir)
      const x = foot.x, y = .098 + foot.height + grade*x
      const drop = hip - y, leg = .441
      const bend = Math.sqrt(Math.max(0, (leg*leg) / (x*x + drop*drop) - .25))
      const kx = x*.5 + drop*bend, ky = hip - drop*.5 + x*bend
      const thigh = Math.atan2(kx, hip - ky), shin = Math.atan2(x - kx, ky - y)
      const z = .094*dir
      piece(.34*kx, hip+.34*(ky-hip), z, .181, .387, .165, navy, thigh)
      piece(.655*kx, hip+.655*(ky-hip), z, .175, .047, .164, r.kit, thigh)
      piece(.86*kx, hip+.86*(ky-hip), z, .143, .223, .133, skin, thigh)
      piece(.63*kx+.37*x, .63*ky+.37*y, z, .119, .414, .115, skin, shin)
      piece(.14*kx+.86*x, .14*ky+.86*y, z, .1, .216, .098, white, shin)
      piece(.28*kx+.72*x, .28*ky+.72*y, z, .104, .03, .102, r.kit, shin)
      const tilt = foot.pitch + slope
      piece(x+.049, y-.029+grade*.049, z, .281, .123, .127, white, tilt)
      piece(x+.049+.05*Math.sin(tilt), y-.079+grade*.049, z, .289, .042, .134, rubber, tilt)

      // Opposite arm drives forward as the shoe pushes off. The free
      // hand on the riders' side comes up to cheer on alternate strides.
      const arm = -.08 + .73 * effort * dir * Math.sin(phase)
      const ax = forward*.452, ay = hip+along*.452
      const dx = .306*Math.sin(arm), dy = -.306*Math.cos(arm)
      const lateral = dir*.222
      piece(ax+dx*.27, ay+dy*.27, lateral, .154, .253, .143, r.kit, arm)
      piece(ax+dx*.55, ay+dy*.55, lateral, .148, .04, .141, white, arm)
      piece(ax+dx*.82, ay+dy*.82, lateral, .107, .226, .109, skin, arm)
      const salute = dir === -r.side ? .64 * (1 + Math.sin(phase*.5)) : 0
      const elbow = arm + 1.46 + salute
      const ex = .278*Math.sin(elbow), ey = -.278*Math.cos(elbow)
      piece(ax+dx+ex*.46, ay+dy+ey*.46, lateral, .104, .334, .094, skin, elbow)
      piece(ax+dx+ex*.87, ay+dy+ey*.87, lateral, .101, .046, .093, white, elbow)
      piece(ax+dx+ex*1.1, ay+dy+ey*1.1, lateral, .109, .157, .092, skin, elbow)
    }
  }
  let last = Infinity
  return {
    add(s: number, side: number, speed: number, kit: string) {
      people.push({ s, side, speed, kit, t: 0 })
    },
    update(m: number, dt: number) {
      kit.count = 0
      let start = capacity * parts, end = 0
      lastInk = -1
      const seek = Math.abs(m - last) > 15
      last = m
      for (const r of people) {
        const gap = r.s - m
        if (gap > 65 || gap < -46) continue
        if (seek || gap > 12) r.t = THREE.MathUtils.clamp((11 - gap) / 5, 0, 7)
        else if (gap < 11) r.t = Math.min(7, r.t + dt)
        if (kit.count >= capacity * parts) break
        const slot = kit.count / parts
        if (owners[slot] === r && times[slot] === r.t) {
          kit.count += parts
          continue
        }
        owners[slot] = r
        times[slot] = r.t
        start = Math.min(start, kit.count)
        pose(r)
        end = kit.count
      }
      kit.visible = kit.count > 0
      if (!kit.visible) return
      if (end > start) dirtyInstances(kit.instanceMatrix, start, end - start)
      if (lastInk >= 0) dirtyInstances(colors, first, lastInk - first + 1)
    },
    dispose() {
      kit.dispose()
      form.dispose()
    },
  }
}
