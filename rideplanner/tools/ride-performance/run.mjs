import { reviewRoad, viewpoints } from './road-review.mjs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { frameDistance, auditElevations, summarize, evaluateRide } from './metrics.mjs'

const { chromium } = createRequire(new URL('../../e2e/package.json', import.meta.url))('playwright')
const routes = {
  tibidabo: { file: 'city-tibidabo.gpx', km: 0.402 },
  stelvio: { file: 'k-stelvio.gpx', km: 1.5 },
  ventoux: { file: 'ventoux-bedoin.gpx', km: 14.7 },
  alps: { course: 'world-alps-loop', km: 0.38 },
  australia: { course: 'world-outback-loop', km: 10.96 },
}
const defaultRoutes = Object.keys(routes)
Object.assign(routes, {
  // Start among the tall buildings and shore models, including a dark
  // snow scene with the moving lamp and aurora.
  lapland: { course: 'world-lapland-discovery', km: 3.14, light: 'night' },
  scotland: { course: 'world-scotland-discovery', km: 2.98 },
  sweden: { course: 'world-sweden-free', km: 1.41 },
  egypt: { course: 'world-egypt-free', km: 1.79 },
  jordan: { course: 'world-jordan-pass', km: 6.66 },
  rio: { course: 'world-rio-free', km: 1.59 },
  cape: { course: 'world-cape-free', km: 1.61 },
  nepal: { course: 'world-nepal-free', km: 1.61 },
  vietnam: { course: 'world-vietnam-free', km: 1.6 },
  greece: { course: 'world-greece-free', km: 1.59 },
  // Enter each high road just before the span, in the riding direction.
  glaciers: { course: 'world-alps-highroad', km: 3.415 },
  scala: { course: 'world-dolomites-highroad', km: 3.183, light: 'golden' },
  trestle: { course: 'world-rockies-highroad', km: 2.199 },
  cares: { course: 'world-asturias-highroad', km: 4.063 },
  condor: { course: 'world-peru-highroad', km: 2.207, light: 'golden' },
  kharka: { course: 'world-nepal-highroad', km: 1.095 },
  gypaete: { course: 'world-pyrenees-highroad', km: .479 },
  castello: { course: 'world-tuscany-loop', km: 6.837 },
  fjord: { course: 'world-norway-signature', km: 6.325 },
  cenote: { course: 'world-mexico-signature', km: 4.343, light: 'midday' },
  ice: { course: 'world-lapland-signature', km: 10.829, light: 'night', season: 'winter', weather: 'snow' },
  caldera: { course: 'world-iceland-signature', km: 5.481, light: 'golden' },
  rainwall: { course: 'world-scotland-signature', km: 9.424, weather: 'storm' },
  ramparts: { course: 'world-china-signature', km: 6.921, light: 'golden' },
  lanterns: { course: 'world-china-hidden', km: 3.04, light: 'night' },
  etrepigney: { file: 'world-etrepigney.gpx', km: .764 },
  galibier: { file: 'k-galibier.gpx', km: 12.45 },
  selva: { file: 'port-de-la-selva-harbour.gpx', km: 3.58 },
  stelvioPass: { file: 'k-stelvio.gpx', km: 23.51 },
})
routes.catalunya = { course: 'world-catalunya-corniche', km: .5 }
for (const id of 'jura dales canaries provence japan dolomites atlantic pyrenees cappadocia norway iceland tuscany rockies utah asturias china mexico peru bali patagonia newzealand'.split(' ')) {
  routes[id] = { course: 'world-' + id + '-loop', km: .5 }
}
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    review: { type: 'string' },
    motion: { type: 'boolean' },
    detail: { type: 'string', default: 'medium' },
    size: { type: 'string', default: '1280x720' },
    warm: { type: 'boolean' },
    light: { type: 'string', default: 'morning' },
    weather: { type: 'string', default: 'clear' },
    blobs: { type: 'string' },
    url: { type: 'string', default: 'http://localhost:5173' },
    seconds: { type: 'string', default: '90' },
    output: { type: 'string' },
    baseline: { type: 'string' },
    diagnostics: { type: 'boolean' },
    report: { type: 'boolean' },
    adaptive: { type: 'boolean' },
    full: { type: 'boolean' },
    headed: { type: 'boolean' },
    frames: { type: 'string' },
    all: { type: 'boolean' },
  },
})
if (values.full && values.adaptive) throw Error('Use either --full or --adaptive')
const quality = values.full || values.review ? 'full' : values.adaptive ? 'auto' : 'off'
const seconds = Number(values.seconds)
const [width, height] = values.size.split('x').map(Number)
if (!(width > 0 && height > 0)) throw new Error('Use --size WIDTHxHEIGHT')
if (!Number.isFinite(seconds) || seconds < 5) throw new Error('Use at least five seconds per route')
if (values.all && positionals.length) throw new Error('Use either --all or specific routes')
if (values.review) {
  if (values.all) throw Error('Use --review on real roads only')
  await mkdir(values.review, { recursive: true })
}
const names = values.review && !positionals.length ? Object.keys(viewpoints) : values.all ? Object.keys(routes) : positionals.length ? positionals : defaultRoutes
for (const name of names) if (!Object.hasOwn(values.review ? viewpoints : routes, name)) throw new Error('Unknown route ' + name)
const baseline = values.baseline ? JSON.parse(await readFile(values.baseline, 'utf8')) : null
const diagnostics = !!values.diagnostics
const url = new URL(values.url)
if (baseline && (baseline.seconds !== seconds || baseline.diagnostics !== diagnostics)) throw new Error('Match baseline duration and diagnostics mode')

async function openRide(page, route) {
  const params = new URLSearchParams({
    stats: '1', w3dmeasure: '1', w3dintro: '0', w3dlight: route.light ?? 'morning', w3dseason: route.season ?? 'summer', w3dweather: route.weather ?? 'clear',
    w3ddetail: values.detail, w3dq: quality, w3dautoprobe: 'off',
  })
  if (diagnostics || route.file || values.warm) params.set('w3ddev', '1')
  if (values.blobs) params.set('w3dblobs', values.blobs)
  if (values.review) {
    params.set('w3ddetail', 'high')
    params.set('w3dlight', values.light)
    params.set('w3dweather', values.weather)
    if (route.view) params.set('w3dview', route.view)
  }
  if (route.file) {
    params.set('ff', 'world3d,worldv2')
    params.set('w3dkm', String(route.km))
    await page.goto(new URL('/?' + params, url).href)
    const gpx = await readFile(process.env.RIDE_GPX_DIR ? join(process.env.RIDE_GPX_DIR, route.file) : new URL('../shots/' + route.file, import.meta.url), 'utf8')
    const transfer = await page.evaluateHandle(({ file, gpx }) => {
      const dt = new DataTransfer()
      dt.items.add(new File([gpx], file, { type: 'application/gpx+xml' }))
      return dt
    }, { file: route.file, gpx })
    const start = page.getByTestId('start-options').first()
    await start.dispatchEvent('dragover', { dataTransfer: transfer })
    await start.dispatchEvent('drop', { dataTransfer: transfer })
    await transfer.dispose()
    await page.getByTestId('check-card').waitFor()
    await page.evaluate(s => history.replaceState(null, '', location.pathname + '?' + s), params.toString())
    await page.getByTestId('world3d-button').first().evaluate(button => button.click())
    await page.locator('canvas[data-world="v2"]').first().waitFor({ timeout: 150000 })
  } else {
    params.set('w3dstartM', String(route.km * 1000))
    await page.goto(new URL('/ride/?' + params + '#/route/' + route.course, url).href)
  }
  if (values.review) return
  if (values.warm) {
    await page.waitForFunction(() => window.__world3dDev?.ready(), null, { timeout: 150000 })
    await page.evaluate(async () => {
      const dev = window.__world3dDev
      dev.play(0)
      await dev.settle(120000)
      await dev.frames(20)
      dev.resetFrameStats()
      dev.play(1, 200)
    })
  }
  await page.getByTestId('world3d-hide-hud').waitFor({ timeout: 150000 })
  const moving = () => {
    const speed = document.querySelector('[data-testid="world3d-speed"],[data-testid="indoor-speed"]')
    return Number.parseFloat(speed?.textContent ?? document.body.innerText.match(/([0-9.]+)\s*km\/h/)?.[1]) > 1
  }
  await page.waitForTimeout(2000)
  for (let i = 0; i < 3 && !await page.evaluate(moving); i++) {
    await page.keyboard.press('Space')
    await page.waitForTimeout(3500)
  }
  await page.waitForFunction(moving, null, { timeout: 10000 })
  return moving
}

async function measure({ duration, diagnostics }) {
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width - a.width)[0]
  if (!canvas) throw new Error('No ride canvas')
  const gl = canvas.getContext('webgl2')
  if (!gl) throw new Error('WebGL 2 unavailable')
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const gpu = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  const sizes = new Set()
  const intervals = []
  let previous, start, lastDraw, slowest = 0, slowestAt = 0, skippedRefreshes = 0
  // Only instrument this tab's ride context, after it has loaded. A link
  // can be cheap while a later request for its log blocks the main thread.
  const shaders = diagnostics ? { links: 0, slow: [] } : undefined
  const restore = []
  if (shaders) {
    for (const method of ['linkProgram', 'getProgramInfoLog', 'getShaderInfoLog', 'getProgramParameter', 'getUniformLocation']) {
      const original = gl[method]
      const own = Object.getOwnPropertyDescriptor(gl, method)
      restore.push(() => {
        if (own) Object.defineProperty(gl, method, own)
        else delete gl[method]
      })
      gl[method] = function (...args) {
        if (start == null) return original.apply(this, args)
        const at = performance.now()
        const value = original.apply(this, args)
        const ms = performance.now() - at
        if (method === 'linkProgram') shaders.links++
        if (ms > 8 && shaders.slow.length < 20) {
          shaders.slow.push({ method, atMs: Math.round(at - start), ms: +ms.toFixed(1) })
        }
        return value
      }
    }
  }
  await new Promise((resolve, reject) => {
    const frame = () => {
      const now = performance.now()
      const draw = canvas.dataset.rideFrame
      // On a paced ride an animation callback need not present a new picture.
      if (draw === undefined) return reject(new Error('Missing ride frame counter. Check the build and w3dmeasure flag.'))
      if (draw === lastDraw) {
        skippedRefreshes++
        if (now - previous > 5000) return reject(new Error('Ride stopped rendering'))
        requestAnimationFrame(frame)
        return
      }
      lastDraw = draw
      start ??= now
      if (previous != null) {
        const dt = now - previous
        intervals.push(dt)
        if (dt > slowest) {
          slowest = dt
          slowestAt = (previous - start) / 1000
        }
      }
      previous = now
      sizes.add(canvas.width + 'x' + canvas.height)
      if (now - start < duration * 1000) requestAnimationFrame(frame)
      else resolve()
    }
    requestAnimationFrame(frame)
  }).finally(() => restore.forEach(reset => reset()))
  const { loadHolds, enteredCold, roadBad, roadProbes, clearance, cellsLive, blobFalls, extrasClearanceWorst } = canvas.dataset
  return {
    triangles: window.__world3dDev?.stats().triangles,
    piece: canvas.dataset.pieceAt, pieceMs: Number(canvas.dataset.pieceMs || 0),
    weather: canvas.dataset.weather, shaders,
    gpu, sizes: [...sizes], intervals, skippedRefreshes, slowestAt: +slowestAt.toFixed(2),
    holds: Number(loadHolds ?? 0), cold: Number(enteredCold ?? 0),
    buildingsChecked: Number(canvas.dataset.bldChecked ?? 0), buildingsBad: Number(canvas.dataset.bldBad ?? 0),
    buildingExamples: canvas.dataset.bldExamples,
    roadBadAt: canvas.dataset.roadBadAt, clearanceWorst: canvas.dataset.clearanceWorst,
    roadBad: Number(roadBad ?? 0), clearance: Number(clearance ?? 0),
    roadProbes: Number(roadProbes ?? 0), cellsLive, blobFalls, extrasClearanceWorst,
  }
}

const report = {
  url: url.origin, seconds, diagnostics, warm: !!values.warm, headed: !!values.headed,
  detail: values.review ? 'high' : values.detail, quality, size: values.size, rides: {},
}
if (baseline && (baseline.quality !== quality || baseline.detail !== report.detail ||
    baseline.size !== report.size || baseline.headed !== report.headed)) {
  throw Error('Match baseline quality, detail, size and browser mode using reports from the same runner')
}
if (baseline && !!baseline.warm !== report.warm) throw Error('Match baseline warm-up settings')
let failed = false
async function cpuMHz() {
  if (process.platform !== 'linux') return null
  try {
    const kHz = await readFile('/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq', 'utf8')
    return Math.round(Number(kHz) / 1000)
  } catch {
    return null
  }
}

async function timedRide(page) {
  const clocks = []
  const timer = setInterval(async () => {
    const clock = await cpuMHz()
    if (clock) clocks.push(clock)
  }, 1000)
  try {
    const sample = await page.evaluate(measure, { duration: seconds, diagnostics })
    return { ...sample, cpuMHz: clocks.length ? { min: Math.min(...clocks), max: Math.max(...clocks) } : null }
  } finally {
    clearInterval(timer)
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chromium',
  headless: !values.headed,
  args: [
    '--use-gl=angle', '--use-angle=gl', '--enable-gpu',
    ...(values.headed && process.env.WAYLAND_DISPLAY ? ['--ozone-platform=wayland'] : []),
  ],
})
try {
  for (const name of names) {
    const page = await browser.newPage({ storageState: process.env.RIDE_STORAGE_STATE, serviceWorkers: 'block', viewport: { width, height } })
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    page.on('console', msg => {
      if (/Shader Error|VALIDATE_STATUS|GL_INVALID|Program Info Log/.test(msg.text())) errors.push(msg.text().slice(-300))
    })
    try {
      const route = values.review ? viewpoints[name] : routes[name]
      const opened = performance.now()
      const moving = await openRide(page, route)
      if (values.review) {
        report.rides[name] = await reviewRoad(page, name, values.review, values.motion, values.light)
        if (errors.length) throw Error(errors.join('\n'))
        continue
      }
      const loadMs = Math.round(performance.now() - opened)
      const holdsBefore = await page.evaluate(() => Number(document.querySelector('canvas[data-world=v2]')?.dataset.loadHolds || 0))
      const { intervals, ...state } = await timedRide(page)
      state.loadMs = loadMs
      state.startupHolds = holdsBefore
      if (values.warm) state.holds = Math.max(0, state.holds - holdsBefore)
      if (!await page.evaluate(moving)) throw new Error('Stationary rider at end of sample')
      if (/SwiftShader|llvmpipe|softpipe/i.test(state.gpu)) throw new Error('Software renderer ' + state.gpu)
      const row = { ...state, ...summarize(intervals) }
      if (route.file && !(Number(state.cellsLive) > 0)) throw new Error('No live World v2 cells')
      if (diagnostics && route.file) {
        const { samples, ...junctions } = await page.evaluate(() => {
          const dev = window.__worldV2Dev
          if (!dev?.junctionProbe) throw new Error('World v2 diagnostics unavailable')
          const { junctions, bad, worstStep, worst } = dev.junctionProbe(8)
          if (!junctions) throw new Error('Empty junction sample')
          const { points, above, floating, holes, worst: conflicts } = dev.roadProbeRider(150)
          const baked = dev.drawnRoadProbe?.(150)
          const rendered = baked && { points: baked.points, above: baked.above, floating: baked.floating, holes: baked.holes }
          const surface = { rendered, points, above, floating, holes, conflicts: conflicts.slice(0, 3) }
          return { junctions, bad, worstStep, worst, surface, samples: dev.overlayAt(100, 300) }
        })
        row.diagnostics = { ...junctions, elevation: auditElevations(samples) }
      }
      // Decode after timing. Coarse blocks tolerate wind and wheel animation.
      if (values.frames || baseline?.rides[name]?.signature) {
        const png = await page.screenshot()
        row.signature = await page.evaluate(async data => {
          const image = await createImageBitmap(new Blob([data], { type: 'image/png' }))
          const ctx = new OffscreenCanvas(16, 9).getContext('2d')
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(image, 0, 0, 16, 9)
          image.close()
          return [...ctx.getImageData(0, 0, 16, 9).data].filter((_, i) => i % 4 !== 3)
        }, new Uint8Array(png))
        if (baseline?.rides[name]?.signature) row.frameDelta = frameDistance(row.signature, baseline.rides[name].signature)
        if (values.frames) {
          await mkdir(values.frames, { recursive: true })
          await writeFile(values.frames + '/' + name + '.png', png)
        }
      }
      const reference = baseline?.rides[name]
      if (baseline && (!reference?.frames || reference.gpu !== row.gpu)) throw new Error('Missing comparable baseline for ' + name)
      row.issues = [...errors, ...evaluateRide(row, reference)]
      report.rides[name] = row
      console.log(name, row.fps, 'fps', row.p95, 'ms p95', row.max, 'ms max', row.stalls, 'over 100 ms', row.issues)
      if (errors.length || (!values.report && row.issues.length)) failed = true
    } catch (error) {
      report.rides[name] = { error: String(error), errors }
      console.error(name, String(error))
      failed = true
    } finally {
      await page.close()
      if (values.output) await writeFile(values.output, JSON.stringify(report, null, 2) + '\n')
    }
  }
} finally {
  await browser.close()
}
if (failed) process.exitCode = 1
