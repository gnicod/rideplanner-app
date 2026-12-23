// @ts-check
// Contact sheets and pixel diffs, drawn by Chromium from a local HTML page (no image library).
// sheetHtml/compareHtml are pure; renderHtml and diffImages need a Playwright browser.

import { readFileSync, existsSync } from 'node:fs'
import { pixelDiff } from './diff.mjs'

/** @param {string} s */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

const BASE_CSS = `body{margin:0;padding:16px;background:#14171d;color:#eef0f4;font:13px/1.35 system-ui,sans-serif}
h1{font-size:16px;margin:0 0 12px;white-space:pre-line}figure{margin:0;background:#1f232b;border-radius:6px;overflow:hidden}
img{display:block;width:100%;height:auto}figcaption{padding:6px 8px;white-space:pre-line}
.grid{display:grid;gap:10px}.miss{display:grid;place-items:center;aspect-ratio:16/10;color:#9aa1ad}
.flag{color:#ff6fae;font-weight:600}`

/** A PNG file as a data URL, or null when missing */
export function dataUrl(path) {
  return path && existsSync(path) ? `data:image/png;base64,${readFileSync(path).toString('base64')}` : null
}

/**
 * One grid, a label per cell
 * @param {{ title: string, cols: number, cellW: number, cells: Array<{ src: string | null, label: string }> }} o
 */
export function sheetHtml({ title, cols, cellW, cells }) {
  const figs = cells.map((c) => `<figure>${c.src ? `<img src="${c.src}">` : '<div class="miss">missing</div>'}<figcaption>${esc(c.label)}</figcaption></figure>`).join('')
  return `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}</style><h1>${esc(title)}</h1><div class="grid" style="grid-template-columns:repeat(${cols},${cellW}px)">${figs}</div>`
}

/**
 * Before | after | heat, one row per viewpoint
 * @param {{ title: string, cellW: number, rows: Array<{ name: string, before: string | null, after: string | null, heat: string | null, label: string, flag: boolean }> }} o
 */
export function compareHtml({ title, cellW, rows }) {
  const cell = (src, cap) => `<figure>${src ? `<img src="${src}">` : '<div class="miss">missing</div>'}<figcaption>${esc(cap)}</figcaption></figure>`
  const body = rows.map((r) => `${cell(r.before, `before · ${r.name}`)}${cell(r.after, `after · ${r.name}`)}<figure>${r.heat ? `<img src="${r.heat}">` : '<div class="miss">no diff</div>'}<figcaption class="${r.flag ? 'flag' : ''}">${esc(r.label)}</figcaption></figure>`).join('')
  return `<!doctype html><meta charset="utf-8"><style>${BASE_CSS}</style><h1>${esc(title)}</h1><div class="grid" style="grid-template-columns:repeat(3,${cellW}px)">${body}</div>`
}

/**
 * Render an HTML page to a full-page PNG
 * @param {import('playwright').Browser} browser
 * @param {string} html
 * @param {string} out
 * @param {number} width
 */
export async function renderHtml(browser, html, out, width) {
  const page = await browser.newPage({ viewport: { width, height: 600 }, deviceScaleFactor: 1 })
  await page.setContent(html, { waitUntil: 'load' })
  await page.screenshot({ path: out, fullPage: true })
  await page.close()
}

/**
 * Pixel diffs of PNG pairs, computed in a blank page's canvas (pixelDiff injected). A pair
 * with a side missing or sizes that differ gets pct null.
 * @param {import('playwright').Browser} browser
 * @param {Array<{ name: string, before: string | null, after: string | null }>} pairs
 * @param {{ threshold?: number, heat?: boolean }} [opts]
 * @returns {Promise<Array<{ name: string, pct: number | null, meanDelta?: number, maxDelta?: number, heat: string | null, note?: string }>>}
 */
export async function diffImages(browser, pairs, opts = {}) {
  const threshold = opts.threshold ?? 24
  const page = await browser.newPage()
  await page.setContent('<!doctype html><body></body>')
  await page.addScriptTag({ content: pixelDiff.toString() })
  const out = []
  for (const p of pairs) {
    const a = dataUrl(p.before)
    const b = dataUrl(p.after)
    if (!a || !b) {
      out.push({ name: p.name, pct: null, heat: null, note: !a ? 'no baseline' : 'not shot' })
      continue
    }
    const r = await page.evaluate(async ({ a, b, threshold, heat }) => {
      const load = (src) => new Promise((res, rej) => {
        const im = new Image()
        im.onload = () => res(im)
        im.onerror = rej
        im.src = src
      })
      const [ia, ib] = /** @type {HTMLImageElement[]} */ (await Promise.all([load(a), load(b)]))
      if (ia.naturalWidth !== ib.naturalWidth || ia.naturalHeight !== ib.naturalHeight) return { size: `${ia.naturalWidth}x${ia.naturalHeight} vs ${ib.naturalWidth}x${ib.naturalHeight}` }
      const w = ia.naturalWidth
      const h = ia.naturalHeight
      const px = (im) => {
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }))
        g.drawImage(im, 0, 0)
        return g.getImageData(0, 0, w, h)
      }
      const da = px(ia)
      const db = px(ib)
      const mask = heat ? new ImageData(w, h) : null
      // @ts-expect-error pixelDiff is injected into the page
      const s = pixelDiff(da.data, db.data, threshold, mask ? mask.data : null)
      let heatUrl = null
      if (mask) {
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'))
        g.putImageData(mask, 0, 0)
        heatUrl = c.toDataURL('image/png')
      }
      return { ...s, heat: heatUrl }
    }, { a, b, threshold, heat: !!opts.heat })
    if ('size' in r) out.push({ name: p.name, pct: null, heat: null, note: `size ${r.size}` })
    else out.push({ name: p.name, pct: r.pct, meanDelta: r.meanDelta, maxDelta: r.maxDelta, heat: r.heat })
  }
  await page.close()
  return out
}
