// Fixed 24 fps capture of the live chase camera. Use Vite with the e2e
// dependencies installed and ffmpeg on PATH, as documented in README.md.
import { chromium } from '../../e2e/node_modules/playwright/index.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

const [, , folder, origin = 'http://localhost:5173'] = process.argv
// The kit reel samples short, continuous race segments with all eight
// jersey colours. The default clips still run an entire landmark passage.
const kits = process.argv.includes('--jerseys')
const sprints = process.argv.includes('--sprints')
const climbs = process.argv.includes('--climbs')
const segments = climbs
  ? [
      [39, [.426, .441], [], '1.mp4', 'yellow'],
      [19, [.741, .759], [], '2.mp4', 'yellow'],
      [38, [.838, .853], [], '3.mp4', 'polka'],
      [17, [.766, .781], [], '4.mp4', 'polka'],
    ]
  : sprints
  ? [
      [3, 0, [-78, 16], '1.mp4', 'green'],
      [27, 0, [-52, 16], '2.mp4', 'yellow'],
      [30, 0, [-78, 16], '3.mp4', 'polka'],
      [41, 0, [-78, 16], '4.mp4', 'green'],
    ]
  : kits
  ? [
      [41, 'Tour Eiffel', [-276, -60], '1.mp4', 'yellow'],
      [30, 'Ponts de la Caille', [-128, 50], '2.mp4', 'green'],
      [38, 'Col du Tourmalet', [-47, 42], '3.mp4', 'polka'],
      [34, 'Cirque de Navacelles', [-190, 50], '4.mp4', 'white'],
      [7, 'Ponte Real Ferdinando', [-77, 45], '5.mp4', 'yellow'],
      [10, 'Città di Castello', [-48, 75], '6.mp4', 'green'],
      [15, 'Passo di Gavia', [-51, 42], '7.mp4', 'polka'],
      [17, 'Lago di Tenno', [-70, 56], '8.mp4', 'white'],
    ]
  : [
      [30, 'Ponts de la Caille', [-212, 124], 'Ponts-de-la-Caille.mp4', 'green'],
      [38, 'Col du Tourmalet', [-102, 44], 'Col-du-Tourmalet.mp4', 'polka'],
      [34, 'Cirque de Navacelles', [-312, 127], 'Navacelles-descent.mp4', 'white'],
      [41, 'Tour Eiffel', [-378, -8], 'Paris-Eiffel.mp4', 'yellow'],
      [7, 'Ponte Real Ferdinando', [-109, 32], 'Ponte-Real-Ferdinando.mp4', 'yellow'],
      [15, 'Passo di Gavia', [-87, 30], 'Passo-di-Gavia.mp4', 'polka'],
    ]
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [index, relativeTo, metres, filename, jersey] of segments) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const encoder = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-c:v',
        'mjpeg',
        '-framerate',
        '24',
        '-i',
        '-',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-threads',
        '3',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        join(folder, filename),
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    const closed = once(encoder, 'close')
    try {
      await page.exposeFunction('saveFrame', async (_m, url) => {
        const jpeg = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
        if (!encoder.stdin.write(jpeg)) await once(encoder.stdin, 'drain')
      })
      await page.goto(new URL('/tools/grand-tour-review/chase.html', origin).href)
      await page.waitForFunction(() => window.snap !== undefined)
      const result = await page.evaluate(
        async ({ index, relativeTo, metres, jersey, kits }) => {
          // Advance the clock only after the previous frame has been saved.
          // The physics and camera run continuously, without per-frame seeks.
          let time = performance.now(),
            num = 0
          const callbacks = new Map()
          window.requestAnimationFrame = (cb) => {
            callbacks.set(++num, cb)
            return num
          }
          window.cancelAnimationFrame = (id) => callbacks.delete(id)
          performance.now = () => time
          const tick = () => {
            const pending = Array.from(callbacks.values())
            callbacks.clear()
            time += 1000 / 24
            for (const cb of pending) cb(time)
          }
          let frames = 0
          window.recordFrame = async (m, url) => {
            if (++frames > 24 * 90) throw Error('Ride took longer than 90 seconds')
            await window.saveFrame(m, url)
            setTimeout(tick, 0)
          }
          const job = window.snap(index, {
            high: true,
            ride: true,
            watts: Array.isArray(relativeTo) ? 445 : typeof relativeTo === 'number' ? 510 : 318,
            ...(Array.isArray(relativeTo)
              ? { raceLines: true, fractions: relativeTo }
              : typeof relativeTo === 'number'
              ? { raceLines: true, gate: relativeTo, bunch: true }
              : { relativeTo }),
            metres,
            jersey,
            frameLimit: kits ? 120 : undefined,
          })
          tick()
          return await job
        },
        { index, relativeTo, metres, jersey, kits },
      )
      console.log(result)
    } finally {
      encoder.stdin.end()
      await page.close()
    }
    const [code] = await closed
    if (code !== 0) throw Error('Could not encode ' + filename)
  }
} finally {
  await browser.close()
}
