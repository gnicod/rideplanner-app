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
      if (path === '/') await page.locator('#root button:visible').first().waitFor({ timeout: 60000 })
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
