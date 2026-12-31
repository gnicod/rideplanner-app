// Exercise the full React route and stored race. The rider-camera review
// mounts createWorld directly and can't detect a restarting stage effect.
import { chromium } from '../../e2e/node_modules/playwright/index.mjs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const [out, base = 'http://localhost:5173/ride/', ...selected] = process.argv.slice(2)
if (!out) throw Error('Provide a directory for the stage screenshots')
await mkdir(out, { recursive: true })
// A moving preview runs before an indoor session exists. Exercise the
// actual HUD-to-mixer path, including the stop when the rider pauses.
async function checkPreview(page) {
  const hint = page.getByTestId('world3d-sound-hint')
  await hint.tap()
  await hint.waitFor({ state: 'hidden' })
  await page.locator('[data-opening="false"][data-sound="on"]').waitFor({ state: 'attached' })
  const speed = page.getByRole('button', { name: '×16', exact: true })
  await speed.tap()
  // The keyboard shortcut is ignored while focus is on a power input.
  // Check movement separately so a stopped rider cannot pass as a silent crowd.
  await speed.press('Space')
  const tyres = page.locator('[data-sound-layers~="tyres"]')
  await tyres.waitFor({ state: 'attached', timeout: 15000 })
  const crowd = page.locator('[data-sound="on"][data-sound-layers~="crowd"]')
  await crowd.waitFor({ state: 'attached', timeout: 90000 })
  await page.waitForFunction(() => window.crowdChannels.has(1) && window.crowdChannels.has(2))
  await speed.press('Space')
  await tyres.waitFor({ state: 'detached' })
  await crowd.waitFor({ state: 'detached' })
  await page.locator('[data-sound="on"]').waitFor({ state: 'attached' })
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl'],
})
try {
  for (const id of selected.length ? selected : ['regions-2027', 'giro-2027']) {
    if (!['regions-2027', 'giro-2027'].includes(id)) throw Error('Unknown tour')
    const page = await browser.newPage({
      locale: 'fr-FR',
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1.5,
      viewport: { width: 393, height: 851 },
    })
    page.setDefaultTimeout(45000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => {
      for (const [k, v] of Object.entries({ time: 'morning', season: 'winter', weather: 'snow' }))
        localStorage.setItem('rideplanner:world3d-' + k, v)
    })
    await page.goto(new URL('#/tour/' + id + '?minutes=20', base).href, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Créer la course', exact: true }).click()
    await page.locator('a[href$="/stage/1"]').first().click()
    const loader = page.getByTestId('world3d-loader')
    async function checkRide(step, started) {
      await page.waitForURL(/\/stage\/1$/)
      await page.waitForFunction(
        () =>
          !document.querySelector('[data-testid="world3d-loader"]') &&
          Array.from(document.querySelectorAll('canvas')).some((c) => c.clientWidth > 310 && c.clientHeight > 350),
      )
      await page.getByText('Puissance', { exact: true }).first().waitFor({ state: 'visible' })
      if (await loader.isVisible()) throw Error('Loader reappeared')
      if (errors.length) throw Error(errors.join('\n'))
      console.log(id, 'stage 1', step, Date.now() - started, 'ms')
    }
    try {
      await checkRide('ready', Date.now())
      const saved = page.url()
      const start = Date.now()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await checkRide('reopened', start)
      if (page.url() !== saved) throw Error('Stage changed on reload')
      if (process.env.RIDE_AUDIO === '1') {
        await page.evaluate(() => {
          window.crowdChannels = new Set()
          const start = AudioBufferSourceNode.prototype.start
          AudioBufferSourceNode.prototype.start = function (...args) {
            const result = start.apply(this, args)
            // Exclude the short procedural wind and road noise loops.
            if (this.loop && this.buffer?.duration > 5 && this.context.state === 'running')
              window.crowdChannels.add(this.buffer.numberOfChannels)
            return result
          }
        })
        await checkPreview(page)
        if (errors.length) throw Error(errors.join('\n'))
        console.log(id, 'crowd audio played and paused')
      }
    } finally {
      await page.screenshot({ path: join(out, id + '.png') })
      await page.close()
    }
  }
} finally {
  await browser.close()
}
