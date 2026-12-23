import { ABOUT_COPY } from '../about/copy'
import { RACE_LANGS, canonical, hubPath, isHubLive, isLive, pagePath } from './render'
import type { RaceBuildOptions } from './publish'
import type { RaceLang, RacePageData } from './schema'

/**
 * sitemap.xml, generated at build (it replaced public/sitemap.xml): `/`, /about x3, and,
 * once the publish switch is on, the hub x3 and every live race page x3, each with its
 * hreflang alternates and lastmod = the data file's `updated`. Dark pages never appear.
 * robots.txt is unchanged (it already points here).
 */

interface Entry {
  paths: Record<RaceLang, string>
  lastmod?: string
}

function urlBlock(e: Entry): string {
  const alternates = [
    ...RACE_LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${canonical(e.paths[l])}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${canonical(e.paths.en)}"/>`,
  ].join('\n')
  return RACE_LANGS.map((l) => `  <url>
    <loc>${canonical(e.paths[l])}</loc>${e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : ''}
${alternates}
  </url>`).join('\n')
}

const byLang = (f: (l: RaceLang) => string) => Object.fromEntries(RACE_LANGS.map((l) => [l, f(l)])) as Record<RaceLang, string>

export function renderSitemap(pages: RacePageData[], opts: Pick<RaceBuildOptions, 'publish'>): string {
  const live = pages.filter((p) => isLive(p, opts))
  const entries: Entry[] = [{ paths: byLang((l) => ABOUT_COPY[l].path) }]
  if (isHubLive(pages, opts)) {
    const lastmod = live.map((p) => p.updated).sort().at(-1)
    entries.push({ paths: byLang(hubPath), lastmod })
    for (const p of live) entries.push({ paths: byLang((l) => pagePath(p, l)), lastmod: p.updated })
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${canonical('/')}</loc>
  </url>
${entries.map(urlBlock).join('\n')}
</urlset>
`
}
