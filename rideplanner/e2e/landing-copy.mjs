// Run with node e2e/landing-copy.mjs. Intercept every request, including the
// three production hostnames, so synthetic data never leaves this context.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const home = 'https://rideplanner.app'
const plan = 'https://plan.rideplanner.app'
const ride = 'https://ride.rideplanner.app'
const browser = await chromium.launch()
try {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.route('**/*', async route => {
    const { pathname } = new URL(route.request().url())
    const file = {
      '/': 'landing/index.html',
      '/about/start/': 'landing/index.html',
      '/about/start/copy.js': 'public/about/start/copy.js',
      '/worlds/analytics.js': 'public/worlds/analytics.js',
      '/about/start/receive.html': 'public/about/start/receive.html',
    }[pathname]
    if (file) return route.fulfill({ path: fileURLToPath(new URL('../../hosted/site/' + file, import.meta.url)) })
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(plan + '/seed')
  await page.evaluate(() => localStorage.setItem('rideplanner:draft:v1', 'newer'))
  await page.goto(home + '/')
  const source = page.getByRole('link', { name: 'View source on GitHub' })
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await source.getAttribute('href'), 'https://github.com/gnicod/rideplanner-app')
    await source.click({ trial: true, timeout: 5000 })
  }
  await page.goto(home + '/about/start/#transfer')
  await page.evaluate(async () => {
    localStorage.setItem('rideplanner:draft:v1', 'older')
    localStorage.setItem('rideplanner:explored:v1:alps', '[[1,2,3]]')
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('@@auth0spajs@@test', 'excluded')
    localStorage.setItem('rideplanner:companion-session', 'excluded')
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('rideplanner-indoor', 2)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('devices', { keyPath: 'kind' }).add({ kind: 'trainer' })
        const store = req.result.createObjectStore('rides', { keyPath: 'id' })
        store.createIndex('routeKey', 'routeKey')
        for (const id of ['one', 'two']) store.add({ id, routeKey: 'alps' })
      }
      req.onsuccess = () => { req.result.close(); resolve() }
      req.onerror = () => reject(req.error)
    })
  })
  const copy = page.locator('#transfer button')
  for (const expected of ['Plan received 1 and Ride received 4. Existing entries skipped — 1', 'Plan received 0 and Ride received 0. Existing entries skipped — 6']) {
    await copy.click({ timeout: 5000 })
    await page.getByText(expected).waitFor({ timeout: 18000 })
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('rideplanner:draft:v1')), 'older')
  for (const host of [plan, ride]) {
    await page.goto(host + '/check')
    const values = await page.evaluate(() => ({ ...localStorage }))
    assert.deepEqual(values, host === plan
      ? { 'rideplanner:draft:v1': 'newer', theme: 'dark' }
      : { 'rideplanner:explored:v1:alps': '[[1,2,3]]', theme: 'dark' })
  }
  assert.deepEqual(await page.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('rideplanner-indoor', 2)
    req.onsuccess = () => {
      const tx = req.result.transaction(['devices', 'rides'])
      const devices = tx.objectStore('devices').count()
      const rides = tx.objectStore('rides').index('routeKey').count('alps')
      tx.oncomplete = () => resolve([devices.result, rides.result])
    }
  })), [0, 2])
  assert.deepEqual(errors, [])
  console.log('Device copy, conflicts, exclusions and retry passed')
} finally {
  await browser.close()
}
