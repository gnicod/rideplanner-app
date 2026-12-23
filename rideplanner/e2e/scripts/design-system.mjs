// Run against a device-only preview. Only the isolated browser context is changed.
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'

const baseURL = process.argv[2] ?? 'http://127.0.0.1:5173'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, locale] of [[1320, 'en-US'], [1024, 'fr-FR'], [390, 'fr-FR'], [320, 'es-ES']]) {
    const page = await browser.newPage({ baseURL, locale, viewport: { width, height: 900 }, serviceWorkers: 'block' })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const tokens = () => page.evaluate(() => {
      const css = getComputedStyle(document.documentElement)
      return ['--color-accent', '--color-bg-main', '--color-bg-card', '--radius-control', '--font-sans']
        .map(name => css.getPropertyValue(name).trim())
    })
    await page.goto('/ride/#/rider')
    const nav = page.locator('main > nav')
    await nav.waitFor()
    assert(await page.locator('main > header > a').evaluate(el => el.scrollWidth <= el.clientWidth))
    const dark = await tokens()
    assert(dark.every(Boolean))
    for (const [path, selector] of [
      ['rider', 'button[aria-haspopup="dialog"]'],
      ['profile', 'input[type="number"]'],
      ['devices', '[data-testid="garage-devices"]'],
      ['scenery', '[data-testid="garage-sound"]'],
      ['settings', '[data-testid="ride-settings"]'],
    ]) {
      await nav.locator(`[href="#/${path}"]`).click()
      await page.locator('main').locator(selector).first().waitFor()
      assert.equal(await nav.locator('[aria-current="page"]').getAttribute('href'), '#/' + path)
      assert(await nav.locator('a').evaluateAll(links => links.every(link =>
        link.getBoundingClientRect().height >= 44 && link.scrollWidth <= link.clientWidth)))
      if (path === 'rider') {
        await page.locator('main details[open] [aria-pressed=true]').first().waitFor()
        await page.locator('main button[aria-haspopup=dialog]').last().click()
        await page.locator('dialog[open]').first().waitFor()
        await page.keyboard.press('Escape')
        await page.locator('dialog[open]').first().waitFor({ state: 'hidden' })
      }
      assert(await page.locator('[data-testid=ride-scroll]').evaluate(el => el.scrollWidth <= el.clientWidth), path)
    }
    for (const path of ['train', 'progress', 'bike', 'preferences']) {
      await page.goto('/ride/#/' + path)
      await nav.locator('[aria-current=page]').waitFor()
      assert.deepEqual(await tokens(), dark)
    }
    await page.goto('/companion/')
    await page.locator('main h1').waitFor()
    assert.deepEqual(await tokens(), dark)
    await page.goto('/')
    await page.locator('#root button:visible').first().waitFor()
    assert.deepEqual(await tokens(), dark)
    await page.evaluate(() => localStorage.setItem('theme', 'light'))
    await page.reload()
    await page.locator('#root button:visible').first().waitFor()
    const light = await tokens()
    assert.notEqual(light[1], dark[1])
    assert.deepEqual(light.slice(3), dark.slice(3))
    assert.deepEqual(errors, [])
    console.log('Passed', width, locale)
    await page.close()
  }
} finally {
  await browser.close()
}
