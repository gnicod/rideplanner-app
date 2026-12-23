import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { Connect, Plugin } from 'vite'
import { ABOUT_COPY } from './copy'
import { ABOUT_LANGS, aboutFile, renderAllAboutPages } from './render'
import type { AboutLang } from './copy'
import { ogRenderer } from '../races/og-render'
import { brandCard } from './brand-card'
import { RACE_PAGES } from '../races/data'
import { publishSwitch } from '../races/publish'
import { hubPath, isHubLive } from '../races/render'

/** HTML + inline CSS budget per page, gzip (Camille's spec: under 25 KB) */
const GZIP_BUDGET = 25 * 1024

/** /about, /about/ and /about/index.html (same for /fr and /es) -> the page's language */
function langOf(url: string | undefined): AboutLang | null {
  const path = (url ?? '').split(/[?#]/)[0].replace(/\/index\.html$/, '').replace(/\/$/, '')
  return ABOUT_LANGS.find((l) => ABOUT_COPY[l].path === path) ?? null
}

function serve(page: (lang: AboutLang) => string): Connect.NextHandleFunction {
  return (req, res, next) => {
    const lang = langOf(req.url)
    if (!lang || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(req.method === 'HEAD' ? undefined : page(lang))
  }
}

/**
 * The static /about pages (en, fr, es). They are emitted as plain assets, not Vite HTML
 * entries, so no app bundle, PWA register script or manifest link is injected: the page
 * loads no JS apart from its theme snippet. The dev and preview servers answer the clean
 * URLs before the SPA fallback; nginx does it with `try_files $uri $uri/` (Dockerfile).
 */
export function aboutPages(): Plugin {
  let root = process.cwd()
  let outDir = 'dist'
  const read = (path: string) => readFileSync(join(root, path), 'utf8')
  // The Route Check hero drop zone replaces the hero only with VITE_ABOUT_CHECK_HERO=1 (the
  // founder OKs the copy first); the current hero stays live otherwise
  const checkHero = process.env.VITE_ABOUT_CHECK_HERO === '1'
  // The footer's "Races" link only once the race hub is live (the founder's publish switch)
  const racesPaths = isHubLive(RACE_PAGES, { publish: publishSwitch(process.env) })
    ? Object.fromEntries(ABOUT_LANGS.map((l) => [l, hubPath(l)])) as Record<AboutLang, string>
    : undefined
  const render = (strict: boolean) => renderAllAboutPages(read('src/index.css'), read('about/page.css'), strict, { checkHero, racesPaths })
  return {
    name: 'rideplanner-about-pages',
    configResolved(config) {
      root = config.root
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use(serve((lang) => render(false)[lang]))
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve((lang) => readFileSync(join(outDir, aboutFile(lang)), 'utf8')))
    },
    async writeBundle() {
      // The hosted content bundle provides the localized cards in public/about.
      // Update only Vite's output copies, leaving the source artwork intact.
      const { png } = await ogRenderer(root)
      const logo = readFileSync(join(root, 'public/favicon.svg'), 'base64')
      for (const lang of ABOUT_LANGS) {
        const path = join(outDir, 'about', `og-${lang}.png`)
        writeFileSync(path, png(brandCard(readFileSync(path, 'base64'), logo)))
      }
    },
    generateBundle() {
      const pages = render(true)
      for (const lang of ABOUT_LANGS) {
        const size = gzipSync(pages[lang]).length
        if (size > GZIP_BUDGET) this.error(`about/${lang}: ${size} B gzip, over the ${GZIP_BUDGET} B budget`)
        this.emitFile({ type: 'asset', fileName: aboutFile(lang), source: pages[lang] })
      }
    },
  }
}
