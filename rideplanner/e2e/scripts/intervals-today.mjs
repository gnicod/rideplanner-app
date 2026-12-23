// Run from rideplanner with node e2e/scripts/intervals-today.mjs. Only the local Vite origin may reach the network.
import { strict as assert } from 'node:assert'
import { realpathSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_AUTH0_DOMAIN: 'fake.invalid', VITE_AUTH0_CLIENT_ID: 'test', VITE_AUTH0_AUDIENCE: 'test',
  VITE_API_URL: '/mock/v1', VITE_LOCAL_ONLY: '0', VITE_SENTRY_DSN: '',
})
const server = await createServer({
  envFile: false, cacheDir: 'dist/.vite-icu', server: { fs: { allow: [process.cwd(), realpathSync('node_modules')] }, host: '127.0.0.1', port: 5306, hmr: false },
  plugins: [{
    name: 'synthetic-ride-auth', enforce: 'pre',
    resolveId: id => id === '@auth0/auth0-react' ? '\0ride-test-auth' : null,
    load: id => id === '\0ride-test-auth' ? `
      export const Auth0Context = {}, initialContext = {}
      export const Auth0Provider = ({children}) => children
      const auth = { user: {sub:'test-owner'}, isAuthenticated:true, isLoading:false, getAccessTokenSilently:async ()=>'synthetic' }
      export const useAuth0 = () => auth
    ` : null,
  }],
})
let browser
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles', locale: 'en', serviceWorkers: 'block' })
  await page.clock.setFixedTime(new Date('2026-03-09T06:55:00Z'))
  const date = '2026-03-08'
  const { scheduledWorkout } = await server.ssrLoadModule('/backend/src/intervals/scheduled-workout.ts')
  const event = { id: 11, type: 'Ride', category: 'WORKOUT', start_date_local: date + 'T09:00:00', name: 'Morning climbs',
    workout_doc: { ftp: 240, steps: [{ duration: 300, _power: { value: 144 } }, { duration: 60, _power: { value: 250 } }] } }
  let scenario = 'planned'
  const errors = []
  let exchangeFailure = 0
  let exchanges = 0, disconnects = 0, connected = false
  page.setDefaultTimeout(45000)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === 'https://intervals.icu' && url.pathname === '/oauth/authorize') {
      return route.fulfill({ contentType: 'text/html', body: '<script>location.replace("' + origin +
        '/ride/intervals-callback?state=fixture&code=test")</script>' })
    }
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    if (!url.pathname.startsWith('/mock/v1/')) return route.continue()
    const path = url.pathname.slice('/mock/v1'.length)
    const respond = json => route.fulfill({ json })
    if (path === '/intervals/connection' && req.method() === 'DELETE') {
      disconnects++
      if (disconnects === 1) return route.fulfill({ status: 503 })
      connected = false
      return route.fulfill({ status: 204 })
    }
    if (path === '/intervals/status') return respond({ enabled: true, connected, athleteId: connected ? 'i123' : null, oauth: true, personal: true,
      oauthOrigin: scenario === 'alternate' ? 'https://ride.rideplanner.app' : origin })
    if (path === '/intervals/connect') return respond({ url: 'https://intervals.icu/oauth/authorize?state=fixture' })
    if (path === '/intervals/exchange') {
      if (exchangeFailure) return route.fulfill({ status: exchangeFailure, json: { message: 'never render provider content' } })
      exchanges++
      connected = true
      const { state, code } = req.postDataJSON()
      if (state !== 'fixture' || code !== 'test') errors.push('Invalid exchange')
      return respond({ enabled: true, connected: true, oauth: true, calendarRead: true, athleteId: 'i123' })
    }
    if (path.startsWith('/intervals/') && req.method() !== 'GET') errors.push(path)
    if (path === '/intervals/context') {
      if (scenario === 'library') return respond({ enabled: true, connected: false })
      if (url.searchParams.get('date') !== date || url.searchParams.get('planned') !== '1') errors.push(url.search)
      if (scenario === 'denied') return respond({ enabled: true, connected: true, rides: [], date })
      const scheduled = ['offline', 'empty'].includes(scenario) ? null : scheduledWorkout([scenario === 'metadata' ? { ...event, workout_doc: null } : event], date)
      return respond({ enabled: true, connected: true, rides: [], date, scheduled, calendarState: scenario === 'offline' ? 'offline' : 'ready' })
    }
    if (path.startsWith('/intervalai/')) errors.push(path)
    if (path === '/rides/plan') return respond({ plan: null })
    if (path === '/rides/recent' || path === '/rides' || path === '/routes') return respond([])
    return respond({ enabled: false, connected: false })
  })
  scenario = 'alternate'
  await page.goto(origin + '/ride/#/connections')
  const link = page.getByTestId('intervals-link')
  assert.equal(await link.getByText(/Open Ride to connect/).getAttribute('href'), 'https://ride.rideplanner.app/ride/#/connections')
  scenario = 'planned'
  await page.reload()
  assert.equal(await link.getByText(/privacy notice/).getAttribute('href'), '/privacy')
  assert.equal(await link.locator('input[name=apiKey],input[name=athleteId]').count(), 0)
  assert.equal(await link.getByRole('checkbox', { name: /Allow sending/ }).isChecked(), false)
  const read = link.getByRole('checkbox', { name: /Read today/ })
  assert.equal(await read.isChecked(), false)
  await read.check()
  const request = page.waitForRequest(req => req.url().includes('/intervals/connect?'))
  await link.getByRole('button').click()
  assert.equal(new URL((await request).url()).search, '?read=1')
  await link.getByText(/i123/).waitFor()
  assert.equal(exchanges, 1)
  assert.equal(page.url(), origin + '/ride/#/connections')
  const disconnect = link.getByRole('button', { name: 'Disconnect Intervals.icu' })
  await disconnect.waitFor()
  await page.reload()
  await disconnect.click()
  await link.getByRole('alert').waitFor()
  await disconnect.click()
  await link.getByRole('button', { name: 'Connect Intervals.icu' }).waitFor()
  assert.equal(disconnects, 2)
  assert.equal(await read.isChecked(), false)
  assert.equal(await link.getByRole('checkbox', { name: /Allow sending/ }).isChecked(), false)
  console.log('Intervals.icu settings, return, reload, failed disconnect and successful retry passed')
  await page.goto(origin + '/ride/intervals-callback?state=fixture&code=test')
  await link.getByRole('alert').waitFor()
  assert.equal(exchanges, 1, 'replayed callback must never be exchanged')
  for (const [status, message] of [[422, /wellness data/], [403, /rejected the authorization/], [400, /expired/]]) {
    exchangeFailure = status
    await link.getByRole('button', { name: 'Connect Intervals.icu' }).click()
    await link.getByRole('alert').filter({ hasText: message }).waitFor()
    assert.doesNotMatch(await link.innerText(), /never render provider content/)
    assert.equal(page.url(), origin + '/ride/#/connections')
  }
  exchangeFailure = 0
  await link.getByRole('button', { name: 'Connect Intervals.icu' }).click()
  await disconnect.waitFor()
  assert.equal(exchanges, 2)
  console.log('Missing scope, provider rejection, expired code and reconnection passed')
  const card = page.getByTestId('intervals-scheduled')
  await page.goto(origin + '/ride/#/')
  await card.getByText('Morning climbs').waitFor()
  assert.match(await card.innerText(), /Intervals\.icu/)
  assert.equal(await card.locator('polygon').count(), 2)
  await page.locator('a[href="#/coach"]').first().click()
  await page.getByTestId('weekly-plan').waitFor()
  await card.getByText('Morning climbs').waitFor()
  scenario = 'metadata'
  await page.reload()
  await card.getByText(/can’t be started/).waitFor()
  assert.equal(await card.getByRole('button').count(), 0)
  scenario = 'offline'
  await page.goto(origin + '/ride/#/')
  await page.getByText(/calendar unavailable/).waitFor()
  await page.getByTestId('today-start').waitFor()
  assert.equal(await card.count(), 0)
  for (scenario of ['empty', 'denied']) {
    const context = page.waitForResponse(res => res.url().includes('/intervals/context?'))
    await page.reload()
    await context
    await page.getByTestId('today-start').waitFor()
    assert.equal(await card.count(), 0)
  }
  scenario = 'library'
  await page.goto(origin + '/ride/#/workouts')
  await page.getByTestId('workout-library').locator('li').first().waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /intervalai/i)
  scenario = 'planned'
  await page.goto(origin + '/ride/?intervalai=callback#/')
  assert.equal(await page.getByText(/intervalai/i).count(), 0)
  await card.getByTestId('today-start').click()
  await page.getByTestId('coach-selected').getByText('Morning climbs').waitFor().catch(async error => {
    console.error(errors, await page.locator('body').innerText())
    throw error
  })
  await page.getByTestId('mode-erg').click()
  assert.deepEqual(errors, [])
  console.log('Ride Today, Coach, metadata, fallback, Get ready and ERG selection passed')
} finally {
  await browser?.close()
  await server.close()
}
