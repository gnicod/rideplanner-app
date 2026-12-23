import { ABOUT_COPY, FIGURES, type AboutCopy, type AboutItem, type AboutLang } from './copy'
import { CHECK_HANDOFF_KEY, CHECK_SAMPLE_PARAM_VALUE } from '../src/lib/check-handoff'

/** The public host: canonical, hreflang and Open Graph URLs (user decision 2026-10-01) */
export const PUBLIC_ORIGIN = 'https://rideplanner.app'

export const ABOUT_LANGS: AboutLang[] = ['en', 'fr', 'es']

/** dist path of each page: nginx `try_files $uri $uri/` serves /about from about/index.html */
export const aboutFile = (lang: AboutLang) => `${ABOUT_COPY[lang].path.slice(1)}/index.html`

interface Shot {
  src: string
  width: number
  height: number
}

/**
 * The real captures in public/about/ (e2e/capture/about-shots.capture.ts). Sizes are the
 * files' own pixel sizes, so `width`/`height` reserve the space (CLS 0).
 */
export const SHOTS = {
  heroDesktop: { src: '/about/hero-desktop.webp', width: 1440, height: 900 },
  heroPhone: { src: '/about/hero-phone.webp', width: 780, height: 1170 },
  detour: { src: '/about/detour-phone.webp', width: 780, height: 1445 },
  sides: { src: '/about/sides.webp', width: 560, height: 553 },
  surface: { src: '/about/surface-desktop.webp', width: 1028, height: 275 },
  water: { src: '/about/water-phone.webp', width: 780, height: 960 },
  export: { src: '/about/export.webp', width: 520, height: 853 },
  team: { src: '/about/team-desktop.webp', width: 1440, height: 900 },
} satisfies Record<string, Shot>

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The tokens /about inlines (the race pages add the grade ramp and a few more) */
export const ABOUT_TOKENS = /^--(color-(bg-main|bg-card|bg-inverse|border|border-strong|text-main|text-muted|text-inverse|accent|accent-hover|accent-foreground|course|course-casing|warning)|font-(sans|display)|radius-(control|card)|shadow-float|text-(stat|label))$/

/**
 * The Course magenta tokens, read from src/index.css: the @theme block (light) and the
 * `html.dark` overrides. Only the values the page uses are kept (surfaces, text, brand,
 * warning, fonts, radii, shadow, the stat and label sizes)
 */
export function tokensFromIndexCss(indexCss: string, keep: RegExp = ABOUT_TOKENS): string {
  const block = (re: RegExp) => {
    const m = indexCss.match(re)
    if (!m) throw new Error(`about: token block not found in src/index.css (${re})`)
    return m[1]
  }
  const decls = (body: string) => body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .map((d) => d.trim())
    .filter((d) => keep.test(d.split(':')[0].trim()))
    .map((d) => d.replace(/\s*:\s*/, ':'))
    .join(';')
  const light = decls(block(/@theme\s*\{([\s\S]*?)\n\}/))
  const dark = decls(block(/html\.dark\s*\{([\s\S]*?)\n\s*\}/))
  if (!light.includes('--color-accent:') || !dark.includes('--color-accent:')) throw new Error('about: accent token missing')
  return `:root{${light}}html.dark{${dark}}`
}

/** Strip comments and extra whitespace: the page CSS is inlined in every page */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim()
}

const brand = (c: AboutCopy) => `<a class="brand" href="${c.path}"><img src="/favicon.svg" alt="" width="28" height="28">RidePlanner</a>`

// Before paint: the app's own theme key (main.tsx), else the system setting. No flash
const THEME_SNIPPET = '<script>try{var t=localStorage.getItem(\'theme\');if(t===\'dark\'||(!t&&matchMedia(\'(prefers-color-scheme: dark)\').matches))document.documentElement.classList.add(\'dark\')}catch(e){}</script>'

const img = (shot: Shot, alt: string, lazy = true) =>
  `<img src="${shot.src}" width="${shot.width}" height="${shot.height}" alt="${esc(alt)}"${lazy ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}>`

const items = (list: AboutItem[]) =>
  `<ul class="items">${list.map((i) => `<li><h3>${esc(i.title)}</h3><p>${esc(i.body)}</p></li>`).join('')}</ul>`

const ctas = (c: AboutCopy) =>
  `<div class="ctas"><a class="btn btn-primary" href="/" data-cta="plan">${esc(c.ctaPlan)}</a><a class="btn btn-ink" href="/team" data-cta="team">${esc(c.ctaTeam)}</a></div>`

/**
 * The Route Check hero drop zone (VITE_ABOUT_CHECK_HERO=1 only): the file is read in the
 * page and handed to the planner in this tab's sessionStorage (lib/check-handoff), then the
 * planner opens its check at /?check=about (the col and water lookups then send the line's
 * coordinates, like any route; the file itself is not stored). A file over the storage
 * quota says so and points to the planner. "No file? Try a sample" opens /?check=sample: the
 * planner checks our bundled sample route (lib/check-sample)
 */
function checkHeroHtml(c: AboutCopy): string {
  const h = c.checkHero
  const msgs = JSON.stringify({ notRoute: h.notRoute, tooBig: h.tooBig })
  const script = `<script>(function(){var z=document.getElementById('check-drop'),i=document.getElementById('check-input'),m=document.getElementById('check-msg'),T=${msgs};function go(f){if(!f||!/\\.(gpx|fit)$/i.test(f.name)){m.textContent=T.notRoute;return}var fit=/\\.fit$/i.test(f.name),r=new FileReader();r.onload=function(){var d=String(r.result);if(fit)d=d.slice(d.indexOf(',')+1);try{sessionStorage.setItem('${CHECK_HANDOFF_KEY}',JSON.stringify({name:f.name,encoding:fit?'base64':'text',data:d}))}catch(e){m.textContent=T.tooBig;return}location.href='/?check=about'};if(fit)r.readAsDataURL(f);else r.readAsText(f)}i.addEventListener('change',function(){go(i.files[0])});z.addEventListener('dragover',function(e){e.preventDefault();z.classList.add('over')});z.addEventListener('dragleave',function(){z.classList.remove('over')});z.addEventListener('drop',function(e){e.preventDefault();z.classList.remove('over');go(e.dataTransfer.files[0])})})()</script>`
  return `<p class="label">${esc(c.eyebrow)}</p>
<h1>${h.h1.map((line) => `<span>${esc(line)}</span>`).join('')}</h1>
<p class="sub">${esc(h.sub)}</p>
<label class="drop" id="check-drop" data-cta="check"><input type="file" id="check-input" accept=".gpx,.fit"><strong class="drop-mouse">${esc(h.drop)}</strong><strong class="drop-touch">${esc(h.dropTap)}</strong><span>${esc(h.pick)}</span></label>
<p class="micro" id="check-msg" role="status"></p>
<p class="sample"><a href="/?check=${CHECK_SAMPLE_PARAM_VALUE}" data-cta="check-sample">${esc(h.sample)}</a></p>
${script}`
}

/** One static page. No module script: the only JS is the theme snippet (and the check hero's, behind its flag) */
export function renderAboutPage(lang: AboutLang, css: string, strict = true, opts: { checkHero?: boolean; racesPath?: string } = {}): string {
  const c = ABOUT_COPY[lang]
  const url = (l: AboutLang) => `${PUBLIC_ORIGIN}${ABOUT_COPY[l].path}`
  const alternates = ABOUT_LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${url(l)}">`).join('')
  const langLinks = ABOUT_LANGS.map((l) => `<a class="lang" href="${ABOUT_COPY[l].path}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ''}>${l.toUpperCase()}</a>`).join('')
  const langNames: Record<AboutLang, string> = { en: 'English', fr: 'Français', es: 'Español' }
  const footLangs = ABOUT_LANGS.map((l) => `<li><a href="${ABOUT_COPY[l].path}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ''}>${langNames[l]}</a></li>`).join('')
  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'RidePlanner', applicationCategory: 'SportsApplication', operatingSystem: 'Web', url: `${PUBLIC_ORIGIN}/`, description: c.description, inLanguage: lang })
  const h1 = c.h1.map((line) => `<span>${esc(line)}</span>`).join('')

  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.description)}">
<link rel="canonical" href="${url(lang)}">
${alternates}<link rel="alternate" hreflang="x-default" href="${url('en')}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="RidePlanner">
<meta property="og:title" content="${esc(c.h1.join(' '))}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:url" content="${url(lang)}">
<meta property="og:locale" content="${c.ogLocale}">
<meta property="og:image" content="${PUBLIC_ORIGIN}/about/og-${lang}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta name="theme-color" content="#eef0f3" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1216" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Geist:wght@400;600&display=swap" rel="stylesheet">
${THEME_SNIPPET}
<style>${css}</style>
<script type="application/ld+json">${jsonLd}</script>
</head>
<body>
<header class="wrap bar">${brand(c)}<nav aria-label="${esc(c.langNav)}">${langLinks}<a class="btn btn-primary btn-sm" href="/" data-cta="plan">${esc(c.ctaPlan)}</a></nav></header>
<main>
<div class="wrap hero">
<div>
${opts.checkHero ? checkHeroHtml(c) : `<p class="label">${esc(c.eyebrow)}</p>
<h1>${h1}</h1>
<p class="sub">${esc(c.sub)}</p>
${ctas(c)}
<p class="micro">${esc(c.micro)}</p>`}
</div>
<div class="shot"><picture><source media="(max-width: 767px)" srcset="${SHOTS.heroPhone.src}" width="${SHOTS.heroPhone.width}" height="${SHOTS.heroPhone.height}">${img(SHOTS.heroDesktop, c.alt.hero, false)}</picture></div>
</div>
<ul class="wrap chips">${c.chips.map((chip) => `<li class="chip">${esc(chip)}</li>`).join('')}</ul>
<section class="band">
<div class="wrap">
<h2>${esc(c.s1.title)}</h2>
<p class="lede">${esc(c.s1.lede)}</p>
<ul class="grid3">${c.s1.cards.map((card) => `<li class="fig"><span class="num${card.warn ? ' warn' : ''}">${esc(card.sample)}</span><h3>${esc(card.title)}</h3><p>${esc(card.body)}</p></li>`).join('')}</ul>
<div class="pair"><div class="shot">${img(SHOTS.sides, c.alt.sides)}</div><div class="shot">${img(SHOTS.detour, c.alt.detour)}</div></div>
</div>
</section>
<section>
<div class="wrap split">
<div class="media phone"><div class="shot">${img(SHOTS.water, c.alt.water)}</div></div>
<div><h2>${esc(c.s2.title)}</h2><p class="lede">${esc(c.s2.lede)}</p>${items(c.s2.items)}</div>
</div>
<div class="wrap wide"><div class="shot">${img(SHOTS.surface, c.alt.surface)}</div></div>
</section>
<section class="band">
<div class="wrap split rev">
<div class="media narrow"><div class="shot">${img(SHOTS.export, c.alt.export)}</div></div>
<div><h2>${esc(c.s3.title)}</h2><p class="lede">${esc(c.s3.lede)}</p>${items(c.s3.items)}</div>
</div>
</section>
<section class="ink">
<div class="wrap split">
<div class="media"><div class="shot">${img(SHOTS.team, c.alt.team)}</div></div>
<div><h2>${esc(c.s4.title)}</h2><p class="lede">${esc(c.s4.lede)}</p>${items(c.s4.items)}<div class="more"><a class="btn btn-card" href="/team" data-cta="team-open">${esc(c.ctaTeamOpen)}</a></div></div>
</div>
</section>
<div class="wrap closing"><h2>${esc(c.closing)}</h2>${ctas(c)}</div>
</main>
<footer>
<div class="wrap">
<div class="fcols">
<div>${brand(c)}<p class="muted">${esc(c.footLine)}</p></div>
<ul><li><a href="/">${esc(c.ctaPlan)}</a></li><li><a href="/team">${esc(c.ctaTeam)}</a></li>${opts.racesPath ? `<li><a href="${opts.racesPath}">${esc(c.footRaces)}</a></li>` : ''}<li><a href="${c.path}">${esc(c.footAbout)}</a></li><li><a href="/third-party-licenses.txt">${esc(c.footLicences)}</a></li></ul>
<ul aria-label="${esc(c.langNav)}">${footLangs}</ul>
</div>
<p class="credits">${esc(c.credits)}</p>
</div>
</footer>
</body>
</html>
`
  // A figure that was never read off a screenshot must not ship
  const unfilled = Object.keys(FIGURES).map((k) => `{${k}}`).find((token) => html.includes(token))
  if (unfilled) {
    const message = `about/${lang}: unfilled figure ${unfilled} (fill FIGURES in about/copy.ts from the captures)`
    if (strict) throw new Error(message)
    console.warn(message)
  }
  return html
}

/**
 * racesPaths: the race hub per language, given only once the hub is live (races/publish.ts):
 * the footer's "Races" link. Absent: no link (the dark race pages get no inbound link)
 */
export function renderAllAboutPages(indexCss: string, pageCss: string, strict = true, opts: { checkHero?: boolean; racesPaths?: Record<AboutLang, string> } = {}): Record<AboutLang, string> {
  const css = tokensFromIndexCss(indexCss) + minifyCss(pageCss)
  return Object.fromEntries(ABOUT_LANGS.map((l) => [l, renderAboutPage(l, css, strict, { checkHero: opts.checkHero, racesPath: opts.racesPaths?.[l] })])) as Record<AboutLang, string>
}
