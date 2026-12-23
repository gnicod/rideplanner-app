// Run from rideplanner with node e2e/scripts/ride-login.mjs
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_AUTH0_DOMAIN: 'fake.invalid', VITE_AUTH0_CLIENT_ID: 'test', VITE_AUTH0_AUDIENCE: 'test',
  VITE_API_URL: '/mock/v1', VITE_LOCAL_ONLY: '0',
})
const server = await createServer({ envFile: false, server: { host: '127.0.0.1', hmr: false } })
let browser
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  browser = await chromium.launch()
  for (const [width, path] of [[360, '/ride/'], [1280, '/ride/#/progress']]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, locale: 'en', serviceWorkers: 'block' })
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin === origin) return route.continue()
      if (url.hostname === 'fake.invalid' && url.pathname === '/authorize') return route.fulfill({ body: 'Login' })
      return route.abort()
    })
    await page.goto(origin + path)
    const login = page.locator('header').getByRole('button', { name: 'Log in', exact: true })
    await login.waitFor()
    await page.locator('header').getByText('Guest · Progress saved on this device').waitFor()
    assert.equal(await page.locator('header').getByRole('button', { name: 'Log out' }).count(), 0)
    const box = await login.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 800)
    await login.click()
    await page.waitForURL('https://fake.invalid/authorize**')
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
