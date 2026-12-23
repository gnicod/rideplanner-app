import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { model, type Point } from './frontier-models'
import { alpineFan, crowdProximity } from './alpine-fans'

// A coopered oak cask with iron hoops, drawn in the same batch as the other casks.
function oakCask() {
  const { tri, shell, finish } = model()
  const ring = (h: number, radius: number): Point[] => Array.from({ length: 14 }, (_, i) =>
    [radius * Math.cos(i * Math.PI / 7), h, radius * Math.sin(i * Math.PI / 7)])
  let last = ring(-.04, .31)
  for (const [h, r, iron] of [[.08, .33, 0], [.13, .34, 1], [.38, .376, 0], [.43, .38, 1],
    [.74, .35, 0], [.8, .34, 1], [.88, .32, 0]]) {
    const next = ring(h, r)
    shell(last, next, iron ? '#3d4445' : '#ac6431')
    last = next
  }
  for (let i = 0; i < last.length; i++) tri([0, .88, 0], last[(i + 1) % last.length], last[i], '#d29755')
  return finish()
}

// Metres along the regional road. Project each stop onto the current ride
// so a reversed route still approaches its supporters from the correct side.
type Stop = readonly [station: number, side: number, index: number, line: readonly number[]]
type Clear = (x: number, z: number, y: number) => boolean

// Probe both verges on the actual route, including district and high-road rides.
// The route is local to the start, whereas the terrain is in map coordinates.
export function routeStops(ride: Track, origin: { x: number; z: number }, clear: Clear) {
  const stops: Stop[] = []
  const lineups = [[1, 0, 2], [2, 1], [2, 0, 1, 2], [1, 2, 1], [0, 1, 2, 1, 2]]
  const spacing = Math.max(1280, ride.total / 24)
  for (let i = 0, start = 184; start < ride.total - 25; i++, start += spacing) {
    const line = lineups[i % lineups.length]
    for (let attempt = 0; attempt < 12; attempt++) {
      const station = start + Math.floor(attempt / 2) * 17
      if (station > ride.total - 12) break
      const side = (i + attempt) % 2 ? 1 : -1
      if (!line.every((_, j) => {
        const m = station + (j - 1) * 1.52
        const a = trackAt(ride, m)
        const [tx, tz] = tangentAt(ride, m)
        const d = side * (4.38 + .29 * (j % 2))
        return clear(a.x + origin.x - tz * d, a.z + origin.z + tx * d, a.y + ride.baseAlt)
      })) continue
      stops.push([station, side, i + 1, line])
      break
    }
  }
  return stops
}

export function roadsideFans(root: THREE.Group, road: Track, ride: Track,
  origin: { x: number; z: number }, height: (x: number, z: number) => number, material: THREE.Material, region: string, generated?: Stop[]) {
  const fjord = region === 'norway'
  const flag = region === 'norway' || region === 'japan' ? region
    : ['dolomites', 'tuscany'].includes(region) ? 'italy'
    : region === 'catalunya' ? 'catalonia'
    : ['france', 'alps', 'provence', 'jura', 'pyrenees', 'atlantic'].includes(region) ? 'france' : null
  const people = [alpineFan('wave'), alpineFan('clap')]
  if (flag) people.unshift(alpineFan('flag', flag))
  const ink = ['#e34c38', '#2253bf', '#ffd132', '#fff4db', '#30876c']
  const obj = new THREE.Object3D()
  const colour = new THREE.Color()
  type Call = { index: number; s: number; x: number; y: number; z: number }
  const cask = !generated && region === 'jura' ? oakCask() : null
  const groups: { group: THREE.Group; s: number; caller?: Call }[] = []
  const stops: readonly Stop[] = generated ?? (region === 'japan' ? [
    [2652, -1, 4, [2, 0, 1, 2]], [2768, 1, 5, [1, 2, 0]],
    [2884, -1, 8, [1, 0, 2, 1]], [3680, 1, 6, [2, 1, 0]], [4740, -1, 7, [1, 0, 2]],
  ] as const : fjord ? [
    [2250, -1, 1, [1, 0, 2]], [2476, 1, 4, [2, 0, 1, 2]],
    [4376, -1, 4, [2, 0, 1, 2]], [4496, 1, 5, [1, 0, 2, 1]],
    [4632, -1, 7, [1, 2, 0]], [6880, -1, 8, [2, 0, 1]],
  ] as const : [
    [1554, 1, 4, [1, 0, 2, 1]], [1686, -1, 6, [2, 1, 2]],
    [1912, 1, 7, [0, 1, 2, 1, 2]], [2820, 1, 9, [1, 2, 0]],
  ] as const)
  const ox = generated ? origin.x : 0, oz = generated ? origin.z : 0
  for (const [station, side, index, line] of stops) {
    const centre = trackAt(road, station)
    let nearest = 6, s = generated ? station : -1
    for (let i = 0; !generated && i < ride.n; i++) {
      const gap = Math.hypot(ride.x[i] + origin.x - centre.x, ride.z[i] + origin.z - centre.z)
      if (gap < nearest) { nearest = gap; s = ride.s[i] }
    }
    if (s < 0) continue
    const group = new THREE.Group()
    const meshes = people.map(({geometry}) => {
      const mesh = new THREE.InstancedMesh(geometry, material, line.length)
      mesh.count = 0
      mesh.userData.caster = true
      group.add(mesh)
      return mesh
    })
    let caller: Call | undefined
    for (const [i, pose] of line.entries()) {
      const m = station + (i - 1) * 1.52
      const a = trackAt(road, m)
      const [tx, tz] = tangentAt(road, m)
      const d = side * (4.38 + .29 * (i % 2))
      const x = ox + a.x - tz * d, z = oz + a.z + tx * d, y = height(x, z)
      const scale = .87 + ((i + index) % 4) * .068
      obj.position.set(x, y, z)
      obj.rotation.set(0, (side > 0 ? .54 : Math.PI - .54) - Math.atan2(tz, tx), 0)
      obj.scale.setScalar(scale)
      obj.updateMatrix()
      const mesh = meshes[flag ? pose : Math.max(0, pose - 1)]
      mesh.setMatrixAt(mesh.count, obj.matrix)
      mesh.setColorAt(mesh.count++, colour.set(ink[(i + index) % ink.length]))
      if (i === 1) caller = { index, s, x: x - origin.x, y: y + 1.58 * scale - ride.baseAlt, z: z - origin.z }
    }
    if (cask) {
      const barrels = new THREE.InstancedMesh(cask, material, 3)
      barrels.userData.caster = true
      for (let i = 0; i < 3; i++) {
        const along = station - 6 - i * .89
        const a = trackAt(road, along)
        const [tx, tz] = tangentAt(road, along)
        const d = side * (4.8 + (i % 2) * .32)
        const x = a.x - tz * d, z = a.z + tx * d
        obj.position.set(x, height(x, z), z)
        obj.scale.setScalar(i === 1 ? .81 : 1)
        obj.rotation.set(0, i, 0)
        obj.updateMatrix()
        barrels.setMatrixAt(i, obj.matrix)
      }
      group.add(barrels)
    }
    for (const mesh of meshes) if (!mesh.count) { group.remove(mesh); mesh.dispose() }
    root.add(group)
    groups.push({ group, s, caller })
  }
  const centres = groups.map(g => g.s)
  let time = 0
  return {
    count: groups.length,
    callerAt: (s: number) => groups.find(g => Math.abs(g.s - s) < 38)?.caller,
    roadsideCrowd: (s: number) => crowdProximity(s, centres),
    update(s: number, dt: number) {
      time += dt
      let visible = false
      for (const g of groups) {
        g.group.visible = Math.abs(g.s - s) < 210
        visible ||= g.group.visible
      }
      if (visible && dt) for (const fan of people) fan.update(time)
    },
    dispose() {
      cask?.dispose()
      for (const fan of people) fan.geometry.dispose()
      for (const { group } of groups) {
        for (const mesh of group.children) if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
        group.removeFromParent()
      }
    },
  }
}
