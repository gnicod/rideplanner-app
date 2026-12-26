import { makePigmentToon } from './pigment-shade'
import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { highRoads, type HighRoad } from '../shared/open-world/worlds/high-roads'
import type { CompiledWorld } from '../shared/open-world/world-map'
import type { LivingSite } from '../shared/open-world/living-worlds'
import { both, Stage, type Vec } from './living-stage'
import { withCloudShadow } from '@terrae/engine/scene-kit'

const lime = '#f3dfb2',
  iron = '#243643',
  oak = '#844f33',
  metal = '#c4d1cb'
type Ground = (x: number, z: number) => number

// Station and crossfall come from the same road the wheels follow. Keep
// the centres of railings well outside the widest asphalt edge.
function section(t: Track, s: number) {
  const p = trackAt(t, s)
  const [dx, dz] = tangentAt(t, s)
  return (v: number, h: number, u = 0): Vec => [p.x + dx * u - dz * v, p.y + h, p.z + dz * u + dx * v]
}

function face(g: Stage, a: Vec, b: Vec, c: Vec, d: Vec, colour: string) {
  g.tri(a, b, c, colour)
  g.tri(c, d, a, colour)
}

function footing(H: Ground, [x, y, z]: Vec): Vec {
  return [x, Math.min(y - 0.5, H(x, z) - 1.4), z]
}

function bridge(g: Stage, t: Track, spec: HighRoad, H: Ground) {
  const { span, halfSpan: L, ink, bridge: kind } = spec
  const bays = 36,
    pitch = (2 * L) / bays
  const timber = kind === 'trestle',
    stone = kind === 'masonry'
  const rail = timber ? oak : stone ? '#a8977b' : iron
  const row = (i: number) => section(t, span - L + pitch * i)
  for (let i = 0; i < bays; i++) {
    const a = row(i),
      b = row(i + 1)
    // Slab, coping stones and the two walkways. No replacement asphalt.
    face(g, a(-4.54, -1.13), a(4.54, -1.13), b(4.54, -1.13), b(-4.54, -1.13), iron)
    for (const side of both) {
      const v = side * 4.12
      face(
        g,
        a(side * 2.7, -0.37),
        b(side * 2.7, -0.37),
        b(side * 4.6, -0.19),
        a(side * 4.6, -0.19),
        stone ? '#b9a88d' : '#78818a',
      )
      face(g, a(side * 4.6, -0.2), b(side * 4.6, -0.2), b(side * 4.6, -1.13), a(side * 4.6, -1.13), rail)
      g.bar(a(v, 0.04), b(v, 0.04), 0.62, rail, 0.54)
      g.bar(a(v, 1.08), b(v, 1.08), 0.18, stone ? lime : timber ? '#c8935b' : ink, 0.16)
      if (stone) {
        // Stagger the joints, inset the mortar and cut a pale coping above.
        const courses = g.site.region === 'asturias' ? ['#b2a18c','#8c817b','#cec4ae'] : ['#a78567','#b79980','#cdaf96']
        face(g, a(v, .17), b(v, .17), b(v, 1.04), a(v, 1.04), '#584c4c')
        const inset = v - side*.094
        for (let layer=0; layer<2; layer++) {
          const y = .34 + layer*.33
          for (let block=0; block<4; block++) {
            const f = (block + (layer ? .5 : 0))/4
            if (f >= 1) continue
            const piece = (t: number, h: number): Vec => {
              const p=a(inset,h), q=b(inset,h)
              return [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]+(q[2]-p[2])*t]
            }
            const end=Math.min(.99,f+.24)
            face(g,piece(f,y),piece(end,y),piece(end,y+.305),piece(f,y+.305),courses[(i+block+layer)%3])
          }
        }
        if (i%3===0) {
          g.bar(a(v,.19),a(v,1.34),.6,rail)
          g.bar(a(v,1.32),a(v,1.48),.75,lime)
        }
      } else {
        const panel = timber ? '#c59154' : metal
        g.bar(a(v,.62),b(v,.62),timber ? .17 : .09,panel)
        if (timber) {
          g.bar(a(v,.27),b(v,1.05),.13,oak)
          g.bar(a(v,1.05),b(v,.27),.13,oak)
        } else {
          for (let j=1;j<=3;j++) {
            const p=section(t,span-L+pitch*(i+j/4))
            g.bar(p(v,.22),p(v,1.07),.063,rail)
          }
        }
        // Post shoes and the heads of the two rivets face the rider.
        g.bar(a(v,.24),a(v,.59),.31,timber ? iron : ink)
        for (const h of [.31,.51]) g.bar(a(v-side*.14,h),a(v-side*.196,h),.086,lime)
      }
      g.bar(a(v, -0.2), a(v, 1.18), 0.2, rail)
      if (i % 3 === 0) g.bar(a(v, 1.08), a(v, 1.22), 0.32, lime)
      if (i === 0 || i === bays - 1) {
        const bank = i === 0 ? a : b
        g.bar(footing(H, bank(v, 0)), bank(v, 0.13), 1.2, rail, 1.5)
      }
    }
  }

  if (kind === 'suspension') {
    const himalaya = g.site.region === 'nepal'
    const tower = himalaya ? 18 : 26
    for (const i of [6, 30]) {
      const a = row(i)
      for (const side of both) {
        const v = side * 5.25
        g.bar(footing(H, a(v, 0)), a(v, 1), 2.52, '#70797b')
        g.bar(a(v, 0), a(side * 4.43, tower + 1.25), 1.63, ink, 1.34)
        g.bar(a(side * 4.43, tower + 0.3), a(side * 4.43, tower + 1.36), 1.86, lime)
      }
      for (const h of [9.6, tower - 1]) g.bar(a(-4.6, h), a(4.6, h), 1.5, ink, 1.24)
      for (const side of both) g.bar(a(-4.45, side < 0 ? 10 : tower - 1), a(4.45, side < 0 ? tower - 1 : 10), 0.57, ink)
    }
    const cable = (i: number) => {
      const x = Math.abs(i - 18)
      return x < 12 ? 4.7 + (tower - 4.7) * (x / 12) ** 2 : tower - ((tower - 1.6) * (x - 12)) / 6
    }
    for (const side of both)
      for (let i = 0; i < bays; i++) {
        const a = row(i),
          b = row(i + 1)
        const v = side * 4.44
        g.bar(a(v, cable(i)), b(v, cable(i + 1)), 0.25, iron)
        g.bar(a(v, 0.71), a(v, cable(i)), 0.076, metal)
        const height = cable(i)
        g.bar(a(v,height-.23),a(v,height+.08),.39,ink)
        if (i%3===0) g.bar(a(v,.54),a(v,1.52),.19,himalaya ? '#f0a43b' : ink)
        if (himalaya) {
          const flags = ['#2974bb', '#f8f2d0', '#bb3d33', '#229459', '#f3b72a']
          const line = (u: number) => a(v, 2.14 + 0.27 * Math.cos(((i + u) * Math.PI) / 2), u * pitch)
          g.bar(line(0), b(v, 2.14 + 0.27 * Math.cos(((i + 1) * Math.PI) / 2)), 0.04, iron)
          for (let j = 0; j < 5; j++) {
            const left = line(j / 5),
              right = line((j + 0.84) / 5)
            const tail = ([x, y, z]: Vec): Vec => [x + 0.36, y - 0.58, z + 0.16]
            face(g, left, right, tail(right), tail(left), flags[(j + i) % 5])
          }
        }
      }
  } else if (kind === 'bow' || kind === 'truss') {
    const bow = kind === 'bow'
    for (const side of both) {
      const v = side * 4.7
      const top = (j: number) => (bow ? 1.1 + 22 * (1 - ((j - 18) / 18) ** 2) : 6.86)
      for (let j = 0; j < bays; j++) {
        const a = row(j),
          b = row(j + 1)
        g.bar(a(v, top(j)), b(v, top(j + 1)), bow ? 0.83 : 0.49, ink)
        g.bar(a(v, -0.8), a(v, top(j)), bow ? 0.14 : 0.24, bow ? metal : ink)
        if (j % 2 === 0) {
          const h = top(j)
          g.bar(a(v,h-.58),a(v,h+.09),bow ? 1.02 : .76,ink)
          g.bar(a(v,0),a(v,.62),.56,iron)
        }
        if (!bow) g.bar(a(v, j % 2 ? top(j) : 0.46), b(v, j % 2 ? 0.46 : top(j + 1)), 0.31, ink)
        if (j % 4 === 0 && side === 1 && top(j) > 6.4) g.bar(a(-v, top(j)), a(v, top(j)), 0.36, ink)
      }
    }
    for (const j of [1, 35]) {
      const a = row(j)
      for (const side of both) g.bar(footing(H, a(side * 3.86, -1)), a(side * 3.86, -0.77), 2.5, '#898583')
    }
  } else if (timber) {
    // Tall tapered bents. Each leg runs down to its own bank elevation.
    for (let i = 0; i <= bays; i += 3) {
      const a = row(i)
      for (const side of both) {
        const foot = footing(H, a(side * 7, -1))
        g.bar(foot, a(side * 3.65, -0.85), 1.13, oak)
        g.bar(foot, a(-side * 3.65, -0.85), 0.43, '#5d4031')
        if (i < bays) {
          const b = row(i + 3)
          g.bar(a(side * 3.85, -1), footing(H, b(side * 7, -1)), 0.59, oak)
          g.bar(a(side * 3.85, -3), b(side * 3.85, -3), 0.82, iron)
        }
      }
    }
  } else {
    // Five stone piers and four open arches beneath the road.
    for (let i = 0; i < bays; i += 9) {
      for (const side of both) {
        const v = side * 3.84
        const rise = (k: number) => -14.4 + 12.6 * Math.sqrt(Math.max(0, 1 - ((k - 4.5) / 4.5) ** 2))
        for (let j = 0; j < 9; j++) {
          const a = row(i + j),
            b = row(i + j + 1)
          face(g, a(v, -1), b(v, -1), b(v, rise(j + 1)), a(v, rise(j)), '#97816c')
          g.bar(a(v, rise(j)), b(v, rise(j + 1)), 1.02, j % 2 ? '#d8c29a' : '#bfa686')
          face(g, a(v, rise(j)), b(v, rise(j + 1)), b(0, rise(j + 1)), a(0, rise(j)), '#655446')
        }
        const a = row(i)
        g.bar(footing(H, a(v, -14)), a(v, -0.49), 3.7, '#867666', 3.3)
      }
    }
  }
}

function ledge(g: Stage, t: Track, spec: HighRoad) {
  const [s, side] = spec.ledge!
  const andes = g.site.region === 'peru'
  const slate = andes ? '#ad795f' : g.site.region === 'asturias' ? '#77756d' : '#687281'
  for (let j = -13; j < 13; j++) {
    const a = section(t, s + 6 * j),
      b = section(t, s + 6 * j + 6)
    const v = side * 5.42
    const cut = (i: number) => side * (6.62 + Math.sin(i * 1.72))
    const lip = (i: number) => side * (0.4 + 2.6 * Math.sin(i * 0.68))
    const height = (i: number) => 10.2 + 1.47 * Math.cos(i * 1.74)
    const roof = (i: number) => height(i) + 6.65 + 3.16 * Math.sin(i * 0.76)
    const rim = (i: number) => side * (17 + 2.2 * Math.sin(i))
    const base = andes ? '#805a4e' : '#565867'
    face(g, a(cut(j), -10), a(cut(j), 7), b(cut(j + 1), 7), b(cut(j + 1), -10), j % 3 ? slate : base)
    face(g, a(cut(j), 7), b(cut(j + 1), 7), b(lip(j + 1), height(j + 1)), a(lip(j), height(j)), base)
    face(
      g,
      a(lip(j), height(j)),
      b(lip(j + 1), height(j + 1)),
      b(v, roof(j + 1)),
      a(v, roof(j)),
      j % 3 ? slate : '#928679',
    )
    face(
      g,
      a(v, roof(j)),
      b(v, roof(j + 1)),
      b(rim(j + 1), roof(j + 1) + 3),
      a(rim(j), roof(j) + 3),
      andes ? '#a78844' : '#6d8458',
    )
    face(g, a(rim(j), roof(j) + 3), b(rim(j + 1), roof(j + 1) + 3), b(rim(j + 1), -9), a(rim(j), -9), slate)
    if (j === -13 || j === 12) {
      const q = j === -13 ? a : b,
        k = j === -13 ? j : j + 1
      face(g, q(cut(k), -9), q(cut(k), 7), q(rim(k), roof(k) + 3), q(rim(k), -9), slate)
      face(g, q(cut(k), 7), q(lip(k), height(k)), q(v, roof(k)), q(rim(k), roof(k) + 3), base)
    }
    if (!andes && j % 2 === 0) {
      g.bar(a(-v, -4), a(-v, 7.53), 0.88, '#9b9686')
      g.bar(a(-v, 7.12), a(v, 8.52), 0.81, '#938879')
    }
    if (!andes) {
      face(g, a(v, 8.34), b(v, 8.34), b(-v, 7.02), a(-v, 7.02), '#696566')
      g.bar(a(-v, 7.11), b(-v, 7.11), 0.85, '#9a9080', 1.22)
    } else {
      for (let k = 0; k < 4; k++)
        g.bar(a(v + k * side * 0.31, 0.53 + k), b(v + k * side * 0.31, 0.53 + k), 1.22, k % 2 ? slate : base, 0.97)
    }
    g.bar(a(-side * 4.08, 0.41), b(-side * 4.08, 0.41), 0.62, slate, 1.36)
    g.bar(a(-side * 4.08, 1.11), b(-side * 4.08, 1.11), 0.71, lime, 0.11)
  }
}

export function hairpins(t: Track) {
  const result: { s: number; angle: number; outside: number }[] = []
  for (let s = 110; s < t.total - 110; s += 8) {
    const [x, z] = tangentAt(t, s - 94),
      [u, v] = tangentAt(t, s + 94)
    const angle = Math.acos(Math.max(-1, Math.min(1, x * u + z * v)))
    if (angle < 1.95) continue
    const bend = { s, angle, outside: x * v - z * u > 0 ? -1 : 1 }
    const last = result.at(-1)
    if (!last || last.s < s - 208) result.push(bend)
    else if (angle > last.angle) result[result.length - 1] = bend
  }
  return result
}

function bend(g: Stage, t: Track, s: number, side: number, spec: HighRoad, H: Ground) {
  const stone = spec.bridge === 'masonry' || spec.bridge === 'truss'
  const edge = side * 4.19
  for (let i = -13; i < 13; i++) {
    const a = section(t, s + 6 * i),
      b = section(t, s + 6 * i + 6)
    const toe = (p: Vec): Vec => [p[0], Math.min(p[1] - 1, H(p[0], p[2]) - 1), p[2]]
    const ink = stone ? '#938678' : iron
    g.bar(a(edge, 0.79), b(edge, 0.79), stone ? 0.68 : 0.22, stone ? '#d1b996' : metal, stone ? 0.22 : 0.34)
    if (stone) {
      face(g, toe(a(edge, 0)), toe(b(edge, 0)), b(edge, 0.78), a(edge, 0.78), ink)
    } else {
      g.bar(a(edge, -1), a(edge, 0.98), 0.22, ink)
      g.bar(a(edge, 0.23), b(edge, 0.23), 0.16, ink)
    }
    if (i % 4 === 0) g.bar(a(edge, 0.95), a(edge, 1.19), 0.29, i % 8 ? lime : spec.ink)
    if (i % 3 === 0 && Math.abs(i) <= 9) {
      // Pairs of outward-facing chevrons read from either direction.
      const u = edge + side * 0.44
      g.bar(a(u, -1.5), a(u, 2.3), 0.12, metal)
      for (const dir of both) {
        const panel = (x: number, y: number, d = 0) => a(u + dir * x * side * 0.73, 2.13 + y, x * 0.64 + dir * d)
        face(g, panel(-0.65, -0.65), panel(0.65, -0.65), panel(0.65, 0.65), panel(-0.65, 0.65), lime)
        for (const y of both)
          face(
            g,
            panel(-0.39, 0.51 * y, 0.04),
            panel(0.03, 0.51 * y, 0.04),
            panel(0.45, 0, 0.04),
            panel(0.03, 0, 0.04),
            spec.ink,
          )
      }
    }
  }
}

// A fixed structure must stay visible on the next arm of a hairpin, even
// when the four animated roadside slots have moved on. All parts share a
// single material. Retire the geometry with its parent landscape.
export function highRoadScene(root: THREE.Group, w: CompiledWorld, H: Ground, plan: LivingSite[]) {
  const t = w.roads.get('highroad')?.track,
    spec = highRoads[w.def.id]
  const anchor = plan.find((p) => p.road === 'highroad')
  if (!t || !spec || !anchor) return
  const material = withCloudShadow(makePigmentToon()({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }))
  const parts: { mesh: THREE.Mesh; x: number; z: number; range: number; reserve: number }[] = []
  function part(s: number, range: number, reserve: number, name: string, build: (g: Stage) => void) {
    const g = new Stage(anchor!, w, H)
    build(g)
    const geo = g.finish()
    for (const attr of ['action', 'excursion', 'cue']) geo.deleteAttribute(attr)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = 'highroad-' + name
    const { x, z } = trackAt(t!, s)
    parts.push({ mesh, x, z, range, reserve })
    root.add(mesh)
  }
  part(spec.span, 2400, spec.halfSpan + 18, spec.bridge, (g) => bridge(g, t, spec, H))
  if (spec.ledge) part(spec.ledge[0], 1350, 94, 'ledge', (g) => ledge(g, t, spec))
  for (const p of hairpins(t)) {
    if (Math.abs(p.s - spec.span) < spec.halfSpan + 82 || (spec.ledge && Math.abs(p.s - spec.ledge[0]) < 164)) continue
    part(p.s, 520, 0, 'bend', (g) => bend(g, t, p.s, p.outside, spec, H))
  }
  return {
    reserved(x: number, z: number) {
      for (const p of parts) {
        if (!p.reserve || Math.abs(x - p.x) > p.reserve || Math.abs(z - p.z) > p.reserve) continue
        if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.reserve ** 2 && w.roadNear(x, z).d < 20) return true
      }
      return false
    },
    update(x: number, z: number) {
      for (const p of parts) p.mesh.visible = (p.x - x) ** 2 + (p.z - z) ** 2 < p.range ** 2
    },
    dispose() {
      material.dispose()
    },
  }
}
