// Run after npm run build:static. Serve built files through Playwright with no real network.
import { chromium } from 'playwright'
import { resolve, sep } from 'node:path'
import { strict as assert } from 'node:assert'

const root = resolve(process.argv[2] ?? 'dist')
const origin = 'https://local.invalid'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' })
    const unexpected = new Set()
    const page = await context.newPage()
    page.on('pageerror', error => { console.error(error.message)
      unexpected.add(error.message) })
    page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 180)) })
    await context.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === 'https://tiles.openfreemap.org') {
        return route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
      }
      const path = resolve(root, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''))
      if (url.origin !== origin || !path.startsWith(root + sep) || route.request().method() !== 'GET' ||
        url.pathname.startsWith('/api/')) {
        unexpected.add(url.origin + url.pathname)
        return route.abort()
      }
      return route.fulfill({ path }).catch(() => route.abort())
    })
    for (const path of ['/', '/ride/#/worlds', '/ride/#/garage', '/ride/#/progress', '/ride/#/free']) {
      await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
      if (path === '/') {
        const button = name => page.getByRole('button', { name, exact: true })
        const id = name => page.getByTestId(name)
        if (width === 390) await page.locator('main button[title="Open menu"]').click()
        await button('Plan').waitFor()
        await button('Explore').click()
        await id('col-pins-row').waitFor()
        await button('My routes').click()
        const points = [0, 1, 2, 3].map(i =>
          `<trkpt lat="45.0${i}" lon="6.1"><ele>${700 + i * 30}</ele></trkpt>`).join('')
        await page.locator('input[accept=".fit,.gpx"][multiple]').first().setInputFiles({
          name: 'planner.gpx', mimeType: 'application/gpx+xml',
          buffer: Buffer.from(`<gpx version="1.1"><trk><name>Test</name><trkseg>${points}</trkseg></trk></gpx>`),
        })
        await button('Ride indoors').waitFor()
        await button('Export').waitFor()
        assert.equal(await id('route-distance').count(), 1)
        assert.equal(await id('route-gain').count(), 1)
        assert.equal(await id('check-card').count(), 0)
        if (width === 390) assert.equal(await id('elevation-profile').getAttribute('data-detent'), 'half')
        await page.getByRole('button', { name: /^Layers/ }).click()
        await page.getByRole('switch', { name: /Wind/i }).first().click()
        await id('wind-setup').getByRole('status').waitFor()
        await page.keyboard.press('Escape')
        await id('wind-setup').waitFor({ state: 'hidden' })
        await button('Export').click()
        await page.getByRole('menuitem', { name: /^FIT/i }).first().waitFor()
      }
      if (path.endsWith('worlds')) await page.locator('a[href*="world-"]').first().waitFor({ state: 'attached' })
      if (path.endsWith('garage')) await page.getByText('Back up completed rides').waitFor()
      if (path.endsWith('progress')) await page.locator('#history-title').waitFor()
      if (path.endsWith('free')) await page.getByText('Real roads need a connected account').waitFor()
      console.log(width, path, (await page.locator('body').innerText()).slice(0, 60).replace(/\s+/g, ' '))
    }
    if (width === 1280 && process.argv.includes('--worlds')) {
      const packs = new Set()
      page.on('request', request => {
        const name = new URL(request.url()).pathname.match(/\/terrae-(\w+)-[\w-]+\.bin$/)?.[1]
        if (name) packs.add(name)
      })
      for (const id of ['catalunya', 'norway']) {
        packs.clear()
        await page.goto(origin + '/ride/#/route/world-' + id + '-free')
        await page.getByTestId('world3d-canvas').waitFor({ timeout: 90000 })
        await page.getByText('Chase', { exact: true }).first().waitFor({ timeout: 90000 })
        const expected = id === 'catalunya' ? ['catalunya', 'common', 'landmarks'] : ['common', 'frontiers', 'landmarks']
        assert.deepEqual([...packs].sort(), expected)
        console.log(id, expected)
        await page.goto('about:blank')
      }
    }
    await context.close()
    assert.deepEqual([...unexpected], [])
  }
} finally {
  await browser.close()
}
