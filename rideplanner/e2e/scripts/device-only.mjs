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
    await page.goto(origin + '/ride/#/')
    const launch = page.getByTestId('ride-launch')
    await launch.locator('a[href="#/around"]').waitFor()
    await launch.getByRole('button').click()
    await page.getByTestId('coach-ride-in').waitFor()
    const navigate = path => page.locator('header nav a[href="#/' + path + '"]').click()
    await navigate('train')
    await page.locator('main select').first().selectOption('30')
    const workouts = page.getByTestId('workout-library').locator('li')
    assert((await workouts.count()) > 0)
    assert((await workouts.allInnerTexts()).every(text => text.includes('30 min')))
    await page.locator('main select').first().selectOption('90')
    await page.getByTestId('workout-library').getByText(/90 min/).waitFor()
    await navigate('races')
    assert.equal(await page.locator('nav a[href="#/races/tours"]').count(), 0)
    await page.locator('nav a[href="#/races/calendar"]').click()
    const worldFilter = page.getByRole('button', { name: '5-day World Tours' })
    await worldFilter.click()
    assert.equal(await page.getByTestId('world-stage-race').count(), 9)
    assert.equal(await page.getByTestId('regional-stage-races').count(), 0)
    await page.getByTestId('duration-limit').selectOption('30')
    assert.equal(await page.getByTestId('world-stage-race').count(), 6)
    await page.goto(origin + '/ride/#/races/tours')
    await page.locator('nav a[href="#/races/calendar"][aria-current="page"]').waitFor()
    await page.getByRole('button', { name: '5-day World Tours', pressed: true }).waitFor()
    await page.getByRole('button', { name: 'All events' }).click()
    assert.equal(await page.getByTestId('duration-limit').inputValue(), '30')
    assert.equal(await page.getByTestId('world-stage-race').count(), 6)
    await page.getByTestId('duration-limit').selectOption('20')
    assert.equal(await page.getByTestId('world-stage-race').count(), 3)
    const regional = page.getByTestId('regional-stage-races')
    assert((await regional.locator('a').first().getAttribute('href')).endsWith('?minutes=20'))
    await page.getByTestId('duration-limit').selectOption('0')
    const rankings = page.locator('nav a[href="#/ucr"]').first()
    await rankings.click()
    const board = page.getByTestId('ucr-section')
    await board.getByTestId('ucr-search').fill('zzzz')
    await board.locator('a[href="#/ucr/teams"]').click()
    await board.getByTestId('ucr-teams-list').locator('button').first().click()
    await board.getByTestId('ucr-teams-list').locator('a').first().waitFor()
    await board.locator('a[href="#/races/rivals"]').click()
    await board.getByTestId('race-rivals-section').waitFor()
    assert.equal(await rankings.getAttribute('aria-current'), 'page')
    await board.locator('a[href="#/ucr/palmares"]').click()
    await board.getByTestId('race-palmares-section').waitFor()
    await board.locator('nav a[href="#/ucr"]').click()
    assert.equal(await board.getByTestId('ucr-search').inputValue(), 'zzzz')
    await navigate('races')
    await page.getByTestId('new-race-cta').click()
    await page.getByTestId('race-quick').locator('select').nth(1).selectOption('3')
    await page.getByTestId('race-generate').click()
    assert.equal(await page.getByTestId('race-new-stages').locator('li').count(), 3)
    await page.locator('footer button').click()
    await page.getByTestId('race-page').waitFor()
    const race = new URL(page.url()).hash
    await page.goto(origin + '/ride/#/')
    await launch.locator('a[href="' + race + '/stage/1"]').waitFor()
    await page.locator('header button[aria-haspopup="dialog"]').click()
    await page.getByTestId('ride-garage-link').click()
    await page.getByTestId('ride-settings').waitFor()
    console.log(width, 'launcher, duration filters, saved race and rider menu')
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
