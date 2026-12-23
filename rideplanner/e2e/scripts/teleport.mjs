// Run against npm run world:teleport with network access. Use --world to exercise live tiles.
import { chromium, expect } from '@playwright/test'

const browser = await chromium.launch({ args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let roadRequests = 0
  page.on('request', request => { if (request.url().includes('/world/roads?')) roadRequests++ })
  const root = 'http://localhost:5189/'
  await page.goto(root)
  const status = page.locator('#status')
  const places = page.locator('#place')
  await expect(status).toContainText('Drag', { timeout: 30000 })
  const names = (await places.locator('option').allTextContents()).slice(1)
  expect(roadRequests).toBe(0)
  const worldwide = process.argv.includes('--world')
  if (worldwide) {
    await page.goto(root + '#10/0/-30')
    await expect(page.locator('.maplibregl-ctrl-scale')).toHaveText(/^5\s*km/)
    await page.mouse.click(640, 360)
    await expect(page.locator('#prompt strong')).toContainText('3D terrain', { timeout: 60000 })
    await page.click('#back')
    await page.click('#overview')
    await expect(places).toHaveValue('World map')
  }
  const tests = worldwide
    ? [{ name: 'Lac du Bourget', link: '?ride#13/45.74409/5.88795' }, { name: 'Barcelona', hash: '#15/41.40424/2.14120' }, { name: 'San Francisco', hash: '#15/37.7749/-122.4194' }]
    : (process.argv.length > 2 ? process.argv.slice(2).map(Number) : names.map((_, i) => i))
      .map(index => ({ index, name: names[index] }))
  for (const test of tests) {
    if (test.link) await page.goto(root + test.link)
    else if (test.hash) {
      await page.goto(root + test.hash)
      await expect(page.locator('.maplibregl-ctrl-scale')).toHaveText(/100\s*m/)
    }
    else await places.selectOption({ index: test.index + 1 })
    if (!test.link) await expect(status).toContainText('Drag', { timeout: 30000 })
    if (!test.link) await page.mouse.click(640, 360)
    if (test.link) await expect(page.locator('#back')).toBeVisible({ timeout: 30000 })
    await page.waitForSelector('#controls:visible, #places:visible, #prompt strong:has-text("3D terrain")', { timeout: 120000 })
    await expect(page.locator('#controls'), await status.textContent()).toBeVisible()
    await expect(page.locator('#world canvas').first()).toBeVisible()
    await expect(page.locator('#progress')).toBeHidden()
    if (test.name === 'Lac du Bourget') {
      await expect(page.locator('#camera')).toHaveText('Chase')
      await expect(page.locator('#world canvas[data-world=v2]')).toHaveAttribute('data-water-cells', /^[1-9]\d*$/, { timeout: 10000 })
    }
    await page.click('#camera')
    await page.click('#ride')
    await expect(page.locator('#metrics')).toHaveText(/· [1-9]\d* m ridden/, { timeout: 30000 })
    await page.selectOption('#light', { label: 'Night' })
    await page.click('#rain')
    await expect(page.locator('#rain')).toHaveAttribute('aria-pressed', 'true')
    await page.waitForTimeout(1500)
    await page.keyboard.press('Escape')
    await expect(places).toBeVisible()
    if (test.link) await page.goto(root)
    else if (worldwide) await page.click('#overview')
    await expect(page.locator('#world canvas')).toHaveCount(0)
    expect(errors).toEqual([])
    console.log('Passed', test.name)
  }
} finally {
  await browser.close()
}
