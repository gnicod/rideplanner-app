// Use a Vite server on localhost and the same GPU, window and settings for both revisions.
import { chromium } from '../../e2e/node_modules/playwright/index.mjs'
import { readFileSync } from 'node:fs'
import { packageThrottles, displayedIntervals, summarize, verifyFullscreen } from '../ride-performance/metrics.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [, , out, origin = 'http://localhost:5173', ...stages] = process.argv
// GPU_PROFILE=1 node tools/grand-tour-review/benchmark.mjs /tmp/profile http://localhost:5173 19 39 34
// Leave GPU_PROFILE off for normal frame pacing. Timer queries affect scheduling.
const gpuProfile = process.env.GPU_PROFILE === '1'
const displayTrace = process.env.DISPLAY_TRACE === '1'
const thermalTrace = process.env.THERMAL_TRACE === '1'
if (thermalTrace && (!displayTrace || process.platform !== 'linux'))
  throw Error('THERMAL_TRACE=1 requires Linux and DISPLAY_TRACE=1')
const fullscreen = process.env.RIDE_FULLSCREEN === '1'
if (displayTrace && gpuProfile) throw Error('Run DISPLAY_TRACE and GPU_PROFILE separately')
const frameRate = process.env.FRAME_RATE
if (frameRate !== undefined && !['30', 'uncapped'].includes(frameRate)) throw Error('Use FRAME_RATE=30 or uncapped')
const audio = process.env.RIDE_AUDIO === '1'
const detail = process.env.DETAIL ?? 'auto'
const post = process.env.POST ?? 'auto'
const deviceScaleFactor = Number(process.env.DPR ?? 1)
const touch = process.env.TOUCH === '1'
if (fullscreen && (touch || deviceScaleFactor !== 1)) throw Error('Fullscreen requires a desktop and DPR=1')
const dimensions = /^(\d+)x(\d+)$/.exec(process.env.VIEWPORT ?? '1280x720')
if (!['auto', 'low', 'medium', 'high', 'ultra', 'epic'].includes(detail) || !['auto', 'full', 'light', 'off'].includes(post))
  throw Error('Unknown DETAIL or POST setting')
if (!dimensions || !+dimensions[1] || !+dimensions[2] || !(deviceScaleFactor > 0 && Number.isFinite(deviceScaleFactor)))
  throw Error('Use VIEWPORT=1280x720 and a positive DPR')
const viewport = { width: +dimensions[1], height: +dimensions[2] }
const approaches = [
  0.551, 0.356, 0.935, 0.678, 0.825, 0.856, 0.747, 0.161, 0.756, 0.649, 0.259, 0.798, 0.12, 0.868, 0.632, 0.534, 0.752,
  0.756, 0.656, 0.734, 0.645, 0.24, 0.161, 0.533, 0.536, 0.46, 0.565, 0.618, 0.675, 0.775, 0.694, 0.888, 0.315, 0.448,
  0.514, 0.454, 0.256, 0.36, 0.845, 0.421, 0.264, 0.549,
]
// Interleave dense racing, open worlds and one ordinary scenic course.
// Use the same camera, canvas, clock and GPU for all three types of ride.
const mixed = stages[0] === '--mixed'
if (mixed && gpuProfile && post === 'auto')
  throw Error('Select fixed effects such as POST=full for GPU profiling. Automatic resolution uses the GPU timer.')
const suite = [39, 'alps', 19, 'scenic-costa-brava', 41, 'outback', 3, 'japan', 34, 'norway', 6, 'tuscany']
const requested = mixed ? stages.slice(1) : stages
const selected = requested.length
  ? requested.map(id => mixed && /^[a-z][a-z0-9-]*$/.test(id) ? id : Number(id))
  : mixed ? suite : approaches.map((_, i) => i)
// A summit can be far from the stage's default benchmark location.
const start = process.env.START_FRACTION
const fraction = start === undefined ? undefined : Number(start)
if (start !== undefined && (selected.length !== 1 || !start.trim() || !(fraction >= 0 && fraction < 1)))
  throw Error('Use START_FRACTION in [0, 1) with a single route')
const warmMs = Number(process.env.WARM_MS ?? 3000)
const durationMs = Number(process.env.SAMPLE_MS ?? 5000)
const minutes = Number(process.env.MINUTES ?? 20)
const fieldSize = Number(process.env.FIELD_SIZE ?? 40)
// The race menu offers 10, 20 and 40. Twelve reproduces earlier films and benchmarks.
if (![10, 12, 20, 40].includes(fieldSize)) throw Error('Use FIELD_SIZE=10, 12, 20 or 40')
const restMs = Number(process.env.REST_MS ?? 0)
if (!out || ![20, 30, 45].includes(minutes) || selected.some(i => typeof i === 'number' && (!Number.isInteger(i) || approaches[i] == null)))
  throw Error('Use an output directory, 20, 30 or 45 minutes and stage indices from 0 to 41 or --mixed')
if (!(warmMs >= 0 && restMs >= 0 && durationMs > 0 && Number.isFinite(warmMs + durationMs + restMs)))
  throw Error('WARM_MS and REST_MS must be nonnegative and SAMPLE_MS must be positive')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  headless: !fullscreen,
  args: [
    ...(fullscreen && process.platform === 'linux' && process.env.WAYLAND_DISPLAY ? ['--ozone-platform=wayland'] : []),
    ...(audio ? ['--autoplay-policy=no-user-gesture-required'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl',
  ],
})
try {
  let page
  for (const [j, index] of selected.entries()) {
    if (j && restMs) await new Promise(resolve => setTimeout(resolve, restMs))
    if (j === 0 || (!mixed && j % 7 === 0)) {
      await page?.close()
      page = await browser.newPage(fullscreen ? { viewport: null } : { viewport, deviceScaleFactor, isMobile: touch, hasTouch: touch })
      page.on('pageerror', (e) => console.error(e.message))
      const url = new URL('/tools/grand-tour-review/chase.html', origin)
      if (mixed) url.searchParams.set('w3dintro', '0')
      await page.goto(url.href)
      await page.waitForFunction(() => window.snap !== undefined, null, { timeout: 90000 })
      if (fullscreen) await openFullscreen(page)
    }
    const race = typeof index === 'number'
    const position = fraction ?? (!race ? 0.36 : index === 3 && (mixed || process.env.FLAT) ? 0.46 : approaches[index])
    if (fullscreen) await page.evaluate(watchWindow)
    const finishTrace = displayTrace ? await traceDisplay(page) : null
    const thermal = thermalTrace ? samplePackage() : null
    const { photo, intervals, ...info } = await page.evaluate(({ i, options }) => window.snap(i, options), {
      i: index,
      options: {
        benchmark: { fieldSize, frameRate, displayTrace, detail, post, viewport, warmMs, durationMs, gpuProfile, audio, audit: process.env.ROADSIDE_AUDIT === '1', settleFrames: mixed ? 6 : 2 },
        ride: true,
        bunch: race,
        raceLines: race,
        watts: race ? 445 : 280,
        fractions: [position],
        minutes,
        jersey: 'yellow',
        high: true,
      },
    }).finally(() => thermal?.stop())
    if (finishTrace) {
      const events = await finishTrace()
      if (thermal) info.packageThrottles = packageThrottles(events, thermal.readings)
      const gaps = displayedIntervals(events)
      const summary = summarize(gaps)
      console.log(index, 'Chrome displayed', summary)
      info.display = { ...summary, intervals: gaps }
    }
    if (fullscreen) {
      const current = await page.evaluate(() => window.finishWindowSample())
      verifyFullscreen(current, viewport, info.sizes, info.outputSizes)
      info.presentation = { mode: 'fullscreen', ...current }
    } else info.presentation = { mode: 'headless' }
    if (info.endM <= info.startM) throw Error('Stationary ride on ' + info.name)
    if (info.field.size > 1 && (info.field.size !== fieldSize || !info.field.opponentsAtStart))
      throw Error('Unexpected race field on ' + info.name)
    console.log(info.name, 'field', info.field)
    if (info.pacing && !gpuProfile) {
      console.log(index, info.pacing.rate, 'draw starts', summarize(info.pacing.starts), 'submissions', summarize(info.pacing.submits))
    }
    const result = { index, position, minutes, ...info, ...(gpuProfile ? {} : summarize(intervals)) }
    const file = join(out, String(index).padStart(2, '0'))
    await writeFile(file + '.png', Buffer.from(photo.split(',')[1], 'base64'))
    await writeFile(file + '.json', JSON.stringify({ ...result, intervals }))
    if (gpuProfile) {
      const samples = info.profile.samples
      const median = f => samples.map(f).sort((a,b) => a-b)[Math.floor(samples.length/2)].toFixed(2)
      console.log(index, info.name, samples.length, 'frames · median GPU ms', median(r=>r.gpuMs),
        '· buffer updates', median(r=>r.uploads),
        '· KiB/frame', (samples.reduce((n, r) => n + r.uploadBytes, 0) / samples.length / 1024).toFixed(1),
        '· largest update (KiB)', (samples.reduce((n, r) => Math.max(n, r.largestUpload), 0) / 1024).toFixed(1),
        Object.keys(samples[0].passes).map(k=>[k,median(r=>r.passes[k]?.gpuMs ?? 0)]))
    } else console.log(index, info.name, result.fps, result.p95, info.triangles, info.sizes, info.outputSizes, info.graphics)
  }
} finally {
  await browser.close()
}

// A fixed Playwright viewport can be larger than the actual display
// surface. Let the OS size the window and reject scaled or tiled runs.
async function openFullscreen(page) {
  const session = await page.context().newCDPSession(page)
  try {
    const { windowId } = await session.send('Browser.getWindowForTarget')
    await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } })
  } finally {
    await session.detach()
  }
  await page.waitForFunction(() => matchMedia('(display-mode: fullscreen)').matches &&
    innerWidth === screen.width && innerHeight === screen.height, null, { timeout: 5000 })
  // Chrome can report the new dimensions before dispatching the resize
  // from setWindowBounds. Let that event clear before arming watchWindow.
  // Keep the full measurement, including scene loading, under the guard.
  const size = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return [innerWidth, innerHeight, devicePixelRatio]
  })
  if (size[0] !== viewport.width || size[1] !== viewport.height || size[2] !== 1)
    throw Error('Set VIEWPORT to the fullscreen size at DPR 1. Got ' + size.join(' × '))
}

function watchWindow() {
  const mode = matchMedia('(display-mode: fullscreen)')
  let changed = document.hidden || !mode.matches
  const invalidate = () => { changed = true }
  window.addEventListener('resize', invalidate)
  document.addEventListener('visibilitychange', invalidate)
  mode.addEventListener('change', invalidate)
  window.finishWindowSample = () => {
    window.removeEventListener('resize', invalidate)
    document.removeEventListener('visibilitychange', invalidate)
    mode.removeEventListener('change', invalidate)
    delete window.finishWindowSample
    return {
      width: innerWidth, height: innerHeight, screenWidth: screen.width, screenHeight: screen.height,
      dpr: devicePixelRatio, scale: visualViewport.scale,
      changed, visible: !document.hidden, fullscreen: mode.matches,
    }
  }
}

// Chrome's compositor can combine two completed game draws in one display
// update. Trace a single page in isolation and keep only the timing events.
async function traceDisplay(page) {
  const session = await page.context().newCDPSession(page)
  const events = []
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const { name, ts, ph, pid } of value) {
      if (name === 'Display::FrameDisplayed' || name === 'ride-sample-start' || name === 'ride-sample-end') {
        events.push({ name, ts, ph, pid })
      }
    }
  })
  await session.send('Tracing.start', {
    categories: 'viz,blink.user_timing',
    transferMode: 'ReportEvents',
    options: 'record-continuously',
  })
  return async () => {
    const complete = new Promise(resolve => session.once('Tracing.tracingComplete', resolve))
    await session.send('Tracing.end')
    const result = await complete
    await session.detach()
    if (result.dataLossOccurred) throw Error('Display trace overflowed. Shorten SAMPLE_MS.')
    return events
  }
}

// Sample from the driver process, never from the game loop. This is the
// CPU package that contains CPU 0. Other packages have separate counters.
function samplePackage() {
  const path = '/sys/devices/system/cpu/cpu0/thermal_throttle/package_throttle_count'
  const us = () => Number(process.hrtime.bigint() / 1000n)
  const readings = []
  function read() {
    const begin = us()
    const value = readFileSync(path, 'utf8').trim()
    readings.push({ begin, end: us(), count: value ? Number(value) : NaN })
  }
  read()
  let failure
  const timer = setInterval(() => {
    try { read() } catch (error) {
      // A CPU can go offline between reads. Surface the failure on
      // the benchmark promise so the browser still shuts down cleanly.
      failure = error
      clearInterval(timer)
    }
  }, 100)
  return {
    readings,
    stop() {
      clearInterval(timer)
      if (failure) throw failure
      read()
    },
  }
}
