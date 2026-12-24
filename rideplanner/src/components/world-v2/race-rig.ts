// World v2 race rig (job J13): the ghosts, the peloton, the race props, the time-trial ramp, the climb signs and the TV cameras.
//
// All of these hang on the rider's route, not on a cell: they are built over the overlay track (the road network's own heights) and
// rebuilt when a swap brings a new one. They go into one holder group, so the ledger counts them (`tris()` joins the world's fixed
// cost, create-world-v2.ts worldFixed) and the J9 road-clearance sweep runs over the signs, as in v1. The builders are v1's
// (ghost-scene, race-props-scene, tt-scene, climb-signs-scene, tv-camera): the same pictures, over a different ground.
import type { RiderKit } from '../../../packages/terrae-cycling/riders'
import type { RaceRigDeps, RaceRig } from '../../../packages/terrae-cycling'
import { raceTraffic } from '../world3d/race-traffic'
import * as THREE from 'three'
import type { RoutePoint } from '@terrae/engine/core'
import { type Track, gradeAt, trackAt } from '@terrae/engine/routes'
import { RIDER_LANE_M, laneSide, setDrivingSide, biomeAt, idleLook, orbit } from '@terrae/engine/environment'
import { applyDrivingSide, sideOverride, RouteSigns, TownChip, type CellSignData } from '@terrae/engine/network'
import { climbCategory, signPoints, type ClimbMark } from '../../../packages/terrae-cycling/riding'
import { findHairpins, fitCount } from '../../lib/world3d/hairpins'
import { iconicPlacesNear } from '../../lib/world3d/iconic-places'
import { climbSummits, type Summit, RoadClearance, countryOf } from '@terrae/engine/landscape'
import { DEFAULT_TV_PICK, type TvPick } from '../../lib/world3d/tv-director'
import { prepareFlyoverRoute, type FlyoverRoute } from '../../lib/flyover-camera'
import type { TTProp } from '../../lib/race/props'
import type { RacerPosition } from '../../lib/world3d/ghost-riders'
import type { GhostPosition } from '../../lib/world3d/ghost-riders'
import { buildGhosts, buildRacers, type GhostScene, type RacerScene } from '../world3d/ghost-scene'
import { buildRaceProps, type RacePropsProvider, type RacePropsScene, type SlateWords } from '../world3d/race-props-scene'
import { buildTT, onRampLane, RAMP, rampLift, rampSlope, type TTScene } from '../world3d/tt-scene'
import { buildClimbSigns, ClimbSignResources } from '../world3d/climb-signs-scene'
import { buildTownSignMeshes, sweepClearance, fx, makeToon } from '@terrae/engine/scene'
import { createTvCamera, type TvCamera } from '../world3d/tv-camera'
import { adoptMaterial, meshTris } from '@terrae/engine/graphics'
import type { GhostProvider, RacerProvider } from '../world3d/world-scene'

export type { RaceRigDeps, RaceFrame, CameraTake, RaceRig, RaceRigFactory } from '../../../packages/terrae-cycling'

const DRIVE_CHECK_S = 3

export function createRaceRig(d: RaceRigDeps, track0: Track, tvAlways?: () => boolean, kit?: RiderKit): RaceRig {
  const setRaceTraffic = raceTraffic(d.scene)
  const holder = new THREE.Group()
  holder.name = 'race rig'
  d.scene.add(holder)
  const host = holder as unknown as THREE.Scene
  const toon = makeToon()
  const signResources = new ClimbSignResources()
  // Town entries and climb boards both refresh while the road streams.
  // Bind the rig's haze before first use to avoid linking a second variant.
  const townMaterials = { posts: toon({ vertexColors: true }), faces: fx(new THREE.MeshBasicMaterial()) }
  adoptMaterial(townMaterials.posts, false, false)
  adoptMaterial(townMaterials.faces, false, false)
  let track = track0
  let fly: FlyoverRoute | null = null
  const ghosts: GhostScene = buildGhosts(host, track, d.sunDir, d.pixelRatio)
  const racers: RacerScene = buildRacers(host, track, toon, 60, d.hiPoly, undefined, kit)
  let props: RacePropsScene | null = null
  let ttScene: TTScene | null = null
  let signs: ReturnType<typeof buildClimbSigns> | null = null
  let routeSigns: RouteSigns
  let townGroup: THREE.Group | null = null
  let townOwned: Array<{ dispose(): void }> = []
  let townCount = 0
  let townEntries: ReturnType<RouteSigns['entries']> = []
  let pendingSigns: Iterator<CellSignData> | null = null
  let signsVersion = -1
  let signsAt = 0
  let devAt = -1
  let clock = 0
  let townName: string | null = null
  const chip = new TownChip()
  let tv: TvCamera
  let tvPick: TvPick = d.tv ?? DEFAULT_TV_PICK
  let tvBusy = false
  let tvOn = false
  let climbMarks: ClimbMark[] = []
  let ghostProvider: GhostProvider | null = null
  let racerProvider: RacerProvider | null = null
  let propsProvider: RacePropsProvider | null = null
  let words: SlateWords | undefined
  let ttNow: TTProp | null = null
  let tvRacers: readonly RacerPosition[] | null = null
  let podiumYaw = 0
  let signClearance = 0
  const ttRacers: RacerPosition[] = []
  const look0 = idleLook()

  // P1: the side traffic keeps to, set before anything is built (never inherited from the last ride) and re-checked as the rider goes
  const sideParam = sideOverride(window.location.search)
  const first = d.points[0]
  if (first) applyDrivingSide(first.lng, first.lat, first.elevation, sideParam)
  else setDrivingSide(sideParam ?? 'right')
  let sideCheck = 0

  const summitsOf = (t: Track): Summit[] => climbSummits(t.s, t.y, t.n)
  // The moto, podium and ramp have no role in a solo or workout ride.
  const prepareRace = () => {
    if (props) return
    props = buildRaceProps(host, track, toon, d.groundY, d.hiPoly ? 2.5 : 1)
    if (words) props.setWords(words)
    ttScene = buildTT(host, track, toon)
  }
  const buildAll = (points: readonly RoutePoint[], turning = false) => {
    routeSigns = new RouteSigns(track)
    const cells = d.liveSignData()
    pendingSigns = turning ? cells[Symbol.iterator]() : null
    if (!turning) for (const c of cells) routeSigns.addCell(c)
    townEntries = []
    townCount = 0
    devAt = -1
    signsVersion = -1
    if (propsProvider) prepareRace()
    fly = prepareFlyoverRoute(points.filter((p) => p.distance - points[0].distance <= track.total + 50) as RoutePoint[])
    const summits = summitsOf(track)
    const stretchesNone: never[] = []
    tv = createTvCamera({
      track,
      fly,
      summits,
      stretches: stretchesNone,
      townS: () => townEntries.map((e) => e.s),
      galleries: () => [],
      groundY: (x, z) => {
        const h = d.terrainY(x, z)
        return h ?? d.groundY(x, z)
      },
      liveHeight: d.liveHeight,
      terrainY: d.terrainY,
      shownAt: (x, z) => d.terrainY(x, z) !== null,
      // Clear of the ground: the share of the sight line that stands above the terrain (buildings are not in the cells' data)
      clearFraction: (ax, ay, az, bx, by, bz) => {
        const n = 12
        for (let i = 1; i < n; i++) {
          const t = i / n
          const x = ax + (bx - ax) * t
          const z = az + (bz - az) * t
          const y = ay + (by - ay) * t
          const g = d.terrainY(x, z)
          if (g !== null && y < g + 1.5) return Math.max(0, (i - 1) / n)
        }
        return 1
      },
      waterAt: d.waterAt,
      landmark: d.landmark,
      laneSide,
      canvas: d.canvas,
    }, tvPick, tvAlways)
    tv.setBusy(tvBusy)
    rebuildSigns()
  }

  const rebuildSigns = () => {
    // A turn is immediately followed by the new climb list. Coalesce
    // both requests instead of painting the previous climbs on this road.
    if (pendingSigns) return
    signsVersion = routeSigns.version
    signsAt = clock
    if (signs) {
      holder.remove(signs.group)
      signs.dispose()
      signs = null
    }
    signClearance = 0
    const points = signPoints(climbMarks, routeSigns.roadPeaks())
    const tops = climbMarks.filter((m) => climbCategory(m)).map((m) => ({ s: m.endS, rise: m.gain }))
    const found = tops.length ? findHairpins(track, { summits: tops }) : []
    for (const t of tops) {
      const c = trackAt(track, t.s)
      const [lng, lat] = d.proj.toLngLat(c.x, c.z)
      const place = iconicPlacesNear(lat, lng, 15).find((p) => p.numbered)
      if (place?.numbered) fitCount(found, t.s, place.numbered)
    }
    const hairpins = found.filter((h) => h.number > 0).map((h) => ({ s: h.s, n: h.number }))
    rebuildTown()
    if (!points.length && !hairpins.length && !climbMarks.length) return
    try {
      signs = buildClimbSigns({
        resources: signResources,
        scene: holder,
        toon,
        track,
        groundY: d.groundY,
        side: laneSide(),
        lean: d.lean,
        countryAt: (x, z) => {
          const [lng, lat] = d.proj.toLngLat(x, z)
          return biomeAt(lng, lat, track.baseAlt).country
        },
      }, climbMarks, points, hairpins)
      for (const mesh of signs.group.children) {
        if (mesh instanceof THREE.Mesh) adoptMaterial(mesh.material, false, false)
      }
      // J9: the signs keep off the asphalt (the one road-clearance rule); what stands in a carriageway's way is dropped
      signClearance += sweepClearance(signs.group, signs.clearance).count
    } catch (e) {
      console.error('world-v2 climb signs', e)
    }
  }

  /** P6: the town entry and exit signs on the traffic's side, one atlas face mesh and one posts mesh for all of them (v1's builder) */
  const rebuildTown = () => {
    if (townGroup) {
      holder.remove(townGroup)
      for (const o of townOwned) o.dispose()
      townGroup = null
      townOwned = []
      townMaterials.faces.map = null
    }
    townCount = 0
    // The HUD and TV camera follow the same set of entries until the
    // next sign rebuild, including towns beyond the first mesh batch.
    const all = routeSigns.signs(laneSide())
    townEntries = all.filter((s) => s.kind === 'entry').map(({ s, name }) => ({ s, name }))
    const list = all.slice(0, 40)
    if (!list.length) return
    const group = new THREE.Group()
    group.name = 'town signs'
    const owned: Array<{ dispose(): void }> = []
    try {
      buildTownSignMeshes(list, {
        materials: townMaterials,
        own: (x) => { owned.push(x); return x },
        toon,
        add: (m) => group.add(m),
        groundY: d.groundY,
        countryAt: (x, z) => { const [lng, lat] = d.proj.toLngLat(x, z); return countryOf(lng, lat) },
      })
    } catch (e) {
      console.error('world-v2 town signs', e)
      for (const o of owned) o.dispose()
      return
    }
    townOwned = owned
    townGroup = group
    townCount = list.length
    holder.add(group)
    const box = new THREE.Box3().setFromObject(group)
    if (!box.isEmpty()) {
      const rc = new RoadClearance(track, [], { minX: box.min.x - 20, maxX: box.max.x + 20, minZ: box.min.z - 20, maxZ: box.max.z + 20 })
      signClearance += sweepClearance(group, rc).count
    }
  }

  buildAll(d.points)

  const dispose = () => {
    props?.dispose()
    props = null
    ttScene?.dispose()
    ttScene = null
    if (signs) {
      signs.dispose()
      signs = null
    }
    signResources.dispose()
    if (townGroup) {
      holder.remove(townGroup)
      for (const o of townOwned) o.dispose()
      townGroup = null
      townOwned = []
      townMaterials.faces.map = null
    }
  }

  return {
    holder,
    setGhosts: (p) => { ghostProvider = p },
    setRacers: (p) => { racerProvider = p },
    setRaceProps: (p, w) => {
      propsProvider = p
      setRaceTraffic(!!p)
      if (p) prepareRace()
      if (w) {
        words = w
        props?.setWords(w)
      }
    },
    setClimbs: (marks) => {
      climbMarks = marks
      rebuildSigns()
    },
    addCell: (c) => { routeSigns.addCell(c) },
    town: () => townName,
    setPodiumView: (on) => {
      props?.setPodiumView(on)
    },
    setTv: (p) => {
      tvPick = p
      tv.setPick(p)
    },
    setTvBusy: (b) => {
      tvBusy = b
      tv.setBusy(b)
    },
    tvInterrupt: () => tv.interrupt(),
    tvNow: () => tv.now(),
    force: (kind) => tv.force(kind),
    rampAt: (s) => (ttNow ? { lift: rampLift(s, ttNow.rampM), slope: rampSlope(s, ttNow.rampM) } : { lift: 0, slope: 0 }),
    update(f) {
      clock += f.dt
      // P6/P7: new places, built-up stretches or saddles from the cells that came in: the signs again (a few ms), at most twice a second
      if (pendingSigns) {
        const until = performance.now() + 2
        do {
          const cell = pendingSigns.next()
          if (cell.done) {
            pendingSigns = null
            rebuildSigns()
            break
          }
          routeSigns.addCell(cell.value)
        } while (performance.now() < until)
      } else if (routeSigns.version !== signsVersion && clock - signsAt > 0.5) rebuildSigns()
      // Passing a town's entry sign shows its name for 4 s (v1); a seek over a long stretch shows nothing
      townName = chip.update(f.s, f.dt, townEntries)
      sideCheck -= f.dt
      if (sideCheck <= 0) {
        sideCheck = DRIVE_CHECK_S
        const [lng, lat] = d.proj.toLngLat(f.riderPos.x, f.riderPos.z)
        // The climb signs stand on the traffic's side: they are rebuilt when it flips at a border
        if (applyDrivingSide(lng, lat, track.baseAlt + f.riderPos.y, sideParam)) rebuildSigns()
      }
      const still = d.reducedMotion || f.paused || f.finished
      ghosts.update(ghostProvider ? ghostProvider(f.s) as readonly GhostPosition[] | null : null, f.s, f.dt, still)
      if (d.canvas.dataset.ghosts !== ghosts.kinds()) d.canvas.dataset.ghosts = ghosts.kinds()
      racers.setTT(!!ttNow)
      let now = racerProvider ? racerProvider(f.s, f.dt * 1) : null
      if (ttNow && now !== undefined) {
        const tt = ttNow
        ttRacers.length = 0
        for (const r of now ?? []) {
          const lift = onRampLane(r.lane) ? rampLift(r.distanceM, tt.rampM) : 0
          ttRacers.push(lift > 0 ? { ...r, lift, pitch: Math.atan(gradeAt(track, Math.max(0, Math.min(track.total, r.distanceM))) + rampSlope(r.distanceM, tt.rampM)) } : r)
        }
        tt.waiting.slice(0, 4).forEach((id, i) => {
          const colour = tt.waitingKits?.[i] ?? '#888888'
          if (i === 0) ttRacers.push({ ...tt.waitingAppearance?.[i], id, distanceM: tt.rampM - 2.6, lane: RIDER_LANE_M, colour, lift: RAMP.h, still: true })
          else ttRacers.push({ ...tt.waitingAppearance?.[i], id, distanceM: tt.rampM - 1.2 - 1.9 * i, lane: RIDER_LANE_M + RAMP.half + 0.9, colour, still: true })
        })
        now = ttRacers
      }
      tvRacers = now
      racers.update(now, f.s, f.dt, still)
      if (d.canvas.dataset.racers !== String(racers.count())) d.canvas.dataset.racers = String(racers.count())
      const p = propsProvider ? propsProvider() : null
      props?.update(p, f.dt, f.camPos, d.reducedMotion)
      ttNow = p?.tt ?? null
      ttScene?.update(ttNow, f.dt, f.camPos)
      const podiumTag = props?.podiumFocus() ? 'view' : props?.hasPodium() ? 'on' : ''
      if (d.canvas.dataset.podium !== podiumTag) d.canvas.dataset.podium = podiumTag
      d.canvas.dataset.signs = String(signs ? signs.where.length : 0)
      d.canvas.dataset.townSigns = String(townCount)
      if (!pendingSigns && devAt !== routeSigns.version) {
        devAt = routeSigns.version
        // Dev/review: where the town and col signs stand (metres along the route), for picking a km to look at
        d.canvas.dataset.townAt = routeSigns.signs(laneSide()).map((x) => `${x.kind}:${x.name}@${Math.round(x.s)}`).join('|')
        d.canvas.dataset.colAt = routeSigns.roadPeaks().map((x) => `${x.kind}:${x.name}@${Math.round(x.s)}`).join('|')
        holder.userData.signAt = { town: d.canvas.dataset.townAt, col: d.canvas.dataset.colAt, fed: routeSigns.stats() }
      }
      d.canvas.dataset.signClearance = String(signClearance)
      return p
    },
    camera(f) {
      // Race over: the camera goes round the podium
      const pf = props?.podiumFocus()
      if (pf) {
        if (!d.reducedMotion) podiumYaw += f.dt * 0.12
        const az = Math.atan2(pf.fz, pf.fx) + Math.sin(podiumYaw) * 0.6
        const base = { x: pf.x + Math.cos(az) * 9, y: pf.y + 1.6, z: pf.z + Math.sin(az) * 9 }
        const o = orbit({ x: pf.x, y: pf.y, z: pf.z }, base, { x: pf.x, y: pf.y - 0.3, z: pf.z }, look0)
        const gy = d.groundY(o.pos.x, o.pos.z)
        return { kind: 'podium', pose: { pos: { x: o.pos.x, y: Math.max(o.pos.y, gy + 1.2), z: o.pos.z }, look: o.look, fov: f.fov, near: 0.3 } }
      }
      const pose = tv.frame({
        dt: f.dt,
        s: f.s,
        v: f.v,
        rider: f.riderPos,
        riding: f.riding,
        held: f.held || !!pf,
        low: d.low,
        still: d.reducedMotion,
        aspect: f.aspect,
        racers: tvRacers,
        powerW: f.powerW,
        riderPos: f.camPos,
        riderLook: f.camLook,
        riderFov: f.fov,
      })
      tvOn = !!pose
      return pose ? { kind: 'tv', pose } : null
    },
    hud: (camera, w, h, s) => ({ ghosts: ghostProvider ? ghosts.markers(camera, w, h, s) : [], tv: tv.hud() }),
    retrack(t, points = d.points) {
      if (t === track) return
      dispose()
      track = t
      ghosts.setTrack(t)
      racers.setTrack(t)
      buildAll(points, true)
    },
    tris: () => meshTris(holder),
    info: () => ({ ghosts: ghosts.kinds(), racers: racers.count(), props: props?.stats() ?? 'moto off', signs: signs ? signs.where.join('|') : '', tv: tv.hud()?.kind ?? (tvOn ? 'on' : null), podium: d.canvas.dataset.podium ?? '' }),
    dispose() {
      dispose()
      ghosts.dispose()
      racers.dispose()
      townMaterials.faces.dispose()
      townMaterials.posts.dispose()
      d.scene.remove(holder)
    },
  }
}
