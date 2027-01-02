import { supporterFabric } from './supporter-fabric'
import * as THREE from 'three'

type Point = [number, number, number]
// Centre, half width, half depth and baked bounce light at each cross section.
type Ring = [number, number, number, number, number, number]
const ink = '#18243a',
  sole = '#f5eedb',
  skin = '#d79065',
  cloth = '#efefef'

export function supporterStance(clap: boolean) {
  return { x: clap ? .147 : .194, z: clap ? .11 : -.068, toe: .052 }
}

// Keep the stance, joints and clothes exactly aligned between the two meshes.
// The sign of aPart selects vertices that move with the arms. The magnitude
// selects the fabric or pigment. Colour seams share vertices in the depth pass.
export function supporter(clap = false) {
  const g = makeSupporter(clap, 'main')
  for (const row of ['frontRow', 'backRow'] as const) {
    const model = makeSupporter(clap, row)
    g.userData[row] = model
    g.addEventListener('dispose', () => model.dispose())
  }
  return g
}

function makeSupporter(clap: boolean, row: 'main' | 'frontRow' | 'backRow') {
  const close = row === 'frontRow'
  const distant = row === 'backRow'
  // Only the main model becomes a shadow caster. The two camera models
  // can share each ring vertex directly, with separate normals at the caps.
  const triangles: number[] = []
  // Ring walls are emitted before their caps. The depth pass can reuse
  // a wall corner for the cap because position and joint ID are identical.
  // Keep the separate normals and colours on the lit mesh.
  const depthCorners: number[] = []
  const pos: number[] = [],
    colors: number[] = [],
    joints: number[] = [],
    normals: number[] = []
  const rgb = new THREE.Color()
  // Beyond the front row, connect the same joints directly without
  // intermediate bevels on the calves, shoes, waist or hands.
  const sides = close ? 8 : 5
  const head = close ? 12 : 5
  const limb = close ? 7 : distant ? 3 : 4
  let jersey: THREE.Vector3[][] | undefined
  function section(rings: Ring[], count: number, id: number, color: string, caps = 0, upright = true) {
    rgb.set(color)
    const first = rings[0],
      last = rings[rings.length - 1]
    const axis = upright
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(last[0] - first[0], last[1] - first[1], last[2] - first[2]).normalize()
    // A clapping elbow turns through more than a right angle. Sweep
    // both segments around a common axis, bisecting the bend at the
    // shared ring. A single projection along the chord folds the skin.
    const bent = clap && id === -2 && !upright && rings.length === 3
    const u = new THREE.Vector3()
    let axes: THREE.Vector3[] | undefined
    if (bent) {
      const elbow = new THREE.Vector3().fromArray(rings[1])
      const arm = elbow.clone().sub(new THREE.Vector3().fromArray(first)).normalize()
      const forearm = new THREE.Vector3().fromArray(last).sub(elbow).normalize()
      u.crossVectors(arm, forearm).normalize()
      axes = [arm, arm.clone().add(forearm).normalize(), forearm]
    } else u.crossVectors(axis, Math.abs(axis.z) > 0.94 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1)).normalize()
    const v = new THREE.Vector3()
    // With an odd number of sides the left ring needs a half-step
    // offset to mirror the right palm, including the distant triangle.
    const offset = clap && id < 0 && first[0] < 0 && count % 2 ? 0 : .5
    const visor = id === 3 && first[2] < -.14
    const hair = id === 4 && count === head
    const pts = rings.map(([x, y, z, rx, rz, a], j) => {
      v.crossVectors(axes?.[j] ?? axis, u)
      return Array.from({ length: count }, (_, i) => {
        const angle = (Math.PI * 2 * (i + offset)) / count
        const c = Math.cos(angle),
          s = Math.sin(angle)
        const normal = u
          .clone()
          .multiplyScalar(c / rx)
          .addScaledVector(v, s / rz)
          .normalize()
        const p = new THREE.Vector3(x, y, z).addScaledVector(u, rx * c).addScaledVector(v, rz * s)
        // Paint once on the rings. Reuse the vertex colour for ambient
        // folds and the soft shadow cast by the cap over the brow.
        let light = a, flush = 0
        if (id === 1 && y > .8) {
          const side = Math.abs(c)
          light *= 1 - .34 * side ** 6
          if (close) {
            // Shade the folds below each arm and the tucked side of
            // the waist. Leave the chest clear for the club print.
            if (y === 1.283) light *= 1.13 - .61 * side ** 4
            if (y === 1.375) light *= 1.16 - .44 * side ** 4
            if (y === .867) light *= .96 + .18 * Math.sin(3 * angle)
          }
          if (y > 1.36) light *= .82
          if (close) {
            // Let the fabric bunch above the waistband. The outer
            // seams rise towards the sleeves. The collar dips in front.
            if (y === 1.021) {
              p.y += .026 * c - .011 * Math.cos(3 * angle)
              p.z -= .014 * s * (1 + c)
              light *= .91 + .14 * Math.sin(3 * angle)
            } else if (y > 1.4) p.y -= .025 * Math.max(0, s) ** 2
          }
        } else if (id === 2 && count === head && y > 1.46) {
          if (y < 1.5) light *= .58
          if (y > 1.61 && !clap) light *= 1 - .43 * Math.max(0, s)
          // Keep the jaw narrower than the cheekbones. Round off
          // the temples and shade under the fringe or peak.
          if (close) {
            if (y === 1.465) {
              p.x *= .81
              p.y += .014 * (1 - s)
            }
            if (y === 1.635) light *= .78 + .13 * Math.abs(c) - .22 * Math.max(0, s)
            if (y === 1.535) {
              // Lift the cheekbones just below the glasses. Leave the
              // central pair in place so the lips still meet the face.
              const cheek = Math.max(0, s) * Math.abs(c)
              p.y += .023 * cheek
              p.z -= .011 * cheek * Math.abs(c)
              light *= .75 + .23 * Math.max(0, s) + .43 * cheek
            }
          }
          // A little warmth over each cheek, without tinting the jaw.
          if (y > 1.5 && y < 1.56) flush = Math.max(0, s) * Math.abs(c) * .32
        } else if (close && id === 2 && first[1] > 1.46) {
          flush = .21 // tips of the ears and nose
          light *= y === first[1] ? .65 : .95
        } else if (close && id === 2 && first[1] > 1.38 && first[1] < 1.4) {
          // Occlusion under the jaw and reflected light from the jersey.
          light *= y === first[1] ? .89 : .58
        } else if (visor) {
          // A curled peak and a dark underside. Keep it attached at the brow.
          p.y += .017 * s - .009 * c * c
          light *= y === first[1] ? .45 : .79 + .21 * s
        } else if (id === 3) {
          // Sink the crown seams and shade the two side panels.
          const seam = close && s > 0 && Math.abs(c) > .6 && Math.abs(c) < .8
          if (close && count === head) {
            // A soft low cycling cap with a pinched seam and a band
            // that dips behind the ears. Round off the flat top.
            if (y === first[1]) {
              p.y -= .035 * Math.max(0, -s)
              light *= .57
            } else if (y === last[1]) {
              p.x *= .58
              p.z = z + (p.z - z) * .67
              p.y -= .009
            } else {
              p.y -= seam ? .016 : .008
              p.x *= seam ? .975 : .995
              light *= 1.15
            }
          }
          light *= seam ? .39 : s > .82 ? 1.24 : .65 + .22 * Math.max(0, s)
        } else if (hair) {
          // Sweep the fringe across the forehead and taper behind the ears.
          const fringe = Math.max(0, s)
          if (y === first[1]) {
            p.y += .022 * c * fringe - .068 * Math.max(0, -s)
            if (close) {
              p.y += .007 * Math.cos(5 * angle)
              p.x *= 1.026
              p.z -= .014 * fringe
              light *= .52
            }
          } else {
            p.x += .021 * fringe
            p.z -= .017 * fringe
            if (close) {
              p.y += .009 * Math.sin(3 * angle) + .009 * fringe
              p.x += .006 * Math.cos(4 * angle)
              if (y === last[1]) {
                p.x *= .77
                p.z = z + (p.z - z) * .79
              }
            }
          }
          light *= 1.03 + .49 * Math.sin(4 * angle + y * 12)
        } else if (close && id === 4) {
          light *= .9 + .36 * Math.sin(3 * angle + 8 * y)
          p.y += .011 * c
        } else if (close && id === 6 && y >= 1.4) {
          // Follow the V at the neck with both edges of the ribbing.
          p.y -= .025 * Math.max(0, s) ** 2
          light *= y === first[1] ? .69 : 1.08
        } else if (close && id === 2 && y < .6) {
          // A soft shadow under the shorts, with a warmer knee.
          if (y === .488) flush = .14 * Math.max(0, s)
          if (y === .328) light *= .73 + .33 * Math.max(0, s)
        } else if (id === 5 && first[1] < .6) {
          // The two shorts legs are upright sections. Darken the fold
          // between them, with a sunlit seam on each outer thigh.
          const outer = Math.sign(x) * normal.x
          light *= .71 + .34 * outer + .42 * Math.max(0, outer) ** 4
          if (close && y === first[1]) {
            p.y += .012 * outer + .009 * Math.sin(3 * angle)
            light *= .91 + .14 * Math.sin(3 * angle)
          }
        } else if (bent) {
          // Warm light on the outside, soft occlusion in the crook.
          const inner = -s
          if (j === 1) {
            flush = .08
            light *= .96 - .22 * inner
          }
        } else if (close && id === -1) {
          // Cloth under the raised arm stays darker than the shoulder.
          light *= .86 + .24 * normal.y
        } else if (id === 7) {
          light *= .26 + 1.41 * (y - first[1]) / (last[1] - first[1])
        }
        return { p, normal, a: light, flush, wall: -1, cap: -1 }
      })
    })
    // Fit the trim along the shirt's vertical edges. Separate rings
    // float on one side of a leaning torso and sink into the other.
    if (close && upright && first[1] > .8 && id === 1) jersey = pts.map(ring => ring.map(point => point.p))
    if (jersey && upright && id === 6 && jersey[0].length === count) {
      for (const ring of pts) {
        for (let i = 0; i < count; i++) {
          const { p, normal } = ring[i]
          let j = 1
          while (j < jersey.length - 1 && p.y > jersey[j][i].y) j++
          const a = jersey[j - 1][i], b = jersey[j][i]
          const t = THREE.MathUtils.clamp((p.y - a.y) / (b.y - a.y), 0, 1)
          p.lerpVectors(a, b, t).addScaledVector(normal, .004)
        }
      }
    }
    // A flared shoulder, the curve of a cheek and the taper from
    // elbow to wrist need the longitudinal slope as well as a radial
    // normal. Hard caps still own their separate end-facing normals.
    const tangent = new THREE.Vector3()
    for (let j = 0; j < pts.length; j++) {
      const lo = pts[Math.max(0, j - 1)], hi = pts[Math.min(pts.length - 1, j + 1)]
      for (let i = 0; i < count; i++) {
        const { normal } = pts[j][i]
        if (bent && j === 1) {
          // The bare forearm is longer than the exposed upper arm.
          // Weight both sides equally at the crease.
          const elbow = pts[j][i].p
          tangent.subVectors(hi[i].p, elbow).normalize().add(elbow.clone().sub(lo[i].p).normalize())
        } else tangent.subVectors(hi[i].p, lo[i].p)
        const along = axes?.[j] ?? axis
        const height = tangent.dot(along)
        if (height > 1e-6) normal.addScaledVector(along, -normal.dot(tangent) / height).normalize()
      }
    }
    // Tilt the end normals with the peak rather than lighting it flat.
    const capNormal = visor ? new THREE.Vector3(0, 1, .017 / first[4]).normalize() : axis
    function vert(point: (typeof pts)[number][number], end = 0) {
      if (row !== 'main') {
        const face = end ? 'cap' : 'wall'
        if (point[face] >= 0) {
          triangles.push(point[face])
          return
        }
        point[face] = joints.length
        if (close) depthCorners.push(point.wall)
        triangles.push(point[face])
      }
      const { p, normal, a, flush } = point
      pos.push(p.x, p.y, p.z)
      const n = end ? capNormal : normal
      normals.push(n.x * (end || 1), n.y * (end || 1), n.z * (end || 1))
      colors.push(rgb.r * a * (1 + flush), rgb.g * a * (1 - flush), rgb.b * a * (1 - .5 * flush))
      joints.push(id)
    }
    for (let k = 1; k < pts.length; k++) {
      const lo = pts[k - 1],
        hi = pts[k]
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count
        // Mirror the diagonal too. A twisted quad in the crook can
        // otherwise produce an inward crease on just one arm.
        const split = bent && first[0] < 0
        vert(lo[i])
        vert(lo[next])
        vert(split ? hi[i] : hi[next])
        vert(split ? lo[next] : lo[i])
        vert(hi[next])
        vert(hi[i])
      }
    }
    for (let i = 1; i < count - 1; i++) {
      if (caps & 1) {
        const lo = pts[0]
        vert(lo[0], -1)
        vert(lo[i + 1], -1)
        vert(lo[i], -1)
      }
      if (caps & 2) {
        const hi = pts[pts.length - 1]
        vert(hi[0], 1)
        vert(hi[i], 1)
        vert(hi[i + 1], 1)
      }
    }
  }
  function link(a: Point, b: Point, w: number, r: number, id: number, color: string, caps = 0) {
    section(
      [
        [...a, w, w, 0.76],
        [...b, r, r, 1],
      ],
      limb,
      id,
      color,
      caps,
      false,
    )
  }
  function round(x: number, y: number, z: number, w: number, h: number, d: number, id: number, color: string, n = 6) {
    section(
      [
        [x, y - h, z, w * 0.58, d * 0.6, 0.64],
        [x, y, z, w, d, 0.92],
        [x, y + h, z, w * 0.63, d * 0.66, 1],
      ],
      n,
      id,
      color,
      3,
    )
  }
  const stance = supporterStance(clap)
  const shift = clap ? -0.035 : 0.031
  for (const sign of [-1, 1]) {
    const x = sign * stance.x
    const z = sign * stance.z
    const knee: Point = [sign * 0.126 + shift, 0.488, z * 0.64 - 0.045]
    const shin: Point = [x, 0.072, z]
    // Join the tilted thighs inside the hip section. Their open top
    // edges used to pierce the shirt above its hem on both stances.
    const hip: Point = [sign * 0.078 + shift, 0.855, 0]
    const hem: Point = [knee[0], 0.542, knee[2]]
    // Separate the trainer's heel from the toe, with a bright sole and sock.
    if (!close) {
      section(
        [
          [x, 0.002, z - stance.toe, 0.094, 0.175, 0.44],
          [x, 0.13, z - 0.042, 0.078, 0.152, 0.93],
        ],
        4,
        0,
        sole,
        2,
      )
    } else
      section(
        [
          [x, 0.002, z - stance.toe, 0.094, 0.175, 0.44],
          [x, 0.076, z - 0.06, 0.092, 0.17, 0.89],
          [x, 0.136, z, 0.067, 0.088, 0.93],
        ],
        sides,
        0,
        sole,
        2,
      )
    if (close) {
      section(
        [
          [x, 0.035, z - 0.053, 0.096, 0.178, 0.6],
          [x, 0.077, z - 0.06, 0.095, 0.173, 0.9],
        ],
        8,
        1,
        cloth,
      )
      section(
        [
          [x, 0.095, z, 0.064, 0.071, 0.73],
          [x, 0.206, z, 0.069, 0.076, 1],
        ],
        7,
        0,
        sole,
      )
      section(
        [
          [x, 0.178, z, 0.071, 0.077, 0.85],
          [x, 0.19, z, 0.071, 0.077, 0.88],
        ],
        7,
        0,
        ink,
      )
    }
    if (!close) {
      link(shin, hem, 0.066, 0.079, 2, skin)
    } else
      section(
        [
          [...shin, 0.052, 0.059, 0.67],
          [x, 0.328, z * 0.86, 0.072, 0.077, 0.91],
          [...knee, 0.071, 0.072, 1],
          [...hem, 0.078, 0.079, 0.53],
        ],
        limb,
        2,
        skin,
      )
    section([[...hem, .1, .1, .76], [...hip, close ? .119 : .103, close ? .104 : .091, 1]], limb, 5, ink, 1)
  }
  // At fewer than about 18 screen pixels in height, use continuous
  // contours for the torso, head and hat. Keep the shoes, two legs, both
  // independent arms, stable pigments and exactly the same gesture.
  if (distant) {
    section(
      [
        [shift, 0.828, 0, 0.27, 0.17, 0.57],
        [shift, 0.91, 0, 0.25, 0.16, 0.8],
      ],
      4,
      5,
      ink,
    )
    section(
      [
        [shift, 0.87, 0, 0.27, 0.18, 0.65],
        [0, 1.34, -0.024, 0.3, 0.18, 1],
        [0, 1.43, -0.03, 0.12, 0.1, 0.76],
      ],
      4,
      1,
      cloth,
      2,
    )
    section(
      [
        [0, 1.394, -0.05, 0.08, 0.105, 0.6],
        [0, 1.637, -0.066, 0.15, 0.166, 1],
      ],
      4,
      2,
      skin,
      1,
    )
    section(
      [
        [0, 1.624, -0.07, 0.157, 0.18, 0.77],
        [0, 1.755, -0.045, 0.109, 0.115, 0.93],
      ],
      4,
      clap ? 4 : 3,
      clap ? '#472d28' : cloth,
      2,
    )
    if (!clap)
      section(
        [
          [0, 1.646, -0.16, 0.145, 0.143, 0.57],
          [0, 1.669, -0.16, 0.144, 0.139, 0.95],
        ],
        4,
        3,
        cloth,
        3,
      )
  } else {
    // Weighted hips, relaxed waist, flared shoulder seam and a recessed collar.
    section(
      [
        [shift, 0.828, 0, close ? 0.22 : 0.239, close ? 0.148 : 0.157, 0.45],
        [shift, 0.916, 0, 0.208, 0.125, 0.82],
      ],
      sides,
      5,
      ink,
      1,
    )
    if (!close) {
      section(
        [
          [shift, 0.867, 0, 0.233, 0.15, 0.65],
          [0, 1.31, -0.023, 0.257, 0.16, 1],
          [0, 1.423, -0.03, 0.095, 0.094, 0.61],
        ],
        sides,
        1,
        cloth,
        1,
      )
    } else
      section(
        [
          [shift, 0.867, 0, 0.233, 0.15, 0.65],
          [shift, 1.021, -0.007, 0.205, 0.135, 0.82],
          [0, 1.283, -0.023, 0.257, 0.16, 1],
          [0, 1.375, -0.024, 0.216, 0.122, 0.97],
          [0, 1.423, -0.03, 0.095, 0.094, 0.61],
        ],
        sides,
        1,
        cloth,
        1,
      )
    if (close) {
      section(
        [
          [0.007, 1.19, -0.02, 0.246, 0.158, 0.93],
          [0.003, 1.234, -0.022, 0.255, 0.163, 1],
        ],
        sides,
        6,
        sole,
      )
      section(
        [
          [shift, 0.886, 0, 0.238, 0.154, 0.71],
          [shift, 0.906, 0, 0.235, 0.153, 0.76],
        ],
        sides,
        6,
        sole,
      )
      section(
        [
          [0, 1.4, -0.03, 0.136, 0.112, 0.68],
          [0, 1.424, -0.03, 0.099, 0.098, 0.84],
        ],
        sides,
        6,
        sole,
      )
    }
    section(
      [
        [0, 1.396, -0.03, 0.079, 0.076, 0.57],
        [0, 1.56, -0.058, 0.078, 0.075, 0.49],
      ],
      limb,
      2,
      skin,
    )
    section(
      [
        [0, 1.465, -0.094, 0.073, 0.086, 0.63],
        [0, 1.535, -0.061, 0.119, 0.127, 0.91],
        [0, 1.635, -0.062, 0.122, 0.137, 1],
        // The upper skull stays inside the crown as it tapers.
        [0, close ? 1.682 : 1.709, -0.059, close ? 0.088 : 0.098, close ? 0.09 : 0.102, 0.69],
      ],
      head,
      2,
      skin,
      3,
    )
    section(
      [
        [0, 1.627, -0.052, 0.128, 0.139, 0.64],
        [0, 1.711, -0.05, 0.125, 0.14, 0.95],
        [0, 1.759, -0.046, 0.075, 0.079, 1],
      ],
      head,
      clap ? 4 : 3,
      clap ? '#472d28' : cloth,
      2,
    )
    if (!clap)
      section(
        [
          [0, 1.646, -0.165, 0.129, 0.124, 0.52],
          [0, 1.665, -0.166, 0.126, 0.118, 0.98],
        ],
        sides,
        3,
        cloth,
        3,
      )
    if (close) {
      for (const sign of [-1, 1]) {
        round(sign * 0.117, 1.566, -0.032, 0.018, 0.032, 0.022, 2, skin)
        // Tinted lenses with a narrow sky reflection and a wraparound temple.
        round(sign * 0.053, 1.596, -0.183, 0.055, 0.033, 0.024, 7, ink)
        round(sign * 0.052, 1.611, -0.205, 0.038, 0.007, 0.004, 8, '#5489a4', 4)
        link([sign * 0.092, 1.603, -0.186], [sign * 0.128, 1.611, -0.02], 0.011, 0.008, 9, ink)
      }
      round(0, 1.559, -0.187, 0.016, 0.022, 0.023, 2, skin)
      round(0, 1.514, -0.181, 0.037, 0.015, 0.008, 10, '#602e2a')
      round(0, 1.52, -0.186, 0.027, 0.005, 0.006, 10, sole)
      if (clap) {
        // Draw the hair into the nape, then let the gathered locks
        // fall behind the neck. Shade the pinch where they meet.
        section(
          [
            [.026, 1.465, .102, .042, .036, .58],
            [.017, 1.54, .109, .073, .065, 1.18],
            [0, 1.604, .093, .05, .048, .36],
            [0, 1.67, .062, .079, .064, 1.19],
          ],
          6, 4, '#472d28', 3,
        )
      }
    } else
      section(
        [
          [0, 1.57, -0.077, 0.127, 0.136, 0.9],
          [0, 1.62, -0.078, 0.129, 0.142, 1],
        ],
        6,
        0,
        ink,
      )
  }
  for (const side of [-1, 1]) {
    const shoulder: Point = [side * 0.187, 1.321, -0.03]
    const elbow: Point = clap ? [side * 0.281, 1.109, -0.197] : [side * 0.355, 1.557, -0.125]
    const hand: Point = clap ? [side * 0.058, 1.33, -0.377] : [side * 0.468, 1.854, -0.192]
    const end = shoulder.map((x, i) => x * 0.41 + elbow[i] * 0.59) as Point
    link(shoulder, end, 0.105, 0.087, -1, cloth, distant ? 2 : 3)
    if (!clap) {
      // Continuous skin through the elbow. Both arm segments share the
      // shoulder rotation and the wrist stays at the prop's grip.
      section(
        [
          [...end, .069, .069, .66],
          [...elbow, .059, .059, .9],
          [...hand, .038, .038, .94],
        ],
        limb, -2, skin, 0, false,
      )
    } else {
      section(
        [
          [...end, .07, .07, .66],
          [...elbow, .06, .079, .85],
          [...hand, .037, .037, .95],
        ],
        limb, -2, skin, 0, false,
      )
    }
    if (close) {
      const band = hand.map((x, i) => x * 0.8 + elbow[i] * 0.2) as Point
      link(band, hand.map((x, i) => x * 0.87 + elbow[i] * 0.13) as Point, 0.049, 0.048, -6, sole, 3)
      link(shoulder.map((x, i) => x * 0.5 + elbow[i] * 0.5) as Point, end, 0.096, 0.09, -6, sole, 2)
      // A broad palm, bent thumb and four tapered fingers. Turn the
      // clapping palms in towards one another without crossing X = 0,
      // which selects the shoulder in both the depth and colour shaders.
      const [x, y, z] = hand
      section(
        [
          [x, y - .018, z, clap ? .03 : .041, .037, .71],
          [x, y + .048, z, clap ? .03 : .055, clap ? .054 : .031, 1],
          [x, y + .079, z, clap ? .022 : .052, clap ? .049 : .022, .83],
        ],
        limb, -2, skin, 2,
      )
      const thumb: Point = [x - side * (clap ? .013 : .06), y + .083, z - (clap ? .061 : .036)]
      link([x - side * (clap ? .006 : .019), y + .008, z - .012], thumb, .024, .014, -2, skin, 2)
      for (let finger = 0; finger < 4; finger++) {
        const across = (finger - 1.5) * .023
        const reach = [.15, .16, .15, .13][finger]
        const base: Point = [x + (clap ? 0 : side * across), y + .068, z + (clap ? across : 0)]
        const tip: Point = [
          x + side * (clap ? -.022 : across * 1.38), y + reach, z + (clap ? across * 1.16 : -.017),
        ]
        section([[...base, .018, .017, .75], [...tip, .011, .011, 1]], 4, -2, skin, 2, false)
      }
    } else if (clap) {
      // The square and triangular sections present different widths to
      // the opposite palm. Keep the inside edge at x = ±.028 on both.
      const width = distant ? .03 : .03 * Math.SQRT2
      section(
        [
          [hand[0], hand[1] - .026, hand[2], width, .057, .76],
          [hand[0], hand[1] + .112, hand[2], width, .049, 1],
        ],
        limb, -2, skin, 3, false,
      )
    } else link([hand[0], hand[1] - 0.026, hand[2]], [hand[0], hand[1] + 0.112, hand[2]], 0.056, 0.045, -2, skin, 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(joints, 1))
  if (triangles.length) g.setIndex(triangles)
  if (close) {
    g.userData.depthCorners = Uint16Array.from(depthCorners)
    g.userData.crowdPose = poseCorner
    g.userData.clapping = clap
  }
  g.userData.stance = stance
  g.userData.crowd = true
  g.userData.crowdGaze = gaze
  return g
}

// Camera index construction only. Bound the exact vertex motions used by
// gesture() and palette below. Each clapping corner of an arm translates
// by reach times one vector, mirrored at x=0. Keep the entire palm
// rigid, share the travel with the elbow and anchor the sleeve at the shoulder.
const applause = { contact: -.028, open: .162, low: -.14, high: .10, shoulderZ: -.065, slope: 4 }
function poseCorner(p: THREE.Vector3, band: number, pose: number) {
  const side = Math.sign(p.x)
  if (band < 0) {
    const reach = THREE.MathUtils.clamp((applause.shoulderZ - p.z) * applause.slope, 0, 1)
    p.x += side * reach * (pose > 2 ? applause.open : applause.contact)
    p.y += reach * (pose % 2 ? applause.high : applause.low)
  } else if (band === 10) {
    p.y = 1.52 + (p.y - 1.52) * (pose === 1 ? .57 : 1.56) + Math.abs(p.x) * (pose === 1 ? .22 : .035)
  } else {
    const x = side * .052
    if (band === 7) p.set(x + (p.x - x) * .29, 1.596 + (p.y - 1.596) * .39, -.184 + (p.z + .184) * .44)
    if (band === 8) p.set(x + (p.x - x) * .83, 1.605 + (p.y - 1.596) * .94, -.184 + (p.z + .184) * .46)
  }
}

// Yaw around the neck. These limits also bound the camera index, even
// when a TV camera is well away from the rider attracting attention.
const gaze = { neck: 1.45, pivot: -.058, sine: .5, radius: 27 }

// Controller shared with hand-held signs and bells, including the sun pass.
export const cheerGLSL = `
  uniform float villageTime, villageMotion;
  uniform vec2 villageRider;

  // The spectator and the rider are both in track coordinates. Each
  // spectator picks up the rider a little earlier or later than the next.
  float attention(vec2 toRider, float phase) {
    return 1.-smoothstep(42., 290.+${gaze.radius ** 2 - 290}.0*fract(phase*.771), dot(toRider,toRider));
  }

  mat2 partRotation(float angle) {
    float c = cos(angle), s = sin(angle);
    return mat2(c,s,-s,c);
  }

  vec3 cheer(vec3 p, float side, float phase, float beats, inout vec3 n) {
    float pose = fract(phase*.327 + side*.241);
    float lift = -.46 + .48*sin(phase+side);
    // A longer hold at the top on one side, loose wrist-height
    // sweeps on the other. The cadence comes from the same world clock.
    float approach = attention(villageRider-instanceMatrix[3].xz,phase);
    float stroke = sin(beats+side*.8);
    float wave = villageMotion * (.13 + .08*approach + .10*fract(phase*.843 + side*.19))
                 * mix(stroke, 1.-.5*(1.-stroke)*(1.-stroke), pose);
    // Some free hands hang beside the hip between riders. Lift the
    // arm towards the road as the race arrives. The two sides differ
    // by .482 of a turn, so only one can rest. Props use pose < .62.
    bool low = pose >= .83;
    if (low) {
      lift = -2.31 + .52*approach;
      wave *= .21 + .43*approach;
    }
    // Let the elbow fold when the upper arm swings out. The same
    // transform moves the palm, wristband, bell and placard grip.
    if (p.y > 1.56) {
      float bend = low ? -.24 + .35*approach : clamp(.15 - .81*lift - .76*wave*side, 0., 1.);
      mat2 flex = partRotation(side * bend * smoothstep(1.56, 1.62, p.y));
      vec2 elbow = vec2(.355*side, 1.557);
      p.xy = elbow + flex*(p.xy - elbow);
      n.xy = flex*n.xy;
    }
    mat2 swing = partRotation(side*lift + wave);
    vec2 shoulder = vec2(.187*side,1.321);
    p.xy = shoulder + swing*(p.xy-shoulder);
    n.xy = swing*n.xy;
    // Only the free arm can lean out and down towards the passing riders.
    if (pose >= .64) {
      // The road is local -Z. Reach down towards the rider or out
      // over the rail, keeping raised placards in the upright pose.
      float lean = low ? .14 : -.43 - 4.65*(pose-.64);
      mat2 pitch = partRotation(lean + .58*wave*side + .64*approach);
      vec2 pivot = vec2(1.321,-.03);
      p.yz = pivot + pitch*(p.yz-pivot);
      n.yz = pitch*n.yz;
    }
    return p;
  }
`

// Deform in local space, before Three applies the instance and view
// transforms to the normal. The depth shader has no normal attribute.
export function supporterPose(source: string, pose: string, lit: boolean) {
  const start = '#include <begin_vertex>'
  const normals = '#include <defaultnormal_vertex>'
  const setup = start + '\n' + (lit ? '' : 'vec3 objectNormal = vec3(0.);\n') + pose
  if (!lit) return source.replace(start, setup)
  return source.replace(start, '').replace(normals, setup + '\n' + normals)
}

// Both the camera and the light use these shoulder pivots. A shadow can't
// depend on the light's camera position. Drive the gestures from world time.
function gesture(clap: boolean) {
  return `
 float phase = dot(instanceMatrix[3].xz, vec2(.691,.123));
 float band = abs(aPart);
 if(aPart < -.5){
   float side = sign(position.x);
   float beats = villageTime * (4.8 + 2.7 * fract(phase * .462)) + phase;
   ${
     clap
       ? `
     float reach = clamp((${applause.shoulderZ}-position.z)*${applause.slope}.0,0.,1.);
     // Close quickly, hold contact briefly, then ease back out. Both
     // hands share an accent that rises and falls over several claps.
     // Use the cross-road coordinate too. On a long straight, two
     // neighbours can have almost identical phases even on different rows.
     float rhythm = fract(dot(instanceMatrix[3].xz,vec2(2.139,1.653)));
     float accent = .5 + .5*sin(6.28*rhythm + villageMotion*beats*.217);
     float stroke = max(0., 1.11*abs(sin(villageMotion*beats*.915 + 6.28*rhythm))-.11);
     float approach = attention(villageRider-instanceMatrix[3].xz,phase);
     float spread = stroke * (.38 + .38*accent + .24*approach);
     float height = .57*rhythm + .19*accent + .06*spread + .18*approach;
     vec2 clap = vec2(side*mix(${applause.contact},${applause.open},spread),
                     mix(${applause.low},${applause.high},height));
     transformed.xy += reach*clap;
     // Inverse transpose of the shear between shoulder and wrist.
     if (reach > 0. && reach < 1.) objectNormal.z += dot(objectNormal.xy,clap)*${applause.slope}.0;
   `
       : `
     transformed = cheer(transformed,side,phase,beats,objectNormal);
   `
   }
 }
 `
}
// Turn the entire head after posing the mouth, glasses and eyebrows.
// Local -Z faces the road. Project onto local X to choose the turn,
// keeping the same orientation in the shadow, depth and colour passes.
const follow = `
 vec2 toRider = villageRider - instanceMatrix[3].xz;
 if(aPart >= 0. && position.y > ${gaze.neck} && dot(toRider,toRider) < ${gaze.radius ** 2}.0){
   float across = dot(toRider,instanceMatrix[0].xz)*inversesqrt(max(4.,dot(toRider,toRider)));
   float s = attention(toRider,phase)*clamp(across,-${gaze.sine},${gaze.sine});
   float c = sqrt(1.-s*s);
   mat2 turn = mat2(c,s,-s,c);
   vec2 pivot = vec2(0.,${gaze.pivot});
   transformed.xz = pivot + turn*(transformed.xz-pivot);
   objectNormal.xz = turn*objectNormal.xz;
 }
`

const palette = `
  // Stable features, including when a person moves to another draw page.
  // Sample the verge along different axes. A single phase locks
  // neighbours into runs of identical caps, lenses and trousers.
  float shade = fract(dot(instanceMatrix[3].xz,vec2(1.601,-2.337)));
  float style = fract(dot(instanceMatrix[3].xz,vec2(-2.187,.763)));
  #ifdef USE_INSTANCING_COLOR
    vec3 dye = instanceColor.rgb;
  #else
    vec3 dye = vec3(1.0);
  #endif
  vColor.rgb = color;
  // The number attached to a vertex is shared by all three row
  // meshes. Pick the clothes from world position, never the draw slot.
  float kit = fract(dot(instanceMatrix[3].xz,vec2(.913,1.729)));
  if (band==1.) {
    // Raglan shoulders, matching sleeves or a dark club jersey. Keep
    // the local colours at the wrists and on both sides of the chest.
    vec3 navy = vec3(.019,.046,.098);
    vec3 sleeve = kit < .19 ? navy : kit < .38 ? vec3(.96,.91,.78) : dye;
    vec3 body = kit > .81 ? mix(navy, dye, .08) : kit < .14 ? vec3(.91,.86,.75) : dye;
    vColor.rgb *= (aPart < 0. ? sleeve : body)*1.08;
  }
  if (band==0. && position.y < .3) {
    // Team-coloured soles, canvas uppers and contrasting sock cuffs.
    vec3 graphite = vec3(.034,.051,.081);
    vec3 upper = kit < .34 ? graphite : kit < .69 ? dye*.85+.045 : vec3(.95);
    vec3 sock = shade < .21 ? graphite : shade < .41 ? dye*.6+.09 : vec3(1.);
    vColor.rgb *= position.y > .14 ? sock : position.y < .024 ? vec3(.68) : upper;
  }
  if (band==2.) {
    vColor.rgb *= mix(vec3(.29,.19,.19),vec3(1.5,1.77,1.99),smoothstep(-.05,1.14,shade));
    // The chin and jaw of some supporters catch a cool beard shadow.
    // Use the rest pose so it stays attached when heads follow a rider.
    if (aPart > 0. && kit < .29 && position.y > 1.46 && position.y < 1.55 && position.z < -.07)
      vColor.rgb *= mix(vec3(.24,.31,.39),vec3(.75,.78,.81),smoothstep(1.48,1.55,position.y));
  }
  if (band==3.) {
    // Match the centre panel of the casquette to the jersey. Reuse
    // the same colour seed on the visor and through all row changes.
    vec3 cap = style < .32 ? vec3(.02,.04,.08) : style < .65 ? dye : vec3(1.,.96,.89);
    bool front = abs(position.x) < .065 && position.z < -.13 && position.y > 1.69;
    // A contrasting underside and piping at the outside of the peak.
    if (position.z < -.217) cap = kit < .5 ? dye : vec3(.028,.052,.086);
    vColor.rgb *= front && kit < .67 ? (style < .65 ? vec3(1.,.95,.81) : dye) : cap;
  }
  if (band==4.) vColor.rgb *= mix(vec3(.23,.25,.32),vec3(5.,4.7,3.8),smoothstep(.2,1.,style));
  if (band==5.) {
    // Independent trouser fabric, from dark twill to faded denim,
    // sandstone chinos or a coordinated racing kit.
    vec3 shorts = kit < .34 ? vec3(.73,.78,.85) :
                  kit < .65 ? vec3(4.5,6.7,7.8) :
                  kit < .81 ? vec3(54.,19.,5.15) :
                  vec3(1.) + dye * vec3(24.,12.,6.);
    vColor.rgb *= shorts;
  }
  if (band==7. && style >= .42) {
    vec3 mirror = kit < .4 ? vec3(2.3,4.,4.6) : kit < .7 ? vec3(9.,2.,.57) : vec3(.5);
    vColor.rgb *= mirror;
  }
  // Bare eyes and brows use the same vertices as shades and glints.
  if (band==10.) {
    // Animate the existing lip and teeth rings around the upper gum.
    // A mix of cadences and pauses keeps the crowd from chanting in sync.
    float call = villageTime * (5.7 + fract(phase*.673)*3.4) + phase;
    float voice = smoothstep(-.7,1.,sin(call)*.68 + .46*sin(call*.44 + phase));
    float openMouth = mix(.24, voice, clamp(villageMotion,0.,1.));
    float stretch = mix(.57,1.56,openMouth);
    float smile = mix(.22,.035,openMouth);
    transformed.y = 1.52 + (position.y-1.52)*stretch + abs(position.x)*smile;
    objectNormal.y /= stretch;
    objectNormal.x -= sign(position.x)*smile*objectNormal.y;
  }
  if (style < .42 && band >= 7. && band <= 9.) {
    vec3 anchor = vec3(sign(position.x)*.052,1.596,-.184);
    if (band==7.) {
      transformed = anchor + (position-anchor)*vec3(.29,.39,.44);
      objectNormal /= vec3(.29,.39,.44);
    }
    if (band==8.) {
      transformed = anchor + (position-anchor)*vec3(.83,.94,.46) + vec3(0.,.009,0.);
      objectNormal /= vec3(.83,.94,.46);
      vColor.rgb = vec3(.044,.026,.023);
    }
    if (band==9.) transformed = anchor;
  }
  if (band==6.) {
    vec3 trim = style<.23 ? vec3(.027,.047,.09) : style<.54 ? dye : vec3(1.);
    // Keep a contrasting collar and cuffs while letting some shirts
    // carry just the flag crest on a tone-on-tone chest panel.
    bool chest = aPart == 6. && position.y > 1. && position.y < 1.3;
    vColor.rgb *= chest && kit < .45 ? dye : trim;
  }
`

// The cheering stand borrows two panels of the stage flag sheet. It
// does not own the texture, and never needs an extra draw or UV buffer.
const prints = new WeakMap<THREE.Material, { map: THREE.Texture; panels: THREE.Vector4 }>()
export function printSupporters(stand: THREE.Material, map: THREE.Texture, home: number, visitors: number) {
  const centre = (panel: number) => [((panel % 4) + 0.5) / 4, 1 - (Math.floor(panel / 4) + 0.5) / 4] as const
  const panels = new THREE.Vector4(...centre(home), ...centre(visitors))
  prints.set(stand, { map, panels })
}

// A torso faces local -Z. Turn the front print towards the viewer
// and fade the ink into the cloth at the side seams. Derivatives are
// taken before branching so moving sleeves do not affect atlas mip levels.
const clubPrint = `
      vec2 jacobian = vec2(shirt.w < -.02 ? -2.07 : 2.07, 2.52);
      vec2 dx = .25 * jacobian * across;
      vec2 dy = .25 * jacobian * along;
      if (shirt.z >= .57 && shirt.z < .90 && weave > 0.) {
        vec2 centre = shirt.z < .78 ? jerseyPanels.xy : jerseyPanels.zw;
        vec2 stitch = (shirt.xy - vec2(.003,1.141))*jacobian;
        vec2 uv = centre + .25*clamp(stitch,vec2(-.42),vec2(.42));
        vec3 crest = textureGrad(jerseySheet,uv,dx,dy).rgb;
        float border = 1.-smoothstep(.413,.455,max(abs(stitch.x),abs(stitch.y)));
        float seam = smoothstep(.015,.065,abs(shirt.w+.02));
        diffuseColor.rgb = mix(diffuseColor.rgb,crest, border*weave*seam*.93);
      }
`

// Use the garment's own colours and seams on the fans. In the shared
// landscape shader, two world-space terrain samples would otherwise
// slide across arms as they wave and apply stone relief to skin.
export function crowdSurface(source: string) {
  const start = 'vec4 txT0 = texture2D(uTexTerrain, vFxW.xz * 0.036);'
  const finish = 'float fxTexWarm = txT0.b;'
  const from = source.indexOf(start), to = source.indexOf(finish, from)
  if (from < 0 || to < from || source.slice(from, to).includes('}')) return source
  // Each terrain style in the shared shader repeats the same sample.
  const terrain = source.slice(from, to + finish.length)
  return source.replaceAll(terrain, 'float fxTexMac = .48, fxTexMic = .5, fxTexWarm = .5, fxTexBump = 0.;')
}

export function standMaterial(
  base: THREE.MeshLambertMaterial,
  clap: boolean,
  clock: THREE.IUniform,
  motion: THREE.IUniform,
  rider: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2() },
  fabric?: THREE.DataTexture,
) {
  const folds = fabric ?? supporterFabric()
  const paint = base.clone()
  if (!fabric) paint.addEventListener('dispose', () => folds.dispose())
  paint.flatShading = false
  const depth = new THREE.MeshDepthMaterial({ colorWrite: false })
  const key = base.customProgramCacheKey() + (clap ? '|clapping' : '|cheering')
  paint.customProgramCacheKey = () => (prints.has(paint) ? key + '|club' : key)
  depth.customProgramCacheKey = () => key + '|sun'
  paint.userData.rigidParts = true
  paint.userData.crowdDepth = depth
  paint.userData.cheerClock = { villageTime: clock, villageMotion: motion, villageRider: rider }
  const joint = gesture(clap)
  function animate(sh: THREE.WebGLProgramParametersWithUniforms, tint: boolean) {
    Object.assign(sh.uniforms, paint.userData.cheerClock)
    sh.vertexShader =
      `
      attribute float aPart;
      ${cheerGLSL}
    ` + supporterPose(sh.vertexShader, joint + (tint ? palette : '') + follow, tint)
  }
  paint.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile.call(paint, sh, r)
    animate(sh, true)
    sh.uniforms.shirtFolds = { value: folds }
    sh.fragmentShader = 'uniform sampler2D shirtFolds;\n' + crowdSurface(sh.fragmentShader)
    const print = prints.get(paint)
    if (print) {
      sh.uniforms.jerseySheet = { value: print.map }
      sh.uniforms.jerseyPanels = { value: print.panels }
      sh.fragmentShader = 'uniform sampler2D jerseySheet; uniform vec4 jerseyPanels;\n' + sh.fragmentShader
    }
    // Print the jersey in garment coordinates. A derivative-based fade
    // removes subpixel pattern flicker on distant shirts and during cuts.
    sh.vertexShader =
      'varying vec4 shirt;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `
      // Break up runs of matching prints along regularly spaced barriers.
      float cut = fract(phase*.713 + shade * style * 7.);
      bool top = aPart == 1. && position.y > .7;
      ${print ? 'top = top || (cut >= .57 && cut < .90 && aPart == 6. && position.y > 1. && position.y < 1.3);' : ''}
      shirt = vec4(position.xy, top ? cut : -1., position.z);
      #include <project_vertex>`,
      )
    sh.fragmentShader =
      'varying vec4 shirt;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 across = dFdx(shirt.xy), along = dFdy(shirt.xy);
      vec2 thread = abs(across) + abs(along);
      float weave = 1.-smoothstep(.012,.049,max(thread.x,thread.y));
      ${print ? clubPrint : ''}
      if(shirt.z >= 0. && weave > 0.) {
        if(shirt.z < .095){
          vec2 cloth = shirt.xy*10.;
          cloth.x += .5*mod(floor(cloth.y),2.);
          vec2 q=fract(cloth)-.5;
          float dots = 1.-smoothstep(.044,.109,dot(q,q));
          vec3 polka = mix(vec3(.92,.9,.82),vec3(.84,.018,.024),dots);
          diffuseColor.rgb = mix(diffuseColor.rgb,polka,weave);
        } else if (shirt.z < .36) {
          float hoop = abs(shirt.y - 1.134 + .17*abs(shirt.x));
          float edge = max(.002,thread.y*.6);
          float tape = 1.-smoothstep(.064-edge,.064+edge,hoop);
          vec3 ink = mix(vec3(.95,.94,.86),vec3(.013,.052,.17),1.-smoothstep(.034-edge,.034+edge,hoop));
          diffuseColor.rgb = mix(diffuseColor.rgb,ink,tape*weave);
        } else if (shirt.z < .57) {
          float d = abs(shirt.y - 1.108 + .64*shirt.x);
          float edge = max(.003,thread.y*.6);
          vec3 trim = mix(vec3(.055,.107,.232),vec3(.96,.91,.74),step(.022,d));
          diffuseColor.rgb = mix(diffuseColor.rgb,trim,weave*(1.-smoothstep(.045-edge,.045+edge,d)));
        }
        // Keep the crest and dye underneath the same folds. Derivatives
        // above the branch keep the filter stable at the edge of a shirt.
        vec2 fabricScale = vec2(.78125, 1.5625);
        bool zipped = shirt.w < -.02 && shirt.z >= .18 && shirt.z < .57;
        vec2 fabricUv = (shirt.xy - vec2(0., .83)) * fabricScale + vec2(zipped ? .75 : .25, 0.);
        float folds = textureGrad(shirtFolds, fabricUv, across * fabricScale, along * fabricScale).r;
        diffuseColor.rgb *= mix(1., folds * (255. / 180.), weave);
      }`,
      )
  }
  depth.onBeforeCompile = (sh) => animate(sh, false)
  paint.addEventListener('dispose', () => depth.dispose())
  return paint
}
