// Run from rideplanner with node e2e/scripts/strava.mjs. Only the local Vite origin may reach the network.
import { strict as assert } from 'node:assert'
import { realpathSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_AUTH0_DOMAIN: 'fake.invalid', VITE_AUTH0_CLIENT_ID: 'test', VITE_AUTH0_AUDIENCE: 'test',
  VITE_API_URL: '/mock/v1', VITE_LOCAL_ONLY: '0', VITE_SENTRY_DSN: '',
})
const server = await createServer({
  envFile: false, cacheDir: 'dist/.vite-strava', server: { fs: { allow: [process.cwd(), realpathSync('node_modules')] }, host: '127.0.0.1', port: 5298, hmr: false },
  plugins: [{
    name: 'synthetic-ride-auth', enforce: 'pre',
    resolveId: id => id === '@auth0/auth0-react' ? '\0ride-test-auth' : null,
    load: id => id === '\0ride-test-auth' ? `
      export const Auth0Context = {}, initialContext = {}
      export const Auth0Provider = ({children}) => children
      const auth = { user: {sub:'test-owner'}, isAuthenticated:true, isLoading:false, getAccessTokenSilently:async ()=>'synthetic' }
      const guest = { isAuthenticated:false, isLoading:false }
      export const useAuth0 = () => location.search === '?guest' ? guest : auth
    ` : null,
  }],
})
let browser
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'en', serviceWorkers: 'block' })
  const now = Date.now() - 60000
  const rideId = 'ride-' + now + '-abcde'
  const credit = 'Recorded with RidePlanner · https://rideplanner.app'
  const ride = { description: credit, rideId, startedAt: new Date(now).toISOString(), movingS: 45 }
  const past = now - 8 * 86400000
  const older = { description: 'Endurance\n\n' + credit, rideId: 'ride-' + past + '-past', startedAt: new Date(past).toISOString(), title: 'Côte · 4 × 6 min', movingS: 1800, elapsedS: 3000, distanceM: 8400, gaps: [[900, 2100]] }
  let historical = false, offline = false, statusError = false
  let connected = false, uploads = 0, exchanges = 0, saved = false, complete = false, denied = true
  let failDisconnect = true
  let settings = true, enabled = false, accountExchanges = 0, disconnects = 0
  let releaseStatus
  const loading = new Promise(resolve => { releaseStatus = resolve })
  const errors = []
  page.on('pageerror', e => errors.push(e.name))
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === 'https://www.strava.com' && url.pathname === '/oauth/authorize') {
      const query = denied ? 'error=access_denied' : 'code=test&scope=read,activity:write'
      return route.fulfill({ contentType: 'text/html', body: '<script>location.replace("' + origin +
        '/ride/strava-callback?state=test&' + query + '")</script>' })
    }
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    if (!url.pathname.startsWith('/mock/v1/')) return route.continue()
    const path = url.pathname.slice('/mock/v1'.length)
    const respond = json => route.fulfill({ json })
    if (path === '/rides' && req.method() === 'POST') {
      const data = req.postDataJSON()
      saved = data.clientId === rideId && data.finishedTrainer === true && !data.track.bpm
      return respond({ id: 'account-ride' })
    }
    if (historical && path === '/intervals/history') return respond({
      connected: true, date: url.searchParams.get('date'), activitiesAvailable: true, wellnessAvailable: true, days: [],
      rides: [{ id: 'remote', startedAt: older.startedAt, movingS: 3600, distanceM: 30000, load: 55 }],
    })
    if ((offline && path === '/rides/recent') || (statusError && path === '/strava/status')) return route.fulfill({ status: 503 })
    if (historical && path === '/rides/recent') return respond([
      { ...older, clientId: 'ride-' + past + '-legacy', distanceM: 8400, best: [200] },
      { ...older, clientId: older.rideId, best: [200], distanceM: 8400, finishedTrainer: false, legacyPower: 'measured' },
      { ...older, clientId: 'ride-' + past + '-sim', distanceM: 500, finishedTrainer: false },
    ])
    if (path === '/rides/recent') return respond([{ ...ride, clientId: rideId, distanceM: 320, finishedTrainer: true }])
    if (path === '/rides' || path === '/routes') return respond([])
    if (!path.startsWith('/strava/')) return respond({ enabled: false })
    if (new URL(page.url()).search === '?guest') errors.push('guest account request')
    if (settings) {
      if (path === '/strava/status') {
        await loading
        return respond({ enabled, connected })
      }
      if (path === '/strava/connection' && req.method() === 'POST' && !req.postData()) {
        return respond({ url: 'https://www.strava.com/oauth/authorize?state=test&scope=activity:write&redirect_uri=' + encodeURIComponent(origin + '/ride/strava-callback') })
      }
      if (path === '/strava/connection/exchange' && req.method() === 'POST') {
        if ('rideId' in req.postDataJSON()) errors.push('unexpected ride')
        accountExchanges++
        connected = true
        return respond({ enabled, connected })
      }
      if (path === '/strava/connection' && req.method() === 'DELETE') {
        if (failDisconnect) {
          failDisconnect = false
          return route.fulfill({ status: 503 })
        }
        disconnects++
        connected = false
        return route.fulfill({ status: 204 })
      }
      errors.push('unexpected Settings operation')
      return route.abort()
    }
    if (!saved) errors.push('Strava before save')
    if (path === '/strava/status') return respond({ enabled: true, connected })
    if (path === '/strava/connect') return respond({ url: 'https://www.strava.com/oauth/authorize?state=test&scope=activity:write&redirect_uri=' + encodeURIComponent(origin + '/ride/strava-callback') })
    if (path === '/strava/exchange') {
      exchanges++
      connected = req.postDataJSON().rideId === (historical ? older.rideId : rideId)
      return respond({ enabled: true, connected })
    }
    if (historical && (path === '/strava/uploads' || path === '/strava/uploads/' + older.rideId)) {
      if (req.method() === 'POST') {
        if (!connected || JSON.stringify(req.postDataJSON()) !== JSON.stringify({ rideId: older.rideId, previewedDescription: older.description })) errors.push('wrong historical ride')
        uploads++
        complete = true
      }
      return respond({ ...older, phase: complete ? 'done' : 'ready', activityId: complete ? '456' : null })
    }
    if (path === '/strava/uploads') {
      if (!connected || JSON.stringify(req.postDataJSON()) !== JSON.stringify({ rideId, previewedDescription: credit })) errors.push('unexpected upload')
      uploads++
      return respond({ ...ride, phase: 'processing', activityId: null })
    }
    if (path === '/strava/uploads/' + rideId) {
      return respond({ ...ride, phase: complete ? 'done' : uploads ? 'processing' : 'ready', activityId: complete ? '987' : null })
    }
    errors.push('unknown endpoint')
    return route.abort()
  })
  await page.goto(origin + '/ride/?guest#/connections')
  await page.locator('a[href="#/profile"]').first().waitFor()
  const card = page.getByTestId('strava-link')
  assert.equal(await card.count(), 0)
  await page.goto(origin + '/ride/')
  await page.getByTestId('ride-garage-link').click()
  await page.locator('a[href="#/connections"]').filter({ hasText: 'Strava' }).click()
  await card.getByRole('status').getByText(/Checking Strava/i).waitFor()
  releaseStatus()
  await card.getByText(/unavailable/i).waitFor()
  enabled = true
  await card.getByRole('button', {name:'Check status'}).click()
  const accountConnect = card.getByRole('button', {name:'Connect with Strava'})
  await accountConnect.waitFor()
  const img = accountConnect.locator('img')
  await img.evaluate(image => image.decode())
  assert.equal((await img.boundingBox()).height, 48)
  await accountConnect.focus()
  await page.keyboard.press('Enter')
  await card.getByRole('alert').waitFor()
  assert.equal(page.url(), origin + '/ride/#/connections')
  assert.equal(accountExchanges, 0)
  denied = false
  await accountConnect.click()
  const disconnect = card.getByRole('button', {name:'Disconnect Strava'})
  await disconnect.waitFor()
  assert.equal(page.url(), origin + '/ride/#/connections')
  await page.reload()
  await disconnect.waitFor()
  assert.equal(await accountConnect.count(), 0)
  assert.equal(accountExchanges, 1)
  await disconnect.click()
  await card.getByRole('alert').waitFor()
  await disconnect.click()
  await accountConnect.waitFor()
  assert.equal(disconnects, 1)
  assert.equal(uploads, 0)
  assert.equal(saved, false)
  assert.deepEqual(errors, [])
  console.log('Ride settings mobile: guest, loading, disabled, retry, deny, connect, reload and disconnect without a ride passed')
  settings = false
  denied = true
  await page.goto(origin + '/ride/#/worlds')
  await page.getByTestId('ride-scroll').waitFor()
  await page.evaluate(async ({ now, rideId }) => {
    const { scenicRoute, SCENIC_ROUTES } = await import('/src/ride/scenic-routes.ts')
    const { routeKey } = await import('/src/lib/indoor/recorder.ts')
    const { saveRide } = await import('/src/lib/indoor/ride-store.ts')
    const samples = Array.from({ length: 46 }, (_, i) => ({
      ts: now + i * 1000, mt: i, dist: i * 7, w: 200, speed: 7, lat: 42, lon: 3, ele: 15, bpm: 130,
    }))
    await saveRide({ id: rideId, owner: 'test-owner', status: 'active', trainer: true, samples,
      startedAt: now, updatedAt: now + 45000, routeKey: routeKey(scenicRoute(SCENIC_ROUTES[0]).elevationData), difficulty: 1, erg: false })
    location.hash = '#/route/scenic-costa-brava'
  }, { now, rideId })
  // Stop drawing the 3D scene once the checkpoint is visible on software WebGL.
  await page.getByTestId('indoor-resume').getByRole('button').first().evaluate(button => {
    window.requestAnimationFrame = () => 0
    button.click()
  }, undefined, { timeout: 90000 })
  const connect = page.getByRole('button', { name: 'Connect with Strava', exact: true })
  await connect.click({ timeout: 90000 })
  await page.getByTestId('strava-landing').getByRole('alert').waitFor()
  assert.equal(exchanges, 0)
  denied = false
  await connect.click()
  const send = page.getByRole('button', { name: 'Upload to Strava' })
  await send.waitFor()
  assert.equal(page.url(), origin + '/ride/#/strava/' + rideId)
  assert.equal(exchanges, 1)
  assert.equal(await page.getByTestId('strava-description').textContent(), credit)
  assert.equal(uploads, 0)
  await send.click()
  const status = page.getByTestId('indoor-strava-state')
  await status.getByText(/processing/).waitFor()
  assert.equal(await status.locator('a').count(), 0)
  await page.reload()
  await status.getByText(/processing/).waitFor()
  complete = true
  await status.locator('a').waitFor()
  assert.equal(await status.locator('a').getAttribute('href'), 'https://www.strava.com/activities/987')
  await page.locator('a[href="#/progress/activities"]').click()
  await page.locator('a[href="#/strava/' + rideId + '"]').click()
  await status.locator('a').waitFor()
  assert.equal(uploads, 1)
  assert.deepEqual(errors, [])
  console.log('Ride mobile: save, deny, connect, explicit send, reload, poll, activity link and history passed')
  // Feed a Cycling Power Measurement through the real parser and recorder.
  // The slider is deliberately nonzero. It must never become a sensor sample.
  const meter = await page.evaluate(async () => {
    const { IndoorSession } = await import('/src/lib/indoor/indoor-session.ts')
    const { toUpload } = await import('/src/lib/indoor/ride-sync.ts')
    let clock = Date.now() - 65000
    const session = new IndoorSession(null, 345, () => clock)
    session.open()
    session.setMode('sim')
    session.setFigures({ speedKmh: 18, distanceM: 0, grade: 0 })
    session.setPaused(false)
    session.tick()
    if (session.recorder) throw Error('simulated ride recorded')
    session.setMode('trainer')
    session.startRecording('120:34512:abc')
    session.tick()
    clock += 1000
    const slot = session.mgr.slots.power
    slot.link = { status: 'connected' }
    slot.char = { value: new DataView(new Uint8Array([0, 0, 202, 0]).buffer) }
    session.mgr.onValue({ target: slot.char })
    session.tick()
    const source = session.getSnapshot().powerFrom
    const r = session.recorder.ride
    r.status = 'done'
    const dto = toUpload(r, false)
    session.recorder = null
    slot.char = null
    session.close()
    return [source, dto.finishedTrainer, dto.track.w]
  })
  assert.deepEqual(meter, ['power', true, [-1, 202]])
  await page.evaluate(async past => {
    const { saveRide } = await import('/src/lib/indoor/ride-store.ts')
    for (const [suffix, owner] of [['local', 'test-owner'], ['other', 'another-owner'], ['guest', 'device:local']]) {
      await saveRide({ id: 'ride-' + past + '-' + suffix, owner, coach: suffix === 'local' ? undefined : { owner }, status: 'done', trainer: true,
        startedAt: past, updatedAt: past + 45000, samples: Array.from({ length: 46 }, (_, i) =>
          ({ ts: past + i * 1000, mt: i, dist: i * 7, w: 200, speed: 7, lat: 42, lon: 3, ele: 15 })) })
    }
  }, past)
  await page.goto(origin + '/ride/?guest#/progress/activities')
  await page.getByText(/Only rides saved to a signed-in account/).waitFor()
  assert.equal(await page.locator('a[href^="#/strava/"]').count(), 0)
  historical = offline = true
  await page.goto(origin + '/ride/#/progress/activities')
  await page.getByText(/Account history unavailable/).first().waitFor()
  assert.equal(await page.locator('a[href^="#/strava/"]').count(), 0)
  offline = false
  await page.getByRole('button', { name: 'Refresh history' }).click()
  await page.getByRole('link', { name: 'Strava export' }).waitFor()
  for (const width of [390, 1280]) {
    connected = complete = false
    const previous = uploads
    await page.setViewportSize({ width, height: 844 })
    await page.goto(origin + '/ride/#/progress')
    await page.getByTestId('history-log').getByRole('button').last().click()
    const historyLink = page.locator('a[href="#/strava/' + older.rideId + '"]')
    const day = page.getByTestId('history-day')
    await day.getByRole('link', { name: 'Strava export' }).waitFor()
    assert.equal(await day.locator('li').count(), 5)
    assert.equal(await day.getByText(/Could not verify the original power/).count(), 2)
    assert.equal(await day.getByText(/Device recording only/).count(), 1)
    assert.equal(await day.getByText(/Imported from Intervals/).count(), 1)
    statusError = true
    await historyLink.click()
    await page.getByRole('alert').getByRole('button').waitFor()
    statusError = false
    await page.getByRole('alert').getByRole('button').click()
    await connect.waitFor()
    await page.goto(origin + '/ride/#/progress')
    await page.locator('a[href="#/progress/activities"]').first().click()
    const row = page.locator('li').filter({ has: historyLink }).last()
    await row.locator('summary').click()
    await row.locator('details[open]').waitFor()
    await historyLink.waitFor()
    assert.equal(await page.locator('a[href^="#/strava/"]').count(), 1)
    await historyLink.click()
    await connect.click()
    await send.waitFor()
    assert.equal(await page.getByTestId('strava-title').innerText(), older.title)
    const review = page.getByTestId('strava-landing')
    for (const text of ['30:00', '50:00', '8.4 km']) await review.getByText(text, { exact: true }).waitFor()
    await review.getByText(/Recording interruptions · 20:00/).waitFor()
    assert.equal(await review.getByText(/pause/i).count(), 0)
    assert.equal(await review.getByTestId('strava-description').textContent(), older.description)
    assert.equal(await review.evaluate(el => el.scrollWidth <= el.clientWidth), true)
    assert.equal(await review.getByRole('link', { name: 'Activities' }).getAttribute('href'), '#/progress/activities')
    assert.equal(uploads, previous)
    await send.click()
    await status.locator('a').waitFor()
    await page.reload()
    await status.locator('a').waitFor()
    assert.equal(await status.locator('a').getAttribute('href'), 'https://www.strava.com/activities/456')
    assert.equal(await send.count(), 0)
    assert.equal(await page.getByTestId('strava-description').count(), 0)
    assert.equal(uploads, previous + 1)
    assert.deepEqual(errors, [])
    console.log(width, 'Progress day and Activities, legacy, local, imported, retry, eight-day-old trainer ride, reconnect, title, explicit send and reload passed')
  }
} finally {
  await browser?.close()
  await server.close()
}
