import { drawGaps } from '../ride-performance/metrics.mjs'
import { parisCircuit } from '../../packages/terrae-worlds/src/shared-scene/paris-circuit'
import { RIDE_THEME } from '../../src/components/world3d/ride-theme'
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
  const viewport = options.benchmark?.viewport
  document.body.style.width = viewport ? viewport.width + 'px' : options.high ? '1280px' : ''
  document.body.style.height = viewport ? viewport.height + 'px' : options.high ? '720px' : ''
  const solo = typeof index === 'string' && options.benchmark
  const region = solo && SCENIC_ROUTES.find(r => r.id === index)
  let openWorld, routeId
  if (solo && !region) {
    await prepareModels(index, false)
    const world = compiledWorld(index)
    // Some road networks, including Catalunya, have no generic loop.
    const routes = world.def.routes
    routeId = (routes.find(r => r.id === 'loop') ?? routes[0])?.id
    if (!routeId) throw new Error('No review route for ' + index)
    openWorld = { world, origin: routeOrigin(world, routeId) }
  }
  const stage = region ? { ...region, style: region.landscape }
    : openWorld ? { id: index, name: index, world: { id: index, route: routeId } }
    : stages(options.minutes ?? 20)[index]
  const points = scenicRoute(stage).elevationData
  const route = prepareRoute(points)
  const total = route.track.total
  const key = solo ? stage.id : stage.style.landmark
  const stops = solo ? [] : sequence(key, total, stage.style.parisCircuit ? parisCircuit(total) : undefined)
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
  const detail = gpu ? detailFor(options.benchmark.detail ?? 'auto', gpu) : options.high ? DETAIL_LEVELS.high : DETAIL_LEVELS.medium
  const post = options.benchmark?.post ?? 'auto'
  const effects = []
  // The display observer below can see only the latest draw in a refresh.
  // Keep the game clock too, so missed refreshes remain visible in both series.
  const rate = options.benchmark?.frameRate
  const starts = [], submits = [], skippedAt = []
  const presentationWait = [], startToCanvas = []
  let presentations = 0
  let measuring = false
  let audioProbe
  const setupStart = performance.now()
  const world = createWorld(document.body, route, points, {
    endpoints: rideEndpoints(),
    debug: readW3dQuery(),
    onHud(hud) { audioProbe?.onHud(hud) },
    // Race-stage previews have no moving field, including solo TT starts.
    raceRoad: () => !!stage.style?.landmark || !!options.raceLines,
    scenic: stage.style,
    theme: RIDE_THEME,
    openWorld,
    paused: true,
    gpuRenderer: gpu?.renderer,
    detail,
    quality: post,
    frameRate: rate ? () => rate : undefined,
    onRidePresent: (preparedAt, started) => {
      presentations++
      if (!measuring) return
      const now = performance.now()
      presentationWait.push(now - preparedAt)
      startToCanvas.push(now - started)
    },
    onRideSkip: rate ? now => {
      if (measuring) skippedAt.push(now)
    } : undefined,
    onRideDraw: rate ? started => {
      if (measuring) {
        starts.push(started)
        submits.push(performance.now())
      }
    } : undefined,
    onStats: gpu ? ({ quality }) => {
      if (effects.at(-1) !== quality) effects.push(quality)
    } : undefined,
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
  // Keep the twelve-rider film layout. Timed runs can use the full field.
  let fieldSize = 1
  // For a short film start a fresh bunch around the rider on the run-in,
  // then let the normal race engine handle attacks, drafting and positions.
  if (options.ride && options.bunch && stage.format !== 'itt') {
    const race = createRace({
      size: options.benchmark?.fieldSize ?? 12, difficulty: 'amateur', user: { ftpW: 280, weightKg: 70 },
      jerseyPalette: jerseyPalette(stage.id),
      course: { sprintsAt: gates.map(g => g.at) },
    }, points, index + 2027)
    // Put the last row one real wheel gap ahead. A fixed four metres
    // overlapped bib 9 with the player and hid the leader's jersey.
    fieldSize = race.data.riders.length
    const back = Math.min(...race.data.riders.map(r => r.d))
    for (const rider of race.data.riders) {
      rider.d = sights[0] + (rider.id === race.data.userId ? 0 : rider.d - back + race.rowM)
      rider.nextLine = race.data.lines.findIndex(l => l.at >= rider.d)
    }
    const pack = []
    world.setRacers((distance, dt) => {
      if (dt > 0) step(race, dt, options.watts ?? 280, distance)
      return racerPositions(race, 0, pack)
    })
  }
  const setupMs = performance.now() - setupStart
  const dev = world.dev()
  // The simulation and Three's frame counter can both advance after the
  // driver loses its context. Reject the entire ride even if it recovers.
  // Leave the timed loop free of GL queries and pixel readbacks.
  const canvas = dev.renderer.domElement
  let lost = false
  const onLoss = () => { lost = true }
  const checkGraphics = () => {
    if (lost || dev.renderer.getContext().isContextLost())
      throw new Error('WebGL context lost on ' + stage.name)
  }
  canvas.addEventListener('webglcontextlost', onLoss)
  const frames = []
  try {
    if (options.benchmark) {
      // Keep time, simulation and WebGL on the browser's real clocks. Capture
      // one image before starting, never read pixels during the timed window.
      const { renderer } = dev
      const { warmMs, durationMs, gpuProfile, audio } = options.benchmark
      const firstDraw = new Promise(resolve => {
        const check = () => {
          if (lost) resolve(null)
          else if (renderer.info.render.frame > 0) resolve(performance.now() - setupStart)
          else if (performance.now() - setupStart > 45000) resolve(null)
          else requestAnimationFrame(check)
        }
        requestAnimationFrame(check)
      })
      if (audio) {
        const { rideSound } = await import('./sound-probe.mjs')
        audioProbe = await rideSound(total, !solo, options.bunch && stage.format !== 'itt', options.watts ?? 445)
      }
      const profiler = gpuProfile ? await import('./ride-profile.mjs') : null
      const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))
      dev.seek(sights[0])
      const firstDrawMs = await firstDraw
      checkGraphics()
      if (firstDrawMs === null) throw new Error('No opening frame on ' + stage.name)
      for (let i = 1; i < (options.benchmark.settleFrames ?? 2); i++) await frame()
      checkGraphics()
      const photo = options.benchmark.skipPhoto ? null : renderer.domElement.toDataURL('image/png')
      const inventory = {}
      // Keep held objects separate so spectator totals remain comparable across builds.
      const held = { 'supporter-placards': 0, 'pass-cowbells': 0 }
      let railFans = 0, shadowSize = 0
      let root = dev.rider
      while (root.parent) root = root.parent
      root.traverse(m => {
        if (m.isDirectionalLight && m.castShadow) shadowSize = m.shadow.mapSize.x
        if (m.isInstancedMesh && ['summit-fans', 'summit-campers', 'walker', 'fan'].includes(m.name))
          inventory[m.name] = (inventory[m.name] ?? 0) + m.count
        // Gantries and the last straight mount with race props. Report
        // their original batches separately from the fixed route census.
        if (m.isInstancedMesh && m.name === 'race-supporters') railFans += m.count
        if (m.isInstancedMesh && Object.hasOwn(held, m.name)) held[m.name] += m.count
      })
      const roadside = options.benchmark.audit
        ? (await import('./roadside-audit.mjs')).roadsideAudit(root)
        : undefined
      const sizes = new Set(), outputSizes = new Set(), intervals = []
      world.setPower(options.watts ?? 445)
      world.setPaused(false)
      const initial = await frame()
      const warmup = []
      let previous = initial
      do {
        const now = await frame()
        warmup.push(now - previous)
        previous = now
      } while (previous - initial < warmMs)
      const startM = dev.at(), start = await frame()
      // Include the effect in force at the end of warmup and every subsequent change.
      if (effects.length > 1) effects.splice(0, effects.length - 1)
      let last = start, calls = 0, triangles = 0, frameId = presentations
      const opponents = () => Number(renderer.domElement.dataset.racers ?? 0)
      const opponentsAtStart = opponents()
      audioProbe?.begin()
      const finish = profiler?.profileRide(renderer, root)
      let profile, endM
      try {
        measuring = true
        if (options.benchmark.displayTrace) performance.mark('ride-sample-start')
        while (last - start < durationMs) {
          const now = await frame()
          if (lost) checkGraphics()
          if (presentations === frameId) continue
          frameId = presentations
          intervals.push(now - last)
          last = now
          calls += renderer.info.render.calls
          triangles += renderer.info.render.triangles
          sizes.add(dev.sceneSize())
          outputSizes.add(renderer.domElement.width + 'x' + renderer.domElement.height)
        }
        if (options.benchmark.displayTrace) performance.mark('ride-sample-end')
        measuring = false
        endM = dev.at()
      } finally {
        if (finish) profile = await finish()
      }
      checkGraphics()
      // Count the backing arrays after timing. Direction buckets only
      // grow during a ride, so this includes previous camera positions.
      // Exclude the source stands, shadow geometry and held props.
      const crowdBuffers = { directions: 0, slots: 0, bytes: 0 }
      root.traverse(m => {
        if (!m.isInstancedMesh || !m.material?.userData?.rigidParts || !m.instanceColor ||
            !m.parent?.isInstancedMesh || !m.parent.name.startsWith('Scenery · ')) return
        crowdBuffers.directions++
        crowdBuffers.slots += m.instanceMatrix.count
        crowdBuffers.bytes += m.instanceMatrix.array.byteLength + m.instanceColor.array.byteLength
      })
      const gaps = times => times.slice(1).map((t, i) => t - times[i])
      const pacing = rate ? {
        rate, starts: gaps(starts), submits: gaps(submits),
        presentationWait, startToCanvas,
        ...drawGaps(starts, submits, skippedAt),
      } : undefined
      return { photo, pacing, inventory, held, railFans, crowdBuffers, roadside, intervals, sizes: [...sizes], outputSizes: [...outputSizes], name: stage.name, key, startM, endM, profile,
        field: { size: fieldSize, opponentsAtStart, opponentsAtEnd: opponents() },
        startup: { setupMs, firstDrawMs, warmup },
        graphics: {
          theme: renderer.domElement.dataset.theme,
          requested: options.benchmark.detail ?? 'auto', tier: detail.tier, post, effects,
          viewport: [document.body.clientWidth, document.body.clientHeight], dpr: devicePixelRatio,
          touch: navigator.maxTouchPoints > 0, shadowSize,
          canvasDepth: renderer.getContext().getContextAttributes()?.depth,
        },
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
        checkGraphics()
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
      checkGraphics()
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
    canvas.removeEventListener('webglcontextlost', onLoss)
    audioProbe?.dispose()
    world.dispose()
  }
}
