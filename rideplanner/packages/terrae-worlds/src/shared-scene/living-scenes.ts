import * as THREE from 'three'
import type { groundContacts } from './ground-contacts'
import { SCAPE } from '@terrae/engine/simulation'
import { livingPlan, type LivingSite } from '../shared/open-world/living-worlds'
import type { CompiledWorld } from '../shared/open-world/world-map'
import type { Season } from '@terrae/engine/simulation'
import { advanceShow, runningHorses, runningStrip } from './living-events'
import { trackAt, tangentAt } from '@terrae/engine/simulation'
import { journeyPassage, waysideDetail, journeys } from './living-journey'
import { monumentScene, startledBirds } from './signature-scenes'
import { Stage, livingMaterial } from './living-stage'
import { fair, lanternArch, parade } from './living-festivals'
import { crossing, passage, sea } from './living-passages'
import { burst, flight, lights } from './living-sky'
import { festivalSeason, hiddenCourt, vergeStory } from './living-trails'
import { beasts, village } from './living-village'

export function buildEncounter(
  site: LivingSite,
  w: CompiledWorld,
  H: (x: number, z: number) => number,
  slot = 0,
  season: Season = 'summer',
  bare?: (x: number, z: number) => number,
) {
  const g = new Stage(site, w, H)
  g.bare = bare
  g.season = season
  const run = !site.monument && !site.detail && site.kind === 'horses' ? runningStrip(site, w, H) : undefined
  if (site.monument) monumentScene(g)
  else if (site.haven) hiddenCourt(g)
  else if (site.detail) vergeStory(g)
  else if (run) runningHorses(g)
  else if (site.passage) journeyPassage(g)
  else
    switch (site.kind) {
      case 'dragon':
      case 'calavera':
      case 'midsummer':
      case 'sunDance':
      case 'carnival':
      case 'castellers':
        parade(g)
        break
      case 'pagoda':
      case 'vintage':
      case 'penguins':
        fair(g)
        break
      case 'rail':
      case 'steam':
      case 'rope':
        crossing(g)
        break
      case 'sakura':
        passage(g)
        burst(g, true)
        break
      case 'ice':
      case 'woods':
      case 'bamboo':
      case 'canyon':
      case 'arcade':
      case 'reef':
      case 'gallery':
      case 'lava':
        passage(g)
        break
      case 'regatta':
      case 'whale':
      case 'cruise':
      case 'tallShips':
      case 'floating':
        sea(g)
        break
      case 'gliders':
      case 'paragliders':
      case 'condors':
      case 'monarchs':
      case 'songbirds':
      case 'gulls':
      case 'falcons':
      case 'kites':
      case 'carp':
      case 'cranes':
      case 'eclipse':
        flight(g)
        break
      case 'sunrise':
      case 'balloons':
        lights(g)
        break
      case 'lanterns':
        lights(g)
        if (g.big) burst(g)
        break
      case 'geyser':
      case 'crater':
      case 'dust':
        burst(g)
        break
      case 'yak':
      case 'migration':
      case 'reindeer':
      case 'goats':
      case 'sheep':
      case 'caravan':
      case 'buffalo':
      case 'sled':
      case 'horses':
      case 'shearing':
      case 'bear':
      case 'dog':
      case 'dairy':
      case 'llamas':
      case 'transhumance':
      case 'sheepdogs':
        beasts(g)
        if (site.kind === 'bear' || site.kind === 'migration') flight(g, true)
        break
      case 'surf':
        sea(g)
        village(g)
        break
      default:
        village(g)
        if (site.kind === 'bees' || site.kind === 'lavender') flight(g, true)
        else if (g.big && site.kind === 'market') lights(g)
        else if (g.big && site.kind === 'marigolds') burst(g, true)
    }
  if (
    site.scale === 'festival' &&
    [
      'dragon',
      'wine',
      'market',
      'lanterns',
      'cheese',
      'calavera',
      'carnival',
      'castellers',
      'midsummer',
      'sunDance',
      'vintage',
      'caravan',
      'floating',
      'yak',
      'transhumance',
      'cider',
      'lavender',
    ].includes(site.kind)
  )
    lanternArch(g)
  // A wildlife sighting may be the weekly highlight, but has no parade.
  if (site.scale === 'festival' && !['goats', 'sheep', 'falcons', 'songbirds'].includes(site.kind)) festivalSeason(g)
  if (site.detail && site.seed % 4 === 1) startledBirds(g)
  if (!site.monument && !site.haven && !site.detail && !site.passage && !run) waysideDetail(g)
  if (g.empty) flight(g, true)
  return { geometry: g.finish(slot), angle: g.angle, feet: g.feet, run }
}

export const MAX_LIVING_SCENES = 4

export function livingScenes(
  root: THREE.Group,
  w: CompiledWorld,
  H: (x: number, z: number) => number,
  week: number,
  contacts?: ReturnType<typeof groundContacts>,
  reflection?: Parameters<typeof livingMaterial>[0],
  bare?: (x: number, z: number) => number,
  leaves?: Parameters<typeof livingMaterial>[1],
) {
  const plan = livingPlan(w, week)
  const bridge = w.roads.get('highroad')?.def.bridge
  const { clock, dark, material, plays, proximity, boat } = livingMaterial(reflection, leaves)
  const slots = Array.from({ length: MAX_LIVING_SCENES }, (_, i) => i)
  const actions = new Map<THREE.Mesh, { slot: number; run: ReturnType<typeof runningStrip> }>()
  let season: Season = 'summer'
  const live = new Map<LivingSite, THREE.Mesh>()
  const nearby: LivingSite[] = []
  let lastX = Infinity,
    lastZ = Infinity
  let eclipse = 0
  let sound = 0
  let wakeSpeed = 0
  function remove(site: LivingSite, mesh: THREE.Mesh) {
    const { slot } = actions.get(mesh)!
    if (site.monument === 'ferry') {
      reflection?.ferryMotion.value.set(0, 0, 0, 0)
      wakeSpeed = 0
    }
    slots.push(slot)
    plays.value.setComponent(slot, 0)
    proximity.value.setComponent(slot, 0)
    actions.delete(mesh)
    contacts?.retire(mesh)
    root.remove(mesh)
    mesh.geometry.dispose()
    live.delete(site)
  }
  return {
    plan,
    // Only the four active meshes are eligible. Resolve curved tunnels in
    // six-metre bays, so a nearby parallel or stacked road stays in daylight.
    cover(x: number, y: number, z: number) {
      for (const p of live.keys()) {
        const cave = p.monument === 'cenote', falls = p.monument === 'falls'
        if ((!p.passage && !cave && !falls) || (p.x - x) ** 2 + (p.z - z) ** 2 > 96 ** 2) continue
        const theme = journeys[p.region]
        if (!cave && !falls && !['reef', 'lava', 'temple', 'fortress'].includes(theme)) continue
        const road = w.roads.get(p.road)!
        const half = cave ? 78 : falls ? 48 : theme === 'fortress' ? 12 : 42
        let distance = Infinity,
          at = 0
        for (let step = -half; step <= half; step += 6) {
          const s = p.s + step
          if (s < 10 || s > road.track.total - 10) continue
          const c = trackAt(road.track, s)
          const d = (c.x - x) ** 2 + (c.z - z) ** 2
          if (d < distance && Math.abs(c.y - y) < 2) {
            distance = d
            at = step
          }
        }
        if (distance > ((road.def.half ?? 3.2) + 2) ** 2) continue
        const c = trackAt(road.track, p.s + at)
        const [dx, dz] = tangentAt(road.track, p.s + at)
        const depth = half - Math.abs(at + (x - c.x) * dx + (z - c.z) * dz)
        return THREE.MathUtils.smoothstep(depth, -5, Math.min(half, 17))
      }
      return 0
    },
    get eclipse() {
      return eclipse
    },
    get sound() {
      return sound
    },
    update(x: number, z: number, dt: number, elevation: number, next: Season = 'summer') {
      if (season !== next) {
        season = next
        live.forEach((mesh, p) => remove(p, mesh))
        lastX = Infinity
      }
      clock.value += dt
      for (const [p, mesh] of live) {
        const { slot, run } = actions.get(mesh)!
        const d = Math.hypot(p.x - x, p.z - z)
        const age = advanceShow(plays.value.getComponent(slot), d, dt)
        plays.value.setComponent(slot, age)
        if (dt > 0)
          proximity.value.setComponent(
            slot,
            1 - THREE.MathUtils.smoothstep(d, p.monument || p.passage ? 33 : 9, p.monument || p.passage ? 132 : 49),
          )
        if (p.monument === 'ferry') {
          const u = THREE.MathUtils.clamp((x - p.x) * p.dx + (z - p.z) * p.dz, -75, 75)
          const line = trackAt(w.roads.get(p.road)!.track, p.s + u)
          const c = Math.cos(mesh.rotation.y),
            s = Math.sin(mesh.rotation.y)
          const localX = (line.x - p.x) * c - (line.z - p.z) * s
          const speed = dt > 0 ? (localX - boat.value.x) / dt : 0
          // Do not generate a metre-long splash on a seek or a paused ride.
          const motion = Math.abs(speed) < 40 ? THREE.MathUtils.clamp(speed / 6, -1, 1) : 0
          wakeSpeed = THREE.MathUtils.damp(wakeSpeed, motion, 4, dt)
          reflection?.ferryMotion.value.set(line.x + root.position.x, line.z + root.position.z, c*wakeSpeed, -s*wakeSpeed)
          boat.value.set(localX, line.y - p.y, (line.x - p.x) * s + (line.z - p.z) * c)
        }
        if (run) run(mesh, x, z, age > 0 ? dt : 0)
      }
      dark.value = THREE.MathUtils.smoothstep(-elevation, -10, 5)
      if ((x - lastX) ** 2 + (z - lastZ) ** 2 < 36) return
      lastX = x
      lastZ = z
      const d = (p: LivingSite) => (x - p.x) ** 2 + (z - p.z) ** 2
      nearby.length = 0
      for (const p of plan) {
        if (bridge && p.road === 'highroad' && Math.abs(p.s-bridge.span) < bridge.halfSpan+30) continue
        if (d(p) < (p.monument ? 470 : p.detail ? 126 : p.scale === 'local' ? 208 : 332) ** 2) nearby.push(p)
      }
      // In switchbacks, keep the elaborate moving scenes over a small verge detail.
      const priority = (p: LivingSite) => d(p) + (p.monument ? -(320 ** 2) : p.detail ? 125 ** 2 : 0)
      nearby.sort((a, b) => priority(a) - priority(b))
      nearby.length = Math.min(nearby.length, MAX_LIVING_SCENES)
      for (const [p, m] of live) if (!nearby.includes(p)) remove(p, m)
      eclipse = 0
      sound = 0
      for (const p of nearby) {
        if (d(p) < 105 ** 2) {
          if (p.monument === 'falls' || p.monument === 'cenote') sound |= SCAPE.river
          else if (p.monument === 'ferry' || p.monument === 'harbour') sound |= SCAPE.sea
          else if (p.monument === 'lake') sound |= SCAPE.lake
          else if (p.monument) sound |= SCAPE.open
          else if (p.passage && ['bamboo', 'fir'].includes(journeys[p.region]))
            sound |= SCAPE.wood
          else if (p.kind === 'geyser') sound |= SCAPE.river
          else if (['woods', 'bamboo', 'sakura'].includes(p.kind)) sound |= SCAPE.wood
          else if (['regatta', 'whale', 'cruise', 'tallShips', 'surf'].includes(p.kind) && p.y < 90) sound |= SCAPE.sea
          else if (
            ['tea', 'cafe', 'market', 'cider', 'vintage', 'castellers', 'wine', 'cheese', 'play'].includes(p.kind)
          )
            sound |= SCAPE.built
          else sound |= SCAPE.open
        }
        if (!p.monument && p.kind === 'eclipse') eclipse = 1 - THREE.MathUtils.smoothstep(Math.sqrt(d(p)), 35, 290)
        if (live.has(p)) continue
        const slot = slots.pop()!
        const { geometry, angle, feet, run } = buildEncounter(p, w, H, slot, season, bare)
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.set(p.x, p.y, p.z)
        mesh.rotation.y = angle
        mesh.name = 'living-' + (p.monument ?? p.kind)
        mesh.userData.kind = 'living-world'
        contacts?.registerFeet(mesh, feet)
        actions.set(mesh, { slot, run })
        if (run) run(mesh, x, z, 0)
        root.add(mesh)
        live.set(p, mesh)
      }
    },
    dispose() {
      live.forEach((mesh, p) => remove(p, mesh))
      material.dispose()
    },
  }
}
