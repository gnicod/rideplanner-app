import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { Connect, Plugin } from 'vite'
import { FIXTURE_PAGES, RACE_PAGES } from './data'
import { FIXTURE_ROAD_FEATURES, RACE_ROAD_FEATURES } from './features'
import { renderOgImages } from './og-render'
import { publishSwitch, type RaceBuildOptions } from './publish'
import { fileOf, raceCss, renderAllRacePages, type RenderContext } from './render'
import type { CuratedData, CuratedSideRecord } from './schema'
import { renderSitemap } from './sitemap'

/** HTML + inline CSS + inline SVG budget per page, gzip (spec: 25 KB, like /about) */
export const RACE_GZIP_BUDGET = 25 * 1024

/** Our curated cols and their measured sides: the backend's committed JSON (one source) */
export function readCurated(root: string): CuratedData {
  const dir = join(root, 'backend/src/cols/data')
  const cols = (JSON.parse(readFileSync(join(dir, 'curated-cols.json'), 'utf8')) as { cols: CuratedData['cols'] }).cols
  const sides = (JSON.parse(readFileSync(join(dir, 'curated-versants.json'), 'utf8')) as { versants: Record<string, CuratedSideRecord[]> }).versants
  return {
    cols: cols.map(({ id, name, country, ele }) => ({ id, name, country, ele })),
    sides: Object.fromEntries(Object.entries(sides).map(([id, list]) => [id, list.map(({ id: sid, startName, lengthKm, avgPct, steepest500Pct }) => ({ id: sid, startName, lengthKm, avgPct, steepest500Pct }))])),
  }
}

const todayUtc = () => new Date().toISOString().slice(0, 10)

/** /races/x, /races/x/ and /races/x/index.html -> races/x/index.html */
function fileOfUrl(url: string | undefined): string | null {
  const path = (url ?? '').split(/[?#]/)[0].replace(/\/index\.html$/, '').replace(/\/$/, '')
  if (!/^\/(races|fr\/courses|es\/carreras)(\/[a-z0-9-]+){0,3}$/.test(path)) return null
  return fileOf(path)
}

function serve(files: () => Record<string, string>, sitemap: () => string): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const isSitemap = (req.url ?? '').split('?')[0] === '/sitemap.xml'
    const file = isSitemap ? null : fileOfUrl(req.url)
    if (!isSitemap && !file) return next()
    const body = isSitemap ? sitemap() : files()[file!]
    if (body == null) return next()
    res.setHeader('Content-Type', isSitemap ? 'application/xml; charset=utf-8' : 'text/html; charset=utf-8')
    res.end(req.method === 'HEAD' ? undefined : body)
  }
}

/** The share cards of a build, rendered once per server (dev answers /races/og/*.png from it) */
function ogServe(cards: () => Promise<Record<string, Uint8Array>>): Connect.NextHandleFunction {
  return (req, res, next) => {
    const path = (req.url ?? '').split(/[?#]/)[0]
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !/^\/races\/og\/[a-z0-9-]+\.png$/.test(path)) return next()
    cards().then((all) => {
      const png = all[path.slice(1)]
      if (!png) return next()
      res.setHeader('Content-Type', 'image/png')
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(png))
    }, next)
  }
}

/**
 * The static race pages (en /races, fr /fr/courses, es /es/carreras) and sitemap.xml. Emitted
 * as plain assets like /about (no app bundle, no PWA script). The dev and preview servers
 * answer the clean URLs before the SPA fallback; nginx does it with its races location
 * (Dockerfile). The build fails on a page over the gzip budget or an unfilled string. Each
 * race page and its road sub-page share one Open Graph card per language (races/og-card.ts),
 * rasterised here into races/og/<slug>-<year>-<lang>.png; a card over 150 KB fails the build.
 *
 * Env: RACE_PAGES_PUBLISH=1|0 (the founder's switch, races/publish.ts), RACE_PAGES_PREVIEW=1
 * (the hub lists dark pages), RACE_PAGES_FIXTURES=1 (build the synthetic race fixture). The
 * dev server always previews and builds the fixture; a deploy build sets none of them.
 */
export function racePages(): Plugin {
  let root = process.cwd()
  let outDir = 'dist'
  const env = process.env
  const read = (path: string) => readFileSync(join(root, path), 'utf8')
  const buildOpts = (dev: boolean): RaceBuildOptions => ({
    publish: publishSwitch(env),
    preview: dev || env.RACE_PAGES_PREVIEW === '1',
    fixtures: dev || env.RACE_PAGES_FIXTURES === '1',
    today: todayUtc(),
  })
  const context = (dev: boolean): RenderContext => {
    const opts = buildOpts(dev)
    return {
      css: raceCss(read('src/index.css'), read('races/page.css')),
      curated: readCurated(root),
      opts,
      pages: opts.fixtures ? [...RACE_PAGES, ...FIXTURE_PAGES] : RACE_PAGES,
      roadFeatures: opts.fixtures ? { ...RACE_ROAD_FEATURES, ...FIXTURE_ROAD_FEATURES } : RACE_ROAD_FEATURES,
    }
  }
  return {
    name: 'rideplanner-race-pages',
    configResolved(config) {
      root = config.root
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      let cards: Promise<Record<string, Uint8Array>> | null = null
      server.middlewares.use(ogServe(() => {
        const c = context(true)
        cards ??= renderOgImages(root, c.pages, { indexCss: read('src/index.css'), curated: c.curated, today: c.opts.today })
        return cards
      }))
      server.middlewares.use(serve(() => renderAllRacePages(context(true)), () => { const c = context(true); return renderSitemap(c.pages, c.opts) }))
    },
    configurePreviewServer(server) {
      const fromDist = (file: string) => { try { return readFileSync(join(outDir, file), 'utf8') } catch { return undefined } }
      server.middlewares.use((req, res, next) => {
        const file = fileOfUrl(req.url)
        const body = file ? fromDist(file) : undefined
        if (!body || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(req.method === 'HEAD' ? undefined : body)
      })
    },
    async generateBundle() {
      const ctx = context(false)
      const files = renderAllRacePages(ctx)
      for (const [fileName, source] of Object.entries(files)) {
        const size = gzipSync(source).length
        if (size > RACE_GZIP_BUDGET) this.error(`races: ${fileName} is ${size} B gzip, over the ${RACE_GZIP_BUDGET} B budget`)
        this.emitFile({ type: 'asset', fileName, source })
      }
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap(ctx.pages, ctx.opts) })
      const cards = await renderOgImages(root, ctx.pages, { indexCss: read('src/index.css'), curated: ctx.curated, today: ctx.opts.today })
      for (const [fileName, source] of Object.entries(cards)) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
