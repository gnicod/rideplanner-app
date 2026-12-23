// Run from rideplanner with node e2e/scripts/ride-progress.mjs. Only the local Vite origin may reach the network.
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_AUTH0_DOMAIN: 'fake.invalid', VITE_AUTH0_CLIENT_ID: 'test', VITE_AUTH0_AUDIENCE: 'test',
  VITE_API_URL: '/mock/v1', VITE_LOCAL_ONLY: '0', VITE_SENTRY_DSN: '',
})
const server = await createServer({
  envFile: false, server: { host: '127.0.0.1', port: 5298, hmr: false },
  plugins: [{
    name: 'synthetic-ride-auth', enforce: 'pre',
    resolveId: id => id === '@auth0/auth0-react' ? '\0ride-test-auth' : null,
    load: id => id === '\0ride-test-auth' ? `
      export const Auth0Context = {}, initialContext = {}
      export const Auth0Provider = ({children}) => children
      const auth = { user: {sub:'test-owner',name:'Alex Martin'}, logout: ({logoutParams}) => location.assign(logoutParams.returnTo + '/signed-out'), isAuthenticated:true, isLoading:false, getAccessTokenSilently:async ()=>'synthetic' }
      export const useAuth0 = () => auth
    ` : null,
  }],
})
let browser
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  browser = await chromium.launch()
  const entries = { 'open-world': 'world-japan' }
  let revision = 1
  const errors = []
  for (const [width, world] of [[390, 'japan'], [1280, 'jura']]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, locale: 'en', serviceWorkers: 'block' })
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
      if (url.pathname === '/signed-out') return route.fulfill({ body: 'Logged out' })
      if (!url.pathname.startsWith('/mock/v1/')) return route.continue()
      const path = url.pathname.slice('/mock/v1'.length)
      if (path === '/rides/progress/progress') {
        assert.equal(req.headers().authorization, 'Bearer synthetic')
        if (req.method() === 'PUT') {
          const body = req.postDataJSON()
          assert.equal(body.revision, revision)
          assert.deepEqual(body.entries, { 'open-world': 'world-jura' })
          Object.assign(entries, body.entries)
          revision++
        }
        return route.fulfill({ json: { entries, revision } })
      }
      if (path === '/rides/progress/photos') return route.fulfill({ json: { entries: {}, revision: 0 } })
      return route.fulfill({ json: path === '/rides/recent' ? [] : {} })
    })
    await page.goto(origin + '/ride/#/worlds')
    const tile = id => page.locator('button[aria-pressed]').filter({ has: page.locator('img[src$="world-' + id + '.webp"]') })
    await tile(world).waitFor()
    assert.equal(await tile(world).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('header').getByRole('button', { name: /Log in/ }).count(), 0)
    if (width === 390) {
      const saved = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/rides/progress/progress'))
      await tile('jura').click()
      await saved
    }
    const header = page.locator('header')
    await header.getByRole('link', { name: 'Alex Martin' }).waitFor()
    const logout = header.getByRole('button', { name: 'Log out', exact: true })
    const box = await logout.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 850)
    await logout.click()
    await page.waitForURL(origin + '/signed-out')
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Restored and updated account progress across independent mobile and desktop sessions')
} finally {
  await browser?.close()
  await server.close()
}
