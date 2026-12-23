// Run after build:static from rideplanner with node e2e/scripts/brand-icons.mjs
import assert from 'node:assert/strict'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root = resolve('dist')
const site = resolve('../hosted/site')
const home = 'https://rideplanner.app'
const plan = 'https://plan.rideplanner.app'
const ride = 'https://ride.rideplanner.app'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url())
    if (origin === 'https://tiles.openfreemap.org') return route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
    if (![home, plan, ride].includes(origin)) return route.abort()
    const landing = origin === home && (pathname === '/' || pathname === '/worlds' || pathname.startsWith('/landing/'))
    const base = landing ? site : root
    const pages = { '/': '/landing/index.html', '/worlds': '/public/worlds/index.html', '/planner/': '/index.html' }
    const file = (landing || pathname === '/planner/') ? pages[pathname] ?? pathname : pathname
    const path = resolve(base, '.' + file + (file.endsWith('/') ? 'index.html' : ''))
    if (!path.startsWith(base + sep)) return route.abort()
    return route.fulfill({ path }).catch(() => route.abort())
  })
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  await session.send('Page.enable')
  for (const [url, scope, icon] of [
    [home, null, '/landing/rideplanner.svg'],
    [home + '/worlds', null, '/landing/rideplanner.svg'],
    [plan, '/planner/', '/favicon.svg'],
    [home + '/planner/', '/planner/', '/favicon.svg'],
    [ride + '/ride/', '/ride/', '/ride/icon.svg'],
    [home + '/ride/', '/ride/', '/ride/icon.svg'],
    [ride + '/companion/', '/companion/', '/companion/icon.svg'],
    [home + '/companion/', '/companion/', '/companion/icon.svg'],
  ]) {
    if (scope === '/companion/') await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    assert.equal(await page.locator('link[rel=icon]:not([type="image/x-icon"])').getAttribute('href'), icon)
    if (scope) await page.locator('#root > *').first().waitFor({ state: 'attached' })
    if (scope !== '/companion/') {
      const mark = page.locator(`img[src="${icon}"]`).first()
      await mark.waitFor({ timeout: 15000 })
      assert.equal(await mark.evaluate(img => img.naturalWidth), 512)
    }
    const assets = [[icon, 512], [await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), 180]]
    if (scope) {
      const manifest = await session.send('Page.getAppManifest')
      assert.deepEqual(manifest.errors, [])
      const data = JSON.parse(manifest.data)
      assert.equal(data.scope, scope)
      assert.equal(data.start_url, scope)
      assert.equal(data.id, scope === '/planner/' ? '/' : scope)
      for (const [size, purpose] of [[192, 'any'], [512, 'any'], [512, 'maskable']]) {
        const item = data.icons.find(i => i.sizes === size + 'x' + size && (i.purpose ?? 'any') === purpose)
        assert.equal(item.type, 'image/png')
        assets.push([new URL(item.src, manifest.url).href, size])
      }
    }
    for (const [src, size] of assets) {
      const dimensions = await page.evaluate(async src => {
        const img = new Image()
        img.src = src
        await img.decode()
        return [img.naturalWidth, img.naturalHeight]
      }, src)
      assert.deepEqual(dimensions, [size, size], src)
    }
    console.log(page.url(), icon, 'OK')
  }
  await context.close()

  // Use a real local origin for worker registration and Chromium install checks.
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
  try {
    const origin = new URL(server.resolvedUrls.local[0]).origin
    for (const path of ['/planner/', '/ride/', '/companion/']) {
      const app = await browser.newPage()
      const cdp = await app.context().newCDPSession(app)
      await cdp.send('Page.enable')
      await app.goto(origin + path, { waitUntil: 'domcontentloaded' })
      await app.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active)
      const scope = await app.evaluate(async () => (await navigator.serviceWorker.ready).scope)
      assert.equal(scope, origin + (path === '/planner/' ? '/' : path))
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
      assert.deepEqual(installabilityErrors, [])
      await app.close()
      console.log(path, 'worker and install checks OK')
    }
  } finally {
    await server.close()
  }
} finally {
  await browser.close()
}
