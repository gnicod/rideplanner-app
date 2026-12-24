import * as THREE from 'three'
import { clipBands } from './grid-visibility'
import { TORRENT_M } from './alpine-stream'
import { BRIDGE_M } from './yorkshire-beck'
import { livingPlan, type LivingSite } from '../shared/open-world/living-worlds'
import { WorldGraph } from '../shared/open-world/world-graph'
import { districtStation } from '../shared/open-world/worlds/districts'
import type { CompiledWorld } from '../shared/open-world/world-map'
import { CENTRE_YELLOW } from '@terrae/engine/simulation'
import { countrySection } from '@terrae/engine/simulation'
import { reviewSurface } from '@terrae/engine/simulation'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { addRoadStrips, FILL_DROP, FILL_WIDTH, type StripBuf } from '@terrae/engine/scene-kit'

// The tyre sampler still uses the complete geometry. Batch the visible
// triangles by location, keeping the original vertex buffers and normals.
// Each triangle belongs to exactly one section, including at the borders.
export function roadSections(mesh: THREE.Mesh, size = 1600) {
  const source = mesh.geometry
  const indices = source.index!
  const position = source.getAttribute('position')
  // Road triangles arrive in route order. Trim invisible runs in the
  // same draw call, without splitting the road geometry used by physics.
  const stride = 256 * 3
  const sections = new Map<number, { bands: THREE.Box3[]; count: number; index: THREE.BufferAttribute }>()
  const point = new THREE.Vector3()
  const key = (vertex: number) => Math.floor(position.getX(vertex) / size) * 65536 + Math.floor(position.getZ(vertex) / size)
  // Count first, avoiding growable JS arrays for millions of indices.
  for (let i = 0; i < indices.count; i += 3) {
    const cell = key(indices.getX(i))
    const part = sections.get(cell)
    if (part) part.count += 3
    else sections.set(cell, { bands: [], count: 3, index: indices })
  }
  for (const part of sections.values()) {
    part.index = new THREE.BufferAttribute(new Uint32Array(part.count), 1)
    part.count = 0
  }
  for (let i = 0; i < indices.count; i += 3) {
    const part = sections.get(key(indices.getX(i)))!
    if (part.count % stride === 0) part.bands.push(new THREE.Box3())
    for (let j = 0; j < 3; j++) {
      const k = indices.getX(i + j)
      part.index.setX(part.count++, k)
      part.bands[part.bands.length - 1].expandByPoint(point.set(position.getX(k), position.getY(k), position.getZ(k)))
    }
  }
  return Array.from(sections.values(), ({ bands, index }) => {
    const bounds = new THREE.Box3()
    for (const box of bands) bounds.union(box)
    const geometry = new THREE.BufferGeometry()
    for (const [name, attr] of Object.entries(source.attributes)) geometry.setAttribute(name, attr)
    geometry.setIndex(index)
    geometry.boundingBox = bounds
    geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere())
    const part = new THREE.Mesh(geometry, mesh.material)
    clipBands(part, bands, stride)
    part.userData.roadOk = true
    return part
  })
}

// The same immutable road stations drive the bridge openings, the deck
// skirts and the structural scenery. No changes to the exercise profile.
const pools = new WeakMap<CompiledWorld,LivingSite[]>()
function channels(w:CompiledWorld) {
  let sites=pools.get(w)
  if(!sites) {
    sites=['norway','lapland','china','mexico'].includes(w.def.id)
      ? livingPlan(w,0).filter(p=>p.monument && ['wall','ferry','lake','cenote'].includes(p.monument)) : []
    pools.set(w,sites)
  }
  return sites
}

const passages = new WeakMap<CompiledWorld,LivingSite[]>()
function crossings(w:CompiledWorld) {
  let sites=passages.get(w)
  if(!sites) {
    sites=['nepal','alps','peru','patagonia','lapland','sweden'].includes(w.def.id)
      ? livingPlan(w,0).filter(p=>p.passage) : []
    passages.set(w,sites)
  }
  return sites
}

// European village cores use the existing setts shader. The negative
// override is decoded in the material to avoid blending in other surface IDs.
const pavedCentres = new Set(['dales','scotland','catalunya','greece','provence','tuscany','pyrenees','jura','dolomites','asturias','atlantic','alps'])

// End every arm at a full transverse row. One shared apron fills the space
// between those rows. This keeps painted lines and skirts out of the junction.
export function networkRoads(w: CompiledWorld, base: StripBuf, paint: StripBuf, asphalt: THREE.Color) {
  const graph = new WorldGraph(w)
  // Station values restart on each road. Keep strip offsets separate so
  // lighting a passage cannot spill onto another arm or a stacked road.
  const ranges = new Map<string, { first: number; end: number; paintFirst: number; paintEnd: number }>()
  const trim = 12
  const region = w.def.id
  const centres = !reviewSurface() && pavedCentres.has(region) ? w.def.stops.filter(stop=>!stop.viewpoint) : []
  const shoulder = asphalt.clone().lerp(new THREE.Color(region === 'lapland' ? '#b1c7e9' : region === 'iceland' ? '#534c54' : '#c79f7b'), region === 'lapland' ? .55 : .26)
  const edges = !['rio', 'greece', 'cape', 'vietnam', 'jordan', 'egypt', 'asturias', 'sweden', 'scotland', 'lapland', 'mexico'].includes(region)
  const dash = ['rockies', 'utah', 'mexico'].includes(w.def.id) ? new THREE.Color(CENTRE_YELLOW) : undefined
  const fill = new THREE.Color(w.def.id === 'tuscany' ? '#b49a63' : w.def.palette[1]).lerp(new THREE.Color('#a58360'), 0.32)
  type RimPoint = { x: number; y: number; z: number; arm: number; nx: number; nz: number }
  const rims = graph.junctions.map(() => [] as RimPoint[])
  for (const [id, road] of w.roads) {
    const t = road.track
    const first = base.r.length / 3
    const paintFirst = paint.r.length / 3
    // A row is used by the crown, shoulders and paint. Classify it once.
    const cobbles = reviewSurface() ? undefined : road.def.cobblesFromM
    const paved = new Map<number,number>()
    function villageSurface(s:number) {
      const known=paved.get(s)
      if(known!==undefined)return known
      const p=trackAt(t,s)
      const id=centres.some(stop=>(p.x-stop.x)**2+(p.z-stop.z)**2<72*72) ? -3 : 0
      paved.set(s,id)
      return id
    }
    const bridge = w.def.id === 'dales' ? BRIDGE_M : w.def.id === 'alps' ? TORRENT_M : undefined
    const openings = crossings(w).filter(p=>p.road===id)
    const cuts=channels(w).filter(p=>p.road===id)
    const span = w.def.id === 'norway' && id === 'balcony' ? districtStation(road) : undefined
    const half = road.def.half ?? 3.2
    const narrow = id === 'pass' || id === 'link' || id === 'ridge' || id === 'hidden' || id === 'balcony'
    const arm = (s: number, junction: number) => {
      const p = trackAt(t, s)
      const [tx, tz] = tangentAt(t, s)
      const arm = rims[junction].length
      for (const offset of [-half - 0.9, -half, 0, half, half + 0.9]) {
        const lift = offset === 0 ? 0.07 : Math.abs(offset) > half ? -0.02 : 0.05
        rims[junction].push({
          arm, x: p.x - tz * offset, y: p.y + lift, z: p.z + tx * offset,
          nx: -tz * Math.sign(offset), nz: tx * Math.sign(offset),
        })
      }
    }
    const segment = (a: number, b: number) => {
      if (b <= a) return
      const rows = [a]
      for (const s of t.s) if (s > a + 0.05 && s < b - 0.05) rows.push(s)
      rows.push(b)
      addRoadStrips(base, paint, t, rows, {
        surface: cobbles !== undefined ? s => s >= cobbles ? -3 : 0 : centres.length ? villageSurface : undefined,
        noSkirt: s => (!!road.def.bridge && Math.abs(s-road.def.bridge.span)<road.def.bridge.halfSpan)
          || (span !== undefined && Math.abs(s - span)<98)
          || (bridge !== undefined && id === 'valley' && Math.abs(s-bridge)<16)
          || openings.some(p=>Math.abs(p.s-s)<56)
          || cuts.some(p=>Math.abs(p.s-s)<(p.monument==='cenote'?77:107)),
        drainage(s) {
          const p = trackAt(t, s)
          return !road.def.unmarked && s > a + 3 && s < b - 3 &&
            w.def.stops.some(stop => !stop.viewpoint && Math.hypot(p.x - stop.x, p.z - stop.z) < 100)
        },
        section(s) {
          const p = trackAt(t, s)
          let village = Infinity
          for (const stop of w.def.stops) if (!stop.viewpoint) village = Math.min(village, Math.hypot(p.x - stop.x, p.z - stop.z))
          return countrySection(t, s, half, Math.min(s - a, b - s), village, narrow)
        },
        half, asphalt, shoulder, dash, embankment: fill,
        edgeLines: edges && !road.def.unmarked,
        dashes: !road.def.unmarked && ['rockies', 'utah', 'catalunya', 'outback', 'canaries', 'japan', 'pyrenees', 'atlantic'].includes(region),
        solidCentre: region === 'mexico' && !road.def.unmarked,
        dashFreeStart: a + 1, dashFreeEnd: t.total - b + 1,
      })
    }
    let from = 0
    for (const { s, j } of graph.marks.get(id) ?? []) {
      if (s > trim) {
        segment(from, s - trim)
        arm(s - trim, j)
      }
      from = s + trim
      if (from < t.total) arm(from, j)
    }
    segment(from, t.total)
    ranges.set(id, { first, end: base.r.length / 3, paintFirst, paintEnd: paint.r.length / 3 })
  }

  for (const j of graph.junctions) {
    const mouths = rims[j.id]
    const port = j.ports[0]
    const y = trackAt(w.roads.get(port.road)!.track, port.s).y + 0.07
    const angle = (p: { x: number; z: number }) => Math.atan2(p.z - j.z, p.x - j.x)
    mouths.sort((a, b) => angle(a) - angle(b))
    const rim: typeof mouths = []
    // A chord between the outside edges of a tight two-arm bend can run
    // through the centre of the junction. Round that side around the hub
    // and ease the inside corners back toward their adjacent shoulders.
    for (let i = 0; i < mouths.length; i++) {
      const a = mouths[i]
      const b = mouths[(i + 1) % mouths.length]
      rim.push(a)
      const gap = (angle(b) - angle(a) + 2 * Math.PI) % (2 * Math.PI)
      if (a.arm === b.arm) continue
      const count = Math.ceil(gap / 0.11)
      const r0 = Math.hypot(a.x - j.x, a.z - j.z)
      const r1 = Math.hypot(b.x - j.x, b.z - j.z)
      // Each mouth has its own road width. Follow its tangent into the
      // corner, including where a narrow lane joins a full-width road.
      const widthA = Math.abs((a.x - j.x) * a.nx + (a.z - j.z) * a.nz)
      const widthB = Math.abs((b.x - j.x) * b.nx + (b.z - j.z) * b.nz)
      for (let k = 1; k < count; k++) {
        const f = k / count
        const turn = angle(a) + gap * f
        const chord = (r0 + (r1 - r0) * f) * Math.max(0, Math.cos(gap / 2)) / Math.max(0.01, Math.cos(gap * (0.5 - f)))
        const approach = (width: number, r: number, angle: number) =>
          width / Math.sin(Math.min(Math.PI / 2, angle + Math.asin(Math.min(1, width / r))))
        const u = approach(widthA, r0, gap * f)
        const v = approach(widthB, r1, gap * (1 - f))
        // Smooth maximum rounds the return where the two tangents meet.
        const fillet = Math.max(0, 1 - Math.abs(u - v) / 3)
        const radius = Math.max(3.35, Math.min(chord || Infinity, Math.max(u, v) + 0.75 * fillet * fillet))
        const h = a.y + (b.y - a.y) * f
        rim.push({ arm: -1, nx: 0, nz: 0, x: j.x + Math.cos(turn) * radius, z: j.z + Math.sin(turn) * radius, y: y - 0.09 + (h - y + 0.09) * radius / trim })
      }
    }
    // Continue the sloping bank across the outside of each corner. The
    // mouth normals already match the road's last transverse row exactly.
    for (let i = 0; i < rim.length; i++) {
      const p = rim[i]
      if (p.arm !== -1) continue
      const a = rim[(i + rim.length - 1) % rim.length]
      const b = rim[(i + 1) % rim.length]
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
      p.nx = (b.z - a.z) / len
      p.nz = (a.x - b.x) / len
    }
    const start = base.p.length / 3
    for (const p of [{ x: j.x, y, z: j.z }, ...rim]) {
      base.p.push(p.x, p.y, p.z)
      base.c.push(asphalt.r, asphalt.g, asphalt.b)
      base.r.push(0, 0, 3.2)
      base.sf.push(0)
    }
    for (let i = 0; i < rim.length; i++) {
      const next = (i + 1) % rim.length
      base.i.push(start, start + 1 + next, start + 1 + i)
      const a = rim[i]
      const b = rim[next]
      if (a.arm >= 0 && a.arm === b.arm) continue
      // Only the open outside corners need a skirt. Across an arm this
      // would create a transverse wall in the carriageway.
      // Share positions at the lip, not normals or asphalt colours. The
      // bank continues the tone and slope of the strip beyond the join.
      const k = base.p.length / 3
      for (const p of [a, b]) {
        base.p.push(p.x, p.y, p.z, p.x + p.nx * FILL_WIDTH, p.y - FILL_DROP, p.z + p.nz * FILL_WIDTH)
        base.c.push(fill.r, fill.g, fill.b, fill.r, fill.g, fill.b)
        base.r.push(0, 0, -1, 0, 0, -1)
        base.sf.push(0, 0)
      }
      base.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
    }
  }
  return ranges
}

/** A grid vertex can be well outside the road while its triangle crosses
 * the asphalt. Bound all vertices within a cell diagonal by the local
 * road plane. Taking the lowest bound also clears overlapping approaches. */
export function roadClearance(w: CompiledWorld, step: number) {
  const limits = new Map<number, number>()
  const key = (i: number, j: number) => i * 65536 + j
  for (const { track: t, def } of w.roads.values()) {
    const radius = Math.hypot(step, step) + (def.half ?? 3.2) + 1.5
    for (let k = 0; k < t.n; k++) {
      const a = Math.max(0, k - 1)
      const b = Math.min(t.n - 1, k + 1)
      const dx = t.x[b] - t.x[a]
      const dz = t.z[b] - t.z[a]
      const slope = (t.y[b] - t.y[a]) / Math.max(1, dx * dx + dz * dz)
      for (let i = Math.ceil((t.x[k] - radius) / step); i * step <= t.x[k] + radius; i++) {
        for (let j = Math.ceil((t.z[k] - radius) / step); j * step <= t.z[k] + radius; j++) {
          const u = i * step - t.x[k]
          const v = j * step - t.z[k]
          if (u * u + v * v > radius * radius) continue
          const ceiling = t.y[k] - 0.22 + slope * (dx * u + dz * v)
          const id = key(i, j)
          if (ceiling < (limits.get(id) ?? Infinity)) limits.set(id, ceiling)
        }
      }
    }
  }
  const cuts = channels(w)
  const ground = (x: number, z: number) => {
    const h = Math.min(w.heightAt(x, z), limits.get(key(Math.round(x / step), Math.round(z / step))) ?? Infinity)
    for (const p of cuts) {
      const dx = x - p.x,
        dz = z - p.z
      if (Math.abs(dx) > 180 || Math.abs(dz) > 180) continue
      const cave = p.monument === 'cenote',
        wall = p.monument === 'wall'
      const along = dx * p.dx + dz * p.dz,
        across = dz * p.dx - dx * p.dz
      const depth = 1 - (along / (cave ? 103 : 137)) ** 2 - (across / (wall ? 44 : cave ? 42 : 112)) ** 2
      if (depth <= 0) continue
      const near = w.roadNear(x, z)
      if (near.id !== p.road && near.d < 18) continue
      return h - Math.min(1, depth * 2.7) * (wall ? 18 : cave ? 13 : Math.max(7, h - p.y + 9))
    }
    return h
  }
  const crossing = w.def.id === 'norway' && w.roads.get('balcony')
  const openings = crossings(w)
  if(openings.length) {
    const ice = w.def.id==='lapland'||w.def.id==='sweden'
    return (x:number,z:number)=>{
      let y=ground(x,z)
      for(const p of openings) {
        const ax=x-p.x, az=z-p.z
        if(Math.abs(ax)>130||Math.abs(az)>130)continue
        const v=az*p.dx-ax*p.dz, u=ax*p.dx+az*p.dz
        const k=1-(u/(ice?47:54))**2-(v/(ice?49:116))**2
        if(k<=0)continue
        const road=w.roadNear(x,z)
        if(road.d<18 && road.id!==p.road)continue
        y-= (ice ? 3.5:48)*k*k
      }
      return y
    }
  }
  if (!crossing) return ground
  // Cut the ravine after the road bed so the terrain never grows back
  // through the deck. Both towers stand on the rocky lips of the cut.
  const s = districtStation(crossing)
  const p = trackAt(crossing.track, s)
  const [dx, dz] = tangentAt(crossing.track, s)
  return (x: number, z: number) => {
    const h = ground(x, z)
    const along = (x - p.x) * dx + (z - p.z) * dz
    const across = (x - p.x) * dz - (z - p.z) * dx
    const depth = 1 - (along / 79) ** 2 - (across / 264) ** 2
    if (depth <= 0) return h
    return h - 58 * depth ** 2
  }
}

export function networkGround(w: CompiledWorld, step: number) {
  const bed = roadClearance(w, step)
  // Place feet and wheels on the same triangles that are rendered, including
  // road cuts and tile boundaries. The cache is shared by adjacent tiles.
  const grid = new Map<number, number>()
  function vertex(i: number, j: number) {
    const key = i * 65536 + j
    let y = grid.get(key)
    if (y === undefined) {
      y = bed(i * step, j * step)
      grid.set(key, y)
    }
    return y
  }
  function coarseHeight(x: number, z: number) {
    const i = Math.floor(x / step)
    const j = Math.floor(z / step)
    const u = x / step - i
    const v = z / step - j
    return (u + v <= 1
      ? (1 - u - v) * vertex(i, j) + u * vertex(i + 1, j) + v * vertex(i, j + 1)
      : (u + v - 1) * vertex(i + 1, j + 1) + (1 - v) * vertex(i + 1, j) + (1 - u) * vertex(i, j + 1))
  }
  return { grid, vertex, coarseHeight }
}
