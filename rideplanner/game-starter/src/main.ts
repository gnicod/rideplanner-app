// The plane game's page: the endpoints (the API through this dev server's proxy, Terrarium and OpenFreeMap direct, the
// static world files from the app's public folder), the seed from the URL, the game, its controls and its HUD.
//   ?at=oisans|nice   a named start (default: over Bourg d'Oisans toward the Alpe d'Huez bends)
//   ?lat=45.0556&lon=6.0306&heading=40&alt=500   the seed (each key overrides the named start's)
//   ?rings=8  ?light=midday|morning|golden|dusk|dawn  ?detail=low|medium|high|ultra|epic  ?invert=1  ?autopilot=1  ?w3dwarm=off
// window.__planeGame is the game, for the smoke and render scripts.

import { DETAIL_LEVELS, DETAIL_TIERS, OPENFREEMAP_TILEJSON, type DataEndpoints } from '@terrae/engine'
import { type WorldSeed } from '../flight'
import { Controls, el } from './controls'
import { PlaneGame, type GameSnapshot } from './game'
import { Hud } from './hud'
import { WorldLoader } from './loader'
import { LoadingScreen } from './loading-screen'

/** Off the Promenade des Anglais, heading up over Nice toward Mont Chauve: inside the self-hosted FR data */
export const NICE: WorldSeed = { lat: 43.69, lon: 7.255, heading: 350, altitude: 180 }
/** Over Bourg d'Oisans, 500 m up, toward the Alpe d'Huez bends */
export const OISANS: WorldSeed = { lat: 45.0556, lon: 6.0306, heading: 40, altitude: 500 }
const STARTS: Record<string, WorldSeed> = { oisans: OISANS, nice: NICE }

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => {
  const v = Number(q.get(k))
  return q.has(k) && Number.isFinite(v) ? v : d
}
const start = STARTS[q.get('at') ?? ''] ?? OISANS
const seed: WorldSeed = { lat: num('lat', start.lat), lon: num('lon', start.lon), heading: num('heading', start.heading), altitude: num('alt', start.altitude) }
const endpoints: DataEndpoints = {
  api: '/api/v1',
  terrarium: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  vectorTiles: OPENFREEMAP_TILEJSON,
  staticBase: '',
}
const LIGHTS = ['dawn', 'morning', 'midday', 'golden', 'dusk'] as const
const light = LIGHTS.find((l) => l === q.get('light')) ?? 'midday'
const detail = DETAIL_LEVELS[DETAIL_TIERS.find((t) => t === q.get('detail')) ?? 'medium']

const stage = document.getElementById('stage') as HTMLElement
const ui = document.getElementById('ui') as HTMLElement
const hud = new Hud(ui, 'Arrows / WASD fly (Up = nose down) · Shift / Ctrl or E / Q throttle · Space boost · R restart · P autopilot')
hud.loading(0, 0)
// GL1: the loading screen is up from the first frame and the plane is held until the world is loaded (loader.ts); ?load=off skips both
const gated = q.get('load') !== 'off'
const screen = gated ? new LoadingScreen(document.body, 'Preparing the flight', 'Building the world around you') : null

const game = await PlaneGame.start(stage, {
  seed,
  endpoints,
  rings: Math.max(1, Math.min(30, Math.round(num('rings', 8)))),
  world: {
    light,
    detail,
    season: 'summer',
    // A/B switches: ?w3dstream=off streams around the plane, not along its path (ST1); ?w3dwarm=off (or ?w3dperf=off)
    // turns the shader warm-up off (P1)
    ...(q.get('w3dstream') === 'off' || q.get('w3dwarm') === 'off' || q.get('w3dstatic') === 'off' || q.get('w3dgpu') === 'off' || q.get('w3dperf') === 'off'
      ? {
          debug: {
            ...(q.get('w3dstream') === 'off' ? { streamPredict: false } : {}),
            ...(q.get('w3dwarm') === 'off' || q.get('w3dperf') === 'off' ? { warmOff: true } : {}),
            ...(q.get('w3dstatic') === 'off' || q.get('w3dperf') === 'off' ? { staticOff: true } : {}),
            ...(q.get('w3dgpu') === 'off' || q.get('w3dperf') === 'off' ? { gpuOff: true } : {}),
          },
        }
      : {}),
    onLoad: (p) => hud.loading(p.done, p.total),
  },
})
game.autopilot = q.get('autopilot') === '1'
// The plane covers 55 to 175 m/s: the stream leads it by ~15 s, so cells to ~3 km ahead must stand before it goes
const loader = gated ? new WorldLoader(() => game.world, performance.now(), { aheadKm: [0, 0.5, 1, 2, 3] }) : null
if (loader) game.gate = () => loader.check(performance.now())
Object.assign(window, { __planeGame: game, __loader: loader })

const controls = new Controls(ui, game.plane.stick, { restart: () => game.restart(), autopilot: () => (game.autopilot = !game.autopilot) }, q.get('invert') === '1')
// Two buttons for touch: restart and autopilot
const buttons = el('div', 'position:absolute;right:12px;top:12px;display:flex;gap:8px')
for (const [label, act] of [['↺', () => game.restart()], ['AP', () => (game.autopilot = !game.autopilot)]] as const) {
  const b = el('button', 'width:44px;height:44px;border-radius:10px;border:1px solid rgba(255,255,255,.5);background:rgba(10,14,22,.45);color:#fff;font:700 16px system-ui')
  b.textContent = label
  b.addEventListener('click', act)
  buttons.append(b)
}
ui.append(buttons)

// Speed streaks: white dashes rushing out from the centre at the frame's edges while the plane is past full throttle
const streaks = el('canvas', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none') as HTMLCanvasElement
ui.prepend(streaks)
const sctx = streaks.getContext('2d')
const STREAKS = Array.from({ length: 70 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), v: 0.8 + Math.random() * 0.8 }))
const drawStreaks = (feel: number, dt: number) => {
  if (!sctx) return
  const w = streaks.clientWidth
  const h = streaks.clientHeight
  if (streaks.width !== w || streaks.height !== h) {
    streaks.width = w
    streaks.height = h
  }
  sctx.clearRect(0, 0, w, h)
  if (feel < 0.02) return
  const cx = w / 2
  const cy = h / 2
  const reach = Math.hypot(cx, cy)
  sctx.lineCap = 'round'
  for (const s of STREAKS) {
    s.r += s.v * dt * (0.6 + 1.8 * feel)
    if (s.r > 1) {
      s.r = 0.35 + Math.random() * 0.2
      s.a = Math.random() * Math.PI * 2
    }
    const r0 = s.r * reach
    const r1 = r0 + reach * (0.06 + 0.16 * feel)
    const ca = Math.cos(s.a)
    const sa = Math.sin(s.a)
    sctx.strokeStyle = `rgba(255,255,255,${(0.55 * feel * Math.min(1, (s.r - 0.35) * 4)).toFixed(3)})`
    sctx.lineWidth = 1 + 2 * feel
    sctx.beginPath()
    sctx.moveTo(cx + ca * r0, cy + sa * r0)
    sctx.lineTo(cx + ca * r1, cy + sa * r1)
    sctx.stroke()
  }
}

// Loading bars: one thin line per thing the world is loading (near terrain, map data, far view), top-left under the HUD.
// A row fades in while its part loads and out a second after it is done; the near row fills as the cells come in, the
// other two slide (they have no known end).
const bars = el('div', 'position:absolute;left:14px;top:150px;width:150px;pointer-events:none;font:600 10px system-ui;color:rgba(255,255,255,.85);text-shadow:0 1px 2px rgba(0,0,0,.6)')
ui.append(bars)
const barRow = (label: string) => {
  const row = el('div', 'margin-bottom:6px;opacity:0;transition:opacity .4s')
  const text = el('div', 'margin-bottom:2px')
  text.textContent = label
  const track = el('div', 'position:relative;height:3px;border-radius:2px;background:rgba(255,255,255,.18);overflow:hidden')
  const fill = el('div', 'position:absolute;left:0;top:0;bottom:0;width:0;border-radius:2px;background:rgba(255,255,255,.85);transition:width .3s')
  track.append(fill)
  row.append(text, track)
  bars.append(row)
  let idleAt = 0
  return {
    /** share 0..1, or NaN for a sliding bar with no known end; on = loading now */
    set(on: boolean, share: number, note: string, t: number) {
      if (on) idleAt = t
      row.style.opacity = on || t - idleAt < 1000 ? '1' : '0'
      text.textContent = note ? `${label} · ${note}` : label
      if (Number.isNaN(share)) {
        const x = ((t / 1400) % 1) * 130 - 30
        fill.style.transition = 'none'
        fill.style.width = '30%'
        fill.style.left = `${x}%`
      } else {
        fill.style.transition = 'width .3s'
        fill.style.left = '0'
        fill.style.width = `${Math.round((on ? share : 1) * 100)}%`
      }
    },
  }
}
const nearBar = barRow('Terrain')
const dataBar = barRow('Map data')
const farBar = barRow('Far view')
const showLoading = (t: number) => {
  const l = game.world?.loading()
  if (!l) return
  const total = l.cellsLive + l.cellsBuilding
  nearBar.set(l.cellsBuilding > 0, total ? l.cellsLive / total : 0, l.cellsBuilding > 0 ? `${l.cellsBuilding} cells` : '', t)
  dataBar.set(l.tilesPending > 0, Number.NaN, l.tilesPending > 0 ? `${l.tilesPending} tiles` : '', t)
  farBar.set(l.farBuilding, Number.NaN, l.horizon ? '' : 'horizon', t)
}

const snap = {} as GameSnapshot
let last = performance.now()
let hudAt = 0
let barsAt = 0
const frame = (t: number) => {
  const dt = Math.min(0.1, (t - last) / 1000)
  last = t
  if (!game.autopilot && !game.dive) controls.update(dt)
  drawStreaks(game.chase.speedFeel, dt)
  if (screen && loader) {
    // The gate is polled by the game's step once the engine is ready; before that the bar follows what the loader last saw
    if (game.phase === 'loading') {
      loader.check(t)
      screen.follow(loader)
    } else screen.hide()
  }
  if (game.phase !== 'loading' && t - hudAt > 100) {
    hudAt = t
    hud.show(game.snapshot(snap), game.autopilot)
  }
  if (t - barsAt > 60) {
    barsAt = t
    showLoading(t)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
