import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Resvg, initWasm } from '@resvg/resvg-wasm'
import { OG_PNG_BUDGET, ogCardSvg, ogColors, ogFamilyName, ogImageFile, ogText, type Measure } from './og-card'
import { RACE_LANGS } from './render'
import type { CuratedData, RacePageData } from './schema'

/**
 * Rasterises the share cards (races/og-card.ts) at build: resvg compiled to wasm (a dev
 * dependency, no native binary, the same bytes on a laptop and in the Docker build) with the
 * page's own fonts, committed under races/og-fonts (OFL, Latin subsets). No system font is read,
 * so the output depends on the data and those files only.
 */

let ready: Promise<void> | null = null

/** Load the wasm once per process (initWasm throws when called twice) */
function init(root: string): Promise<void> {
  ready ??= initWasm(readFileSync(join(root, 'node_modules/@resvg/resvg-wasm/index_bg.wasm')))
  return ready
}

function loadFonts(root: string): Uint8Array[] {
  const dir = join(root, 'races/og-fonts')
  return readdirSync(dir).filter((f) => f.endsWith('.ttf')).sort().map((f) => new Uint8Array(readFileSync(join(dir, f))))
}

export interface OgRenderer {
  measure: Measure
  png: (svg: string) => Uint8Array
}

/** A measurer and a rasteriser on the committed fonts (await once, then synchronous) */
export async function ogRenderer(root: string): Promise<OgRenderer> {
  await init(root)
  const fontBuffers = loadFonts(root)
  const font = { fontBuffers, defaultFontFamily: 'Geist' }
  const cache = new Map<string, number>()
  const measure: Measure = (text, f) => {
    const key = `${f.family}|${f.weight}|${f.size}|${text}`
    const hit = cache.get(key)
    if (hit !== undefined) return hit
    const esc = ogText(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="400"><text x="0" y="200" font-family="${ogFamilyName(f)}" font-weight="${f.weight}" font-size="${f.size}">${esc}</text></svg>`
    const r = new Resvg(svg, { font })
    const box = r.getBBox()
    const w = box ? box.x + box.width : 0
    box?.free()
    r.free()
    cache.set(key, w)
    return w
  }
  const png = (svg: string) => {
    const r = new Resvg(svg, { font, shapeRendering: 2, textRendering: 1 })
    const img = r.render()
    const out = img.asPng()
    img.free()
    r.free()
    return out
  }
  return { measure, png }
}

/** Every share card of the build: dist path -> PNG. Throws on a card over the budget */
export async function renderOgImages(root: string, pages: RacePageData[], o: { indexCss: string; curated: CuratedData; today: string }): Promise<Record<string, Uint8Array>> {
  const r = await ogRenderer(root)
  const logo = `data:image/svg+xml;base64,${readFileSync(join(root, 'public/favicon.svg'), 'base64')}`
  const colors = ogColors(o.indexCss)
  const out: Record<string, Uint8Array> = {}
  for (const page of pages) {
    for (const lang of RACE_LANGS) {
      const file = ogImageFile(page, lang)
      const png = r.png(ogCardSvg({ logo, page, lang, today: o.today, curated: o.curated, colors, measure: r.measure }))
      if (png.length > OG_PNG_BUDGET) throw new Error(`races: ${file} is ${png.length} B, over the ${OG_PNG_BUDGET} B share card budget`)
      out[file] = png
    }
  }
  return out
}
