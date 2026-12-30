// Use a Vite server on localhost and the same GPU, window and settings for both revisions.
import { chromium } from '../../e2e/node_modules/playwright/index.mjs'
import { summarize } from '../ride-performance/metrics.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [, , out, origin = 'http://localhost:5173', ...stages] = process.argv
const approaches = [
  0.551, 0.356, 0.935, 0.678, 0.825, 0.856, 0.747, 0.161, 0.756, 0.649, 0.259, 0.798, 0.12, 0.868, 0.632, 0.534, 0.752,
  0.756, 0.656, 0.734, 0.645, 0.24, 0.161, 0.533, 0.536, 0.46, 0.565, 0.618, 0.675, 0.775, 0.694, 0.888, 0.315, 0.448,
  0.514, 0.454, 0.256, 0.36, 0.845, 0.421, 0.264, 0.549,
]
const selected = stages.length ? stages.map(Number) : approaches.map((_, i) => i)
const warmMs = Number(process.env.WARM_MS ?? 3000)
const durationMs = Number(process.env.SAMPLE_MS ?? 5000)
const minutes = Number(process.env.MINUTES ?? 20)
const restMs = Number(process.env.REST_MS ?? 0)
if (!out || ![20, 30, 45].includes(minutes) || selected.some(i => !Number.isInteger(i) || approaches[i] == null))
  throw Error('Use an output directory, 20, 30 or 45 minutes and stage indices from 0 to 41')
if (!(warmMs >= 0 && restMs >= 0 && durationMs > 0 && Number.isFinite(warmMs + durationMs + restMs)))
  throw Error('WARM_MS and REST_MS must be nonnegative and SAMPLE_MS must be positive')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl'],
})
try {
  let page
  for (const [j, index] of selected.entries()) {
    if (j && restMs) await new Promise(resolve => setTimeout(resolve, restMs))
    if (j % 7 === 0) {
      await page?.close()
      page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      page.on('pageerror', (e) => console.error(e.message))
      await page.goto(new URL('/tools/grand-tour-review/chase.html', origin).href)
      await page.waitForFunction(() => window.snap !== undefined, null, { timeout: 90000 })
    }
    const position = index === 3 && process.env.FLAT ? 0.46 : approaches[index]
    const { photo, intervals, ...info } = await page.evaluate(({ i, options }) => window.snap(i, options), {
      i: index,
      options: {
        benchmark: { warmMs, durationMs },
        ride: true,
        bunch: true,
        raceLines: true,
        watts: 445,
        fractions: [position],
        minutes,
        jersey: 'yellow',
        high: true,
      },
    })
    if (info.endM <= info.startM) throw Error('Stationary ride on ' + info.name)
    const result = { index, position, minutes, ...info, ...summarize(intervals) }
    const file = join(out, String(index).padStart(2, '0'))
    await writeFile(file + '.png', Buffer.from(photo.split(',')[1], 'base64'))
    await writeFile(file + '.json', JSON.stringify({ ...result, intervals }))
    console.log(index, info.name, result.fps, result.p95, info.triangles, info.sizes)
  }
} finally {
  await browser.close()
}
