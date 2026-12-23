import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { roadsFetcher } from '@terrae/engine/core'
import type { WorldHandle } from '@terrae/engine/contracts'
import { browserTileFetcher } from '@terrae/engine/dem'
import { buildFreeRide } from '../src/lib/free-ride/free-ride'
import { OPENFREEMAP_STYLE_URL } from '../src/config/constants'

const areas: [string, number, number][] = [
  ['Stelvio · Hairpins', 10.502228, 46.541277],
  ['Stelvio · Pass', 10.461111, 46.531033],
  ['Alpe d’Huez · Village', 6.05817, 45.08224],
  ['Alpe d’Huez · Forest', 6.04486, 45.06876],
  ['Ventoux · Climb', 5.31537, 44.154666],
  ['Ventoux · Summit', 5.298033, 44.165253],
]
const el = (id: string) => document.getElementById(id)!
const select = (id: string) => el(id) as HTMLSelectElement
const place = select('place')
for (const [name] of areas) place.add(new Option(name))
const stage = el('world')
const status = el('status')
const progress = el('progress') as HTMLProgressElement
const api = location.origin + '/tiles/preview-trails'
const terrarium = location.origin + '/tiles/terrarium/{z}/{x}/{y}.png'
const roads = roadsFetcher(api)
const overviewZoom = () => Math.min(1.35, Math.max(0, Math.log2(window.innerWidth / 512)))
const explore = 'Drag to explore · Scroll to zoom'
const map = new maplibregl.Map({
  container: 'map', center: [8, 24], zoom: overviewZoom(), minZoom: 0, maxZoom: 18,
  hash: true, dragRotate: false, pitchWithRotate: false, doubleClickZoom: false,
  style: OPENFREEMAP_STYLE_URL,
  attributionControl: false,
})
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Elevation © Mapzen' }))
map.addControl(new maplibregl.NavigationControl({ showCompass: false }))
map.addControl(new maplibregl.ScaleControl())
const marker = new maplibregl.Marker({ color: '#f35f34' })
map.once('style.load', () => {
  map.addSource('relief', { type: 'raster-dem', tiles: [terrarium], tileSize: 256, encoding: 'terrarium', maxzoom: 13 })
  if (!pending) status.textContent = explore
})
map.on('error', () => {
  if (!map.getStyle()?.layers?.length) status.textContent = 'Map unavailable. Check your connection and reload.'
})
place.onchange = () => {
  const area = areas[place.selectedIndex - 1]
  marker.remove()
  status.textContent = explore
  if (area) map.jumpTo({ center: [area[1], area[2]], zoom: 14.6 })
  else map.jumpTo({ center: [8, 24], zoom: overviewZoom() })
}
map.on('movestart', event => {
  if (event.originalEvent && !pending) {
    place.selectedIndex = 0
    status.textContent = explore
  }
})
el('overview').onclick = () => {
  place.selectedIndex = 0
  place.dispatchEvent(new Event('change'))
}

let terrainOnly = false
function previewTerrain(message: string) {
  if (!map.getSource('relief')) return reset(message)
  progress.hidden = true
  terrainOnly = true
  map.setTerrain({ source: 'relief', exaggeration: 1 })
  map.dragRotate.enable()
  map.jumpTo({ center: marker.getLngLat(), pitch: 50, zoom: 12 })
  el('prompt').querySelector('strong')!.textContent = '3D terrain · No ride here'
  status.textContent = message
}

let world: WorldHandle | undefined
let pending: AbortController | undefined
let riding = false, drone = false
function reset(message: string) {
  if (terrainOnly) {
    terrainOnly = false
    map.setTerrain(null)
    map.dragRotate.disable()
    map.jumpTo({ pitch: 0, bearing: 0 })
  }
  progress.hidden = true
  stage.removeAttribute('aria-busy')
  pending?.abort()
  pending = undefined
  world?.dispose()
  world = undefined
  stage.replaceChildren()
  stage.hidden = el('back').hidden = el('controls').hidden = true
  el('places').hidden = el('prompt').hidden = el('centre').hidden = false
  document.querySelector('header')!.hidden = false
  el('prompt').querySelector('strong')!.textContent = 'Click anywhere to enter 3D'
  status.textContent = message
}

async function teleport(lng: number, lat: number, startM = 0) {
  if (pending) return
  lng = new maplibregl.LngLat(lng, lat).wrap().lng
  map.stop()
  const controller = pending = new AbortController()
  const { signal } = controller
  marker.setLngLat([lng, lat]).addTo(map)
  if (map.getZoom() < 12) map.jumpTo({ center: [lng, lat], zoom: 13 })
  el('places').hidden = el('centre').hidden = true
  document.querySelector('header')!.hidden = true
  el('back').hidden = false
  el('prompt').querySelector('strong')!.textContent = 'Building the ride'
  progress.hidden = false
  progress.removeAttribute('value')
  stage.setAttribute('aria-busy', 'true')
  status.textContent = 'Finding the nearest road…'
  const timeout = window.setTimeout(() => reset('Scenery took too long to load. Select the same point to retry.'), 150000)
  signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })
  try {
    const [ride, renderer, env] = await Promise.all([
      buildFreeRide({ lng, lat }, { lengthM: 3000, demZoom: 13, roads, dem: browserTileFetcher(terrarium), signal }),
      import('../packages/terrae-cycling/renderer'), import('@terrae/engine/environment'),
    ])
    if (signal.aborted) return
    if (!ride.ok) clearTimeout(timeout)
    if (!ride.ok) return previewTerrain({
      roads: 'Road data unavailable. Try again or explore the terrain.',
      heights: 'Elevation unavailable for this ride.',
      short: 'This road ends too soon. Try a longer road.',
      'no-road': 'No rideable road nearby. Drag to explore.',
    }[ride.reason])
    const start = ride.data.elevationData[0]
    marker.setLngLat([start.lng, start.lat])
    status.textContent = 'Loading terrain and scenery…'
    stage.hidden = false
    riding = drone = false
    el('ride').textContent = 'Ride'
    el('camera').textContent = 'Drone'
    select('light').selectedIndex = 0
    el('rain').setAttribute('aria-pressed', 'false')
    let rideReady = false
    const scene = renderer.buildWorldV2(stage, ride.data.elevationData, {
      endpoints: { api, terrarium, vectorTiles: location.origin + '/tiles/planet/live/{z}/{x}/{y}.pbf?scene=2', staticBase: '' },
      debug: { paintedRelief: true, introOff: true, hooks: true, blobs: 'off' },
      paused: true, light: 'morning', season: 'summer', detail: env.DETAIL_LEVELS.high, quality: 'auto',
      courseArches: false,
      routeSampleM: 1,
      startM: Math.max(0, Math.min(startM, ride.data.elevationData[ride.data.elevationData.length - 1].distance)),
      onHud(h) {
        if (signal.aborted) return
        el('metrics').textContent = Math.round(h.altitudeM) + ' m · ' + h.grade.toFixed(1) + '% · ' + Math.round(h.distanceM) + ' m ridden'
        if (h.finished) { riding = false; el('ride').textContent = 'Restart' }
      },
      onReady() { rideReady = true },
    })
    world = scene.handle
    world.setPower(230)
    scene.holdLoad(20)
    let stable = 0, localReadyAt = 0
    const poll = () => {
      if (signal.aborted) return
      const { core, shaders, horizon } = scene.loading()
      progress.max = core.total + 2
      progress.value = core.ready + Number(horizon)
      const lake = scene.nearLake()
      const missingLake = lake && !core.lakeMeshes
      if (core.missing) {
        reset('Map or elevation data is missing. Select this point again to reload.')
        return
      }
      const localReady = rideReady && core.ready === core.total && !missingLake && shaders === 0
      if (!localReady) localReadyAt = 0
      else if (!localReadyAt) localReadyAt = performance.now()
      // The distant ring can be unavailable outside elevation coverage.
      // Only that optional backdrop may finish after the ride opens.
      const ready = localReady && (horizon || performance.now() - localReadyAt > 12000)
      stable = ready ? stable + 1 : 0
      status.textContent = core.ready < core.total ? 'Building terrain and roads · ' + core.ready + ' / ' + core.total
        : missingLake ? 'Building lake and shoreline…'
        : !horizon && !ready ? 'Drawing the horizon…'
        : shaders ? 'Preparing lighting and water…' : 'Positioning camera…'
      if (stable === 1) {
        const camera = new URLSearchParams(location.search).get('camera')
        setDrone(camera === 'drone' || (camera !== 'chase' && lake))
      }
      // Allow the camera and fully built cells to draw behind the loading screen.
      if (stable >= 2) {
        clearTimeout(timeout)
        scene.holdLoad(0)
        stage.removeAttribute('aria-busy')
        progress.hidden = el('prompt').hidden = true
        el('controls').hidden = false
        return
      }
      window.setTimeout(poll, 200)
    }
    poll()
  } catch (error) {
    if (signal.aborted) return
    console.error(error)
    reset('Could not open this road. Try another point.')
  }
}
map.on('click', e => void teleport(e.lngLat.lng, e.lngLat.lat))
el('centre').onclick = () => void teleport(map.getCenter().lng, map.getCenter().lat)
el('back').onclick = () => reset('Choose another road to teleport.')
el('ride').onclick = () => {
  if (el('ride').textContent === 'Restart') world?.restart()
  riding = !riding
  world?.setPaused(!riding)
  el('ride').textContent = riding ? 'Pause' : 'Ride'
}
el('camera').onclick = () => setDrone(!drone)
function setDrone(enabled: boolean) {
  drone = enabled
  world?.setCamera(drone ? 'drone' : 'chase')
  el('camera').textContent = drone ? 'Chase' : 'Drone'
}
function setWeather() {
  world?.setWeather(el('rain').getAttribute('aria-pressed') === 'true' ? {
    sky: 'rain', cloud: .9, haze: .25, wet: true, precip: 'rain',
    night: select('light').value === 'Night', windKmh: 10, windFromDeg: 220,
  } : null)
}
el('rain').onclick = () => {
  const button = el('rain')
  button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'))
  setWeather()
}
select('light').onchange = () => {
  // V2 extends the shared V1 handle's daylight presets with night.
  const light = (['morning', 'midday', 'golden', 'dusk', 'night'] as const)[select('light').selectedIndex]
  world?.setLight(light as Parameters<WorldHandle['setLight']>[0])
  setWeather()
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && pending) reset('Choose another road to teleport.')
})
stage.onpointerdown = e => stage.setPointerCapture(e.pointerId)
stage.onpointermove = e => { if (stage.hasPointerCapture(e.pointerId)) world?.look(e.movementX, e.movementY) }
stage.onwheel = e => world?.lookZoom(Math.exp(-e.deltaY * .001))

// A shared ride link uses the URL's initial map centre, even if the user
// pans while the map style is loading. Do not auto-start on ordinary map links.
if (new URLSearchParams(location.search).has('ride') && location.hash) {
  const centre = map.getCenter()
  const metres = Number(new URLSearchParams(location.search).get('start'))
  void teleport(centre.lng, centre.lat, Number.isFinite(metres) ? metres : 0)
}
