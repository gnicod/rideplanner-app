import { jerseyPalette } from '../../packages/terrae-cycling/src/engine/jerseys'
import { sequence } from '../../packages/terrae-worlds/src/shared-scene/tour-sequence'
import photos from './route-photos.json'
import { approachPlan, sightStation } from '../../packages/terrae-worlds/src/shared-scene/stage-approaches'
import { DETAIL_LEVELS, probeGpu, detailFor } from '@terrae/engine/environment'
import { createWorld } from '../../src/components/world3d/world-scene'
import { prepareRoute } from '../../src/components/world3d/world-stream'
import { rideEndpoints } from '../../src/config/world-endpoints'
import { readW3dQuery } from '../../src/components/world-v2/ride-debug'
import { grandSprintPlan } from '../../src/lib/race/grand-sprints'
import { createRace, step } from '../../src/lib/race/race'
import { racerPositions } from '../../src/lib/race/race-view'
import { buildCourse } from '../../src/lib/race/course'
import { GRAND_TOURS, grandStages } from '../../src/ride/grand-tours'
import { riderFrom } from '../../src/lib/ride-time'
import { scenicRoute, SCENIC_ROUTES } from '../../src/ride/scenic-routes'
import { compiledWorld, routeOrigin } from '../../packages/terrae-worlds'
import { prepareModels } from '../../packages/terrae-worlds/content'

const stages = (minutes) =>
  GRAND_TOURS.flatMap((tour) => grandStages(tour, minutes, riderFrom(null, { effort: 'race' })))
await prepareModels('grand-2027', true)

// Use the game's renderer, rider, road contact, lens and unmodified chase boom.
// Seek instead of aiming at the landmark. Read the canvas in the draw frame.
window.snap = async (index, options = {}) => {
  document.body.style.width = options.high ? '1280px' : ''
  document.body.style.height = options.high ? '720px' : ''
  const solo = typeof index === 'string' && options.benchmark
  const region = solo && SCENIC_ROUTES.find(r => r.id === index)
  let openWorld
  if (solo && !region) {
    await prepareModels(index, false)
    const world = compiledWorld(index)
    openWorld = { world, origin: routeOrigin(world, 'loop') }
  }
  const stage = region ? { ...region, style: region.landscape }
    : openWorld ? { id: index, name: index, world: { id: index, route: 'loop' } }
    : stages(options.minutes ?? 20)[index]
  const points = scenicRoute(stage).elevationData
  const route = prepareRoute(points)
  const total = route.track.total
  const key = solo ? stage.id : stage.style.landmark
  const stops = solo ? [] : sequence(key, total)
  const raceLines = options.raceLines ? buildCourse(points, {
    timeTrial: stage.format === 'itt',
    sprintsAt: grandSprintPlan(key, total)?.sprintsAt,
  }).lines : []
  const gates = raceLines.filter(l => l.kind === 'sprint' || l.kind === 'checkpoint')
  if (options.raceDay) options.fractions = [
    ...gates.flatMap(g => [-68, -19].map(offset => (g.at + offset) / total)),
    ...options.raceDay,
  ]
  if (options.gate != null) {
    const gate = gates[options.gate]
    if (!gate) throw Error('Missing race gate on ' + stage.name)
    options.fractions = options.metres.map(m => (gate.at + m) / total)
  }
  if (options.passages)
    options.fractions = stops.map((p) => (p.station - (p.nav ? 151 : Math.min(65, p.half * 0.74))) / total)
  if (options.relativeTo) {
    const stop = stops.find((p) => p.name === options.relativeTo)
    if (!stop) throw Error(options.relativeTo)
    options.fractions = options.metres.map((u) => (stop.station + u) / total)
  }
  const approach = solo ? 0 : approachPlan(key)?.previewM ?? (key === 'gt-peyrou' ? 58 : 75)
  const sight = solo ? total * 0.36 : sightStation(key, total)
  const offsets =
    options.offsets ??
    (options.minutes === 30
      ? [-245, -approach - 9, -31]
      : options.minutes === 45
        ? [-161, -approach * 0.88, -15]
        : undefined)
  const sights = options.fractions?.map((q) => q * total) ??
    offsets?.map((d) => Math.max(0, sight + d)) ?? [total * 0.19, total * 0.52, Math.max(0, sight - approach)]
  // The uncompressed finish approaches preserve metres. An early pass
  // is relative to the same landmark, or proportional if outside its sector.
  if (options.road)
    for (const ref of photos.filter((p) => p.stage === index)) {
      const s = ref.scaled ? total * ref.fraction : ref.passM != null ? sight + ref.passM - ref.toGo : total - ref.toGo
      if (s < 0 || s > total) throw Error('Station outside ride ' + ref.id)
      sights.push(s)
    }
  if (options.tour)
    for (const p of stops) {
      if (p.name === 'Col du Tourmalet') {
        sights.push(p.station - 48, p.station - 12)
        continue
      }
      if ((p.scene === 'pass' && p.build) || p.name === 'Magland') {
        sights.push(p.station - 78, p.station - (p.name === 'Le Salève' ? 45 : 25))
        continue
      }
      if (p.crossing) {
        sights.push(p.station - (p.crossing === 'caille' ? 165 : 121), p.station - (p.crossing === 'caille' ? 42 : 48))
        continue
      }
      if (p.name === 'Tour Eiffel') {
        sights.push(p.station - 330, p.station - 226)
        continue
      }
      const approach = p.nav ? 169 : Math.min(81, p.half - 12) + 23
      // Retain the same distance for the six passages that gained
      // bespoke geometry, so comparisons have a common camera station.
      const near = ['Morecambe Bay', 'Rhigos', 'Redon', 'Nevers · Loire', 'Col du Berthiand', 'Eauze']
      const close = ['Città di Castello', 'Sabina · Museo dell’Olivo', 'Madonna del Ghisallo'].includes(p.name)
        ? 27
        : p.giro && p.build && !['Piazza Venezia', 'Borgo Valsugana', 'Pacentro'].includes(p.name)
          ? 42
          : p.build && !near.includes(p.name)
            ? 55
            : 33
      sights.push(Math.max(0, p.station - approach), Math.max(0, p.station - (p.nav ? 139 : close)))
    }
  for (const d of options.remaining ?? []) sights.push(Math.max(0, total - d))
  const gpu = options.benchmark ? probeGpu() : null
  let audioProbe
  const world = createWorld(document.body, route, points, {
    endpoints: rideEndpoints(),
    debug: readW3dQuery(),
    onHud(hud) { audioProbe?.onHud(hud) },
    scenic: stage.style,
    openWorld,
    paused: true,
    gpuRenderer: gpu?.renderer,
    detail: gpu ? detailFor('auto', gpu) : options.high ? DETAIL_LEVELS.high : DETAIL_LEVELS.medium,
    startM: sights[0],
    light: options.light ?? 'midday',
    season: options.season ?? 'summer',
  })
  // The gallery can model each classification without changing race standings.
  if (options.jersey || options.raceLines) world.setRaceProps(() => ({
    moto: null, finishM: total, flammeRougeM: Math.max(0, total - 1000), lines: raceLines.filter(l => l.kind==='kom' || l.kind==='sprint').map(l => ({...l,atM:l.at})), podium: null,
    userJersey: options.jersey, jerseyPalette: jerseyPalette(stage.id),
    tt: stage.format === 'itt' && options.raceLines ? { checkpoints:gates.map((l,i)=>({n:i+1,atM:l.at})), car: null, countdown: null, rampM:0, waiting:[], waitingKits:[] } : null,
  }))
  // For a short film start a fresh bunch around the rider on the run-in,
  // then let the normal race engine handle attacks, drafting and positions.
  if (options.ride && options.bunch && stage.format !== 'itt') {
    const race = createRace({
      size: 12, difficulty: 'amateur', user: { ftpW: 280, weightKg: 70 },
      jerseyPalette: jerseyPalette(stage.id),
      course: { sprintsAt: gates.map(g => g.at) },
    }, points, index + 2027)
    for (const rider of race.data.riders) {
      rider.d += sights[0] + (rider.id === race.data.userId ? 0 : 4)
      rider.nextLine = race.data.lines.findIndex(l => l.at >= rider.d)
    }
    const pack = []
    world.setRacers((distance, dt) => {
      if (dt > 0) step(race, dt, options.watts ?? 280, distance)
      return racerPositions(race, 0, pack)
    })
  }
  const dev = world.dev()
  const frames = []
  try {
    if (options.benchmark) {
      // Keep time, simulation and WebGL on the browser's real clocks. Capture
      // one image before starting, never read pixels during the timed window.
      const { renderer } = dev
      const { warmMs, durationMs, gpuProfile, audio } = options.benchmark
      if (audio) {
        const { rideSound } = await import('./sound-probe.mjs')
        audioProbe = await rideSound(total, !solo, options.bunch && stage.format !== 'itt', options.watts ?? 445)
      }
      const profiler = gpuProfile ? await import('./ride-profile.mjs') : null
      const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))
      dev.seek(sights[0])
      for (let i = 0; i < (options.benchmark.settleFrames ?? 2); i++) await frame()
      const photo = renderer.domElement.toDataURL('image/png')
      const inventory = {}
      let root = dev.rider
      while (root.parent) root = root.parent
      root.traverse(m => {
        if (m.isInstancedMesh && ['summit-fans', 'summit-campers', 'walker', 'fan'].includes(m.name))
          inventory[m.name] = (inventory[m.name] ?? 0) + m.count
      })
      const sizes = new Set(), intervals = []
      world.setPower(options.watts ?? 445)
      world.setPaused(false)
      const initial = await frame()
      while ((await frame()) - initial < warmMs) { /* allow shader compilation */ }
      const startM = dev.at(), start = await frame()
      let last = start, calls = 0, triangles = 0, frameId = renderer.info.render.frame
      audioProbe?.begin()
      const finish = profiler?.profileRide(renderer, root)
      let profile, endM
      try {
        while (last - start < durationMs) {
          const now = await frame()
          if (renderer.info.render.frame === frameId) continue
          frameId = renderer.info.render.frame
          intervals.push(now - last)
          last = now
          calls += renderer.info.render.calls
          triangles += renderer.info.render.triangles
          sizes.add(renderer.domElement.width + 'x' + renderer.domElement.height)
        }
        endM = dev.at()
      } finally {
        if (finish) profile = await finish()
      }
      return { photo, inventory, intervals, sizes: [...sizes], name: stage.name, key, startM, endM, profile,
        ...(audioProbe && { audio: audioProbe.result() }),
        gpu: gpu.renderer, warmMs, durationMs, calls: Math.round(calls / intervals.length), triangles: Math.round(triangles / intervals.length) }
    }
    // Review continuous movement with the same corner speed caps, pedal
    // motion, camera damping and world update used during a live ride.
    if (options.ride) {
      world.setPower(options.watts ?? 280)
      world.setPaused(false)
      const end = sights.at(-1)
      let captured = 0
      while (dev.at() < end && captured < (options.frameLimit ?? Infinity)) {
        captured++
        await new Promise((resolve) => requestAnimationFrame(resolve))
        await window.recordFrame(dev.at(), dev.renderer.domElement.toDataURL('image/jpeg', 0.94))
      }
      return { total, name: stage.name, end: dev.at() }
    }
    for (const metres of sights) {
      dev.seek(metres)
      await new Promise((resolve) => requestAnimationFrame(resolve))
      // A clearly labelled overlook uses the same scene and elevation model.
      // All other samples use the unchanged chase camera and its normal lens.
      if (options.overlook || options.kitDetail) {
        const { camera, renderer, rider } = dev
        let scene = rider
        while (scene.parent) scene = scene.parent
        const origin = rider.getWorldPosition(camera.position.clone())
        if (options.kitDetail) {
          camera.zoom = 5
          camera.updateProjectionMatrix()
          camera.lookAt(origin.x, origin.y + 1.15, origin.z)
        } else {
          camera.position.copy(origin).add({ x: -133, y: 201, z: -40 })
          camera.lookAt(origin.x - 85, origin.y - 25, origin.z + 166)
        }
        camera.updateMatrixWorld()
        renderer.setRenderTarget(null)
        renderer.render(scene, camera)
      }
      const { domElement, info } = dev.renderer
      const roadside = {}
      if (options.crowds) {
        let scene = dev.rider
        while (scene.parent) scene = scene.parent
        scene.traverse((m) => {
          if (!['summit-fans', 'summit-campers', 'summit-runners', 'summit-flags', 'road-chalk'].includes(m.name)) return
          roadside[m.name] = (roadside[m.name] ?? 0) + (m.count ?? 1)
        })
      }
      frames.push({
        ...(options.crowds ? { roadside } : {}),
        metres,
        calls: info.render.calls,
        triangles: info.render.triangles,
        url: domElement.toDataURL('image/jpeg', 0.94),
      })
    }
    return { frames, ...(options.raceLines ? { raceLines, heights: stage.heights } : {}), jersey: options.jersey, total, sight, stops, name: stage.name, id: stage.id }
  } finally {
    audioProbe?.dispose()
    world.dispose()
  }
}
