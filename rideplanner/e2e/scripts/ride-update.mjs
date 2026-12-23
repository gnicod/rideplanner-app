// Run from rideplanner after build:static. Keep the actual built Ride and worker,
// serving three release stamps on one loopback origin with a long HTTP cache lifetime.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'

const root = resolve('dist')
const index = await readFile(resolve(root, 'ride/index.html'), 'utf8')
const sw = await readFile(resolve(root, 'ride/sw.js'), 'utf8')
const first = index.match(/data-ride-build="([a-f0-9]{20})"/)?.[1]
assert.ok(first && sw.includes(first))
const next = 'a'.repeat(20)
let release = first, unavailable = false, navigations = 0
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const shell = ['/ride/', '/ride/index.html', '/ride/intervals-callback'].includes(path)
  if (shell && unavailable) return res.writeHead(503).end('offline')
  const file = resolve(root, '.' + path)
  if (!file.startsWith(root + sep)) return res.writeHead(404).end()
  try {
    const body = shell ? index.replace(first, release) :
      path === '/ride/sw.js' ? sw.replace(first, release) : await readFile(file)
    const type = shell ? 'text/html' : path.endsWith('.js') ? 'application/javascript' :
      path.endsWith('.css') ? 'text/css' : path.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream'
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'max-age=3600' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ proxy: { server: 'http://127.0.0.1:1', bypass: '127.0.0.1' } })
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++ })
  const ready = async build => {
    await page.waitForFunction(id => document.documentElement.dataset.rideBuild === id, build)
    await page.getByTestId('ride-garage-link').waitFor()
    await page.waitForFunction(async id => navigator.serviceWorker.controller?.state === 'activated' &&
      (await caches.keys()).filter(k => k.startsWith('ride-shell-')).length === 1 &&
      !!(await caches.match('/ride/index.html', { cacheName: 'ride-shell-' + id })), build)
  }
  await page.goto(origin + '/ride/#/settings')
  await ready(first)
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).updateViaCache), 'none')
  await page.evaluate(() => localStorage.setItem('test-ride', 'preserve'))
  release = next
  const refreshed = page.waitForEvent('domcontentloaded')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await refreshed
  await ready(next)
  assert.equal(page.url(), origin + '/ride/#/settings')
  assert.equal(await page.evaluate(() => localStorage.getItem('test-ride')), 'preserve')
  assert.equal(navigations, 2)
  unavailable = true
  await page.reload({ waitUntil: 'domcontentloaded' })
  await ready(next)
  assert.equal((await page.goto(origin + '/ride/intervals-callback'))?.status(), 503)
  unavailable = false
  await context.setOffline(true)
  await page.goto(origin + '/ride/#/', { waitUntil: 'domcontentloaded' })
  await ready(next)
  const third = 'b'.repeat(20)
  release = third
  await context.setOffline(false)
  await ready(third)
  console.log('Ride release update, route and data retention, offline and 503 fallback, callback exclusion and reconnect passed')
} finally {
  await browser.close()
  server.close()
}
