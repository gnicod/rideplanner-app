import { printSupporters } from './spectator'
import { handhelds } from './tour-handhelds'
import { stageAudience } from './stage-audience'
import * as THREE from 'three'
import { seeded } from '@terrae/engine/scene-kit'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { banks, crowdBanks, type Stage } from './tour-banks'
import { camper } from './tour-camper'
import { fanArt, silk } from './tour-paint'
import { runners } from './tour-runners'
import { tourSites } from './tour-sites'
import type { Place } from './tour-roadside'

interface Point {
  x: number
  y: number
  z: number
}
interface Roadside {
  key: Stage
  root: THREE.Group
  track: Track
  start: number
  finish: number
  floor: (x: number, z: number, y: number) => number | undefined
  surface: (s: number, d: number) => Point
  open: (s: number, d: number) => boolean
  turnout: (s: number, d: number, p: Point) => boolean
  place: Place
  lit: THREE.MeshLambertMaterial
  painted: THREE.Material
  fan: THREE.BufferGeometry
  shirts: THREE.Material
}
type Instance = { matrix: THREE.Matrix4; colour: string }
const sides = [-1, 1]
const clamp = THREE.MathUtils.clamp
export function tourClimbs(road: Roadside) {
  const { key, root, track, start, finish, surface, open, place } = road
  const total = finish - start
  const [, colour, type] = banks[key]
  const pass = type === 'pass'
  const hill = type === 'hill'
  const pink = colour === 'pink'
  const props = handhelds(key, road.lit, road.shirts)
  const audience = stageAudience(total, { pass, giro: pink })
  const running = pass || hill
  const regional = tourSites[key].flags
  const accent = silk[colour]
  const palette = [
    accent,
    accent,
    '#fff6dd',
    '#ee372b',
    '#2d63c5',
    '#ffc525',
    '#f8792c',
    '#f6ece5',
    '#214061',
    ...regional,
  ]
  const basque = key === 'gt-laruns' || key === 'gt-portet' || key === 'gt-pau'
  const savoy = key === 'gt-saisies' || key === 'gt-sallanches' || key === 'gt-colombier'
  const flags = [0, 5, 1, 5, 0, 1, pink ? 6 : 4, basque ? 2 : savoy ? 3 : 6, basque ? 2 : pink ? 0 : 7]
  const vans = pass ? camper() : undefined
  const art = fanArt(key, track, road.floor)
  const { map, home, visitors } = art.fabric
  printSupporters(road.shirts, map, home, basque ? 2 : savoy ? 3 : visitors)
  const chase = running ? runners(root, track, road.lit) : undefined
  const batches: { mid: number; mesh: THREE.InstancedMesh }[] = []
  const matrix = new THREE.Object3D()
  const tint = new THREE.Color()
  const rand = seeded(Math.round(total) + key.charCodeAt(4) * 977)
  function pick<T>(set: readonly T[]) {
    return set[Math.floor(rand() * set.length)]
  }
  const gatherings = crowdBanks(key, total)
  function at(s: number, d: number) {
    const [tx, tz] = tangentAt(track, s)
    return { ...surface(s, d), yaw: -Math.atan2(tz, tx) }
  }
  function model(p: Point, yaw: number, colour: string, size = 1, lean = 0) {
    matrix.position.set(p.x, p.y, p.z)
    matrix.rotation.set(0, yaw, lean)
    matrix.scale.setScalar(size)
    matrix.updateMatrix()
    return { matrix: matrix.matrix.clone(), colour }
  }
  function batch(parent: THREE.Group, name: string, g: THREE.BufferGeometry, m: THREE.Material, items: Instance[]) {
    const mesh = new THREE.InstancedMesh(g, m, items.length)
    mesh.name = name
    mesh.userData.caster = true
    items.forEach((v, i) => {
      mesh.setMatrixAt(i, v.matrix)
      mesh.setColorAt(i, tint.set(v.colour))
    })
    parent.add(mesh)
    return mesh
  }
  function post(s: number, dir: number, dist: number, height: number, size: number, panel: number) {
    const p = at(s, dir * dist)
    place('box', p.x, p.y + height * 0.5, p.z, 0.056, height, 0.056, '#494457', p.yaw)
    art.flag(s, p.x, p.y + height, p.z, -dir, size, panel)
  }
  // Reserve the pitch before the generic scatter, including the awning.
  const pitches: { s: number; side: number; p: ReturnType<typeof at>; grade: number }[] = []
  if (vans)
    for (const { from, centre, to } of gatherings) {
      for (let i = -3; i <= 3; i++) {
        const s = start + centre + 52 * i + 25
        if (s < start + from + 6 || s > start + to - 6) continue
        const first = rand() < 0.83 ? 1 : -1
        for (const dir of [first, -first]) {
          const d = dir * 7.42,
            p = at(s, d)
          if (!open(s, d) || !road.turnout(s, d, p)) continue
          const rise = surface(s + 3, d).y - surface(s - 3, d).y
          const roll = surface(s, d + 1.25).y - surface(s, d - 1.25).y
          if (Math.abs(rise) > 0.97 || Math.abs(roll) > 0.94 || Math.abs(p.y - trackAt(track, s).y) > 1.3) continue
          if (pitches.some((q) => Math.abs(q.s - s) < 12)) continue
          pitches.push({ s, side: dir, p, grade: Math.atan2(rise, 6) })
          break
        }
      }
    }
  function reserved(x: number, z: number) {
    return pitches.some(({ p }) => Math.abs(p.x - x) < 5.2 && Math.abs(p.z - z) < 5.2)
  }
  function dress(group: THREE.Group, lo: number, hi: number) {
    const vehicles: Instance[] = []
    for (const { s, p, side, grade } of pitches) {
      if (s < lo || s >= hi) continue
      const colour = pick([accent, ...regional, '#2c7ca4', '#f67539'])
      // Stone-faced pad under the wheels, pitched along the climbing road.
      place('box', p.x, p.y - 0.51, p.z, 7.3, 1.02, 3.83, '#a39c83', p.yaw, grade)
      vehicles.push(model(p, p.yaw, colour, 1, grade))
      post(s + 2.7, side, 6.27, 5.63, 1.44, pick(flags))
      if (rand() < 0.68) {
        for (const x of [-0.6, 0.46]) {
          audience.add(s + x - start, side)
          const u = at(s + x, side * 7.55)
          place('fan', u.x, u.y + 3.13, u.z, 0.96, 0.96, 0.96, pick(palette), p.yaw + (side < 0 ? Math.PI : 0))
        }
      }
    }
    if (vans && vehicles.length) batch(group, 'summit-campers', vans, road.painted, vehicles)
    for (const { from, centre, to } of gatherings) {
      const a = start + from,
        b = start + to,
        peak = start + centre
      if (a >= hi || b < lo) continue
      // Multiple loose rows around the bend, thin strings at the ends.
      // Keep short batches so the nearest fans can wave without drawing
      // the entire mountain on mobile.
      for (let edge = Math.max(lo, a); edge < Math.min(hi, b); edge += 80) {
        const people: Instance[] = []
        const supporters: [number, number, number, number][] = []
        const end = Math.min(edge + 80, b, hi)
        for (const dir of sides) {
          for (let s = edge + rand() * 0.63; s < end; s += 0.71 + rand() * 0.31) {
            if (!open(s, dir * 3.86)) continue
            const k = clamp(1 - Math.abs(peak - s) / (pass ? 207 : hill ? 101 : 72), 0, 1)
            const pulse = 0.5 + 0.3 * Math.cos(0.17 * s + dir) + 0.2 * Math.sin(0.056 * s + dir * 6)
            const density = clamp(0.19 + 0.89 * k + pulse * 0.44, 0, 1)
            const rows = pass ? 3 : 2
            for (let j = 0; j < rows; j++) {
              if (rand() > density * (j === 0 ? 1 : j === 1 ? (pass ? 0.79 : 0.46) : 0.4)) continue
              const d = dir * ((pass ? 3.72 : 4.04) + j * 0.867 + rand() * 0.32)
              if (j && !open(s, d)) continue
              if (pass && pitches.some((q) => q.side === dir && s > q.s - 13 && s < q.s + 4) && (j || rand() < 0.78))
                continue
              const u = s + j * 0.31,
                p = at(u, d)
              if (Math.abs(p.y - trackAt(track, u).y) > 1.04 || (j === 2 && reserved(p.x, p.z))) continue
              const yaw = p.yaw + (dir < 0 ? Math.PI : 0) + dir * (0.18 + rand() * 0.72)
              const size = (rand() < 0.11 ? 0.71 : 0.884) + 0.197 * rand()
              audience.add(u - start, dir)
              const tee = pick(palette)
              if (!j && rand() < 0.36) place('walker', p.x, p.y, p.z, size, size, size, tee, yaw)
              else {
                if (!j || pass) supporters.push([people.length, dir, u - start, j])
                people.push(model(p, yaw, tee, size, (rand() - 0.5) * 0.216))
              }
            }
          }
        }
        if (people.length) {
          const mesh = batch(group, 'summit-fans', road.fan, road.shirts, people)
          batches.push({ mid: (edge + end) / 2, mesh })
          for (const [index, side, at, row] of supporters) props.register(mesh, index, side, at, row)
        }
      }
      function along(spacing: number, offset: number, fn: (s: number, j: number) => void) {
        const anchor = peak + offset
        for (let i = Math.ceil((Math.max(a, lo) - anchor) / spacing); anchor + i * spacing < Math.min(b, hi); i++)
          fn(anchor + i * spacing, i)
      }
      along(pass ? 8.25 : 14, 3, (s, i) => {
        const dir = i % 2 === 0 ? 1 : -1
        if (open(s, dir * 4.29))
          post(
            s,
            dir,
            4.29,
            3.94 + rand() * 1.43,
            0.88 + rand() * 0.47,
            i % 4 === 0 ? 0 : basque && i % 3 === 0 ? 2 : savoy && i % 3 === 0 ? 3 : pick(flags),
          )
      })
      along(pass ? 21 : 34, 9, (s, i) => {
        if (open(s, 0)) art.stencil(s, ((i % 8) + 8) % 8)
      })
      if (chase)
        along(pass ? 26 : 45, -3, (s, i) => {
          const dir = i % 2 === 0 ? -1 : 1
          if (
            [0, 8, 16, 24].every((d) => open(s + d, dir * 3.24)) &&
            trackAt(track, s + 25).y - trackAt(track, s - 15).y > 0.86
          )
            chase.add(s, dir, 3.02 + rand() * 1.02, pick([accent, '#f75126', '#08acd0', '#ffde2a', ...regional]))
        })
    }
    art.flush(group)
  }
  return {
    dress,
    banners: { drape: art.drape, flush: art.flush },
    finish: () =>
      props.finish(
        audience,
        gatherings.map((bank) => bank.centre),
      ),
    audienceAt: audience.at,
    mountAudience: audience.mount,
    reserved,
    update(m: number, dt: number) {
      art.update(dt)
      chase?.update(m, dt)
      for (const b of batches) b.mesh.visible = Math.abs(b.mid - m) < 228
    },
    dispose() {
      art.dispose()
      props.dispose()
      vans?.dispose()
      chase?.dispose()
    },
  }
}
