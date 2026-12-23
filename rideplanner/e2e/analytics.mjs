// Run from rideplanner/ against a build configured as described in README.
// Fulfil every request locally, including cross-origin analytics.
import assert from 'node:assert/strict'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 480, height: 640 } })
  const events = []
  page.on('pageerror', error => console.error(error.message))
  const root = resolve('dist')
  await page.route('**/*', route => {
    const req = route.request()
    const { hostname, pathname } = new URL(req.url())
    if (hostname === 'stats.rideplanner.app' && pathname === '/api/send') {
      assert.equal(req.headers().referer, undefined)
      if (req.method() === 'POST') events.push(req.postDataJSON().payload)
      return route.fulfill({ json: {}, headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    if (hostname === 'rideplanner.app') {
      const file = pathname === '/' ? 'landing/index.html' : pathname === '/worlds' ? 'public/worlds/index.html' : 'public' + pathname
      return route.fulfill({ path: '../hosted/site/' + file }).catch(() => route.abort())
    }
    const path = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''))
    if (hostname !== 'ride.rideplanner.app' || !path.startsWith(root + sep)) return route.abort()
    return route.fulfill({ path }).catch(() => route.abort())
  })
  const waitForEvent = name => page.waitForResponse(response => {
    const req = response.request()
    return req.method() === 'POST' && req.postDataJSON().payload.name === name
  }, { timeout: 90000 })
  await page.addInitScript(() => {
    const data = Object.assign(new EventTarget(), { startNotifications: async () => data })
    const gatt = {
      connect: async () => gatt,
      getPrimaryService: async () => ({
        async getCharacteristic(id) {
          if (id !== 0x2ad2) throw Error('private-control-error')
          return data
        },
      }),
    }
    const trainer = Object.assign(new EventTarget(), {
      id: 'private-device-id', name: 'KICKR CORE Alice 123456', gatt,
    })
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => trainer } })
  })
  await page.goto('https://rideplanner.app/')
  await page.locator('a[href$="/route/world-norway-free"]').click()
  await page.getByRole('button', { name: 'Ride indoors', exact: true }).dispatchEvent('click', {}, { timeout: 90000 })
  const started = waitForEvent('ride_start')
  await page.getByRole('button', { name: 'Ride without a trainer' }).dispatchEvent('click', {}, { timeout: 90000 })
  await started
  await page.keyboard.press('Escape')
  await page.locator('a[href="#/rider"]').first().click()
  const viewed = waitForEvent('ride_view_devices')
  await page.locator('a[href="#/devices"]').first().click()
  await viewed
  const paired = waitForEvent('pair_connected')
  await page.getByRole('button', { name: 'Connect trainer', exact: true }).click()
  await paired
  const hardware = events.find(e => e.name === 'pair_connected').data
  assert.deepEqual([hardware.brand, hardware.model, hardware.kind, hardware.method],
    ['Wahoo', 'KICKR CORE', 'trainer', 'bluetooth'])
  assert.doesNotMatch(JSON.stringify(events), /private|alice|123456/i)
  await page.goto('https://rideplanner.app/worlds')
  const previewed = waitForEvent('world_preview')
  await page.locator('.grid a').first().click()
  await previewed
  const names = events.filter(e => e.name)
  console.log(names.map(e => e.name))
  assert.equal(new Set(names.map(e => e.website)).size, 1)
  for (const name of ['landing_open', 'ride_click', 'ride_open', 'ride_ready', 'ride_setup', 'ride_start', 'ride_exit', 'garage_open', 'ride_view_devices', 'catalogue_open', 'world_preview']) {
    assert.equal(names.filter(e => e.name === name).length, 1, name)
  }
  assert.equal(names.find(e => e.name === 'ride_start').data.mode, 'sim')
  assert.equal(names.find(e => e.name === 'ride_exit').data.outcome, 'early')
  assert(!JSON.stringify(events).includes('norway'))
} finally {
  await browser.close()
}
