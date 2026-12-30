// Run from rideplanner with npm run dev serving localhost:5173 and e2e dependencies installed.
// node tools/grand-tour-review/review.mjs /tmp/gt [http://localhost:5173] [0,41,...]
// Reuse completed frames on retry. An optional list of zero-based indices forces recaptures.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '../../e2e/node_modules/playwright/index.mjs'

const baseline = process.argv.find(arg => arg.startsWith('--race-days='))?.slice('--race-days='.length)
const chase = !!baseline || process.argv.includes('--chase')
const minutes = Number(process.argv.find(arg => arg.startsWith('--minutes='))?.split('=')[1] ?? 20)
if (![20,30,45].includes(minutes) || (!chase && minutes !== 20)) throw Error('Use --chase with --minutes=20, 30 or 45')
const [, , out, origin = 'http://localhost:5173', indices] = process.argv.filter(a => a !== '--chase' && !a.startsWith('--race-days=') && !a.startsWith('--minutes='))
const road = !baseline && chase && minutes === 20
// The gallery previews a mixture of classifications. In a race these are
// always earned from standings, never assigned by stage number.
const jerseys = ['ygwgpyygpwyggpypwywpy', 'ygwwgyyypwpgypggyppwy']
const kit = {y:'yellow', g:'green', p:'polka', w:'white'}
const tours = [
  ['giro', 'Giro delle Terre', '#f9819e', 'Italia'],
  ['regions', 'Tour des Régions', '#ffbc4c', 'France'],
]
const pad = i => String(i).padStart(2, '0')
const options = JSON.parse(readFileSync(new URL('./views.json', import.meta.url)))
const font = name => readFileSync(new URL('../../public/ride/fonts/' + name + '.woff2', import.meta.url)).toString('base64')
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
mkdirSync(out, { recursive: true })
try {
  const page = await browser.newPage()
  page.on('pageerror', console.error)
  if (origin !== 'sheets') {
    await page.goto(new URL('/tools/grand-tour-review/' + (chase ? 'chase.html' : ''), origin).href)
    await page.waitForFunction(() => typeof window.snap === 'function')
    for (const i of indices ? indices.split(',').map(Number) : Array.from({ length: tours.length * 21 }, (_, n) => n)) {
      const file = join(out, pad(i))
      const photos = chase ? ['-0.jpg','-1.jpg','-2.jpg'] : ['.jpg']
      if (!indices && existsSync(file + '.json') && photos.every(ext=>existsSync(file+ext))) continue
      const before = baseline && JSON.parse(readFileSync(join(baseline, pad(i)+'.json'), 'utf8'))
      const gateReview = before && {
        minutes, jersey: before.jersey, raceLines: true,
        raceDay: [0, 1, 2, before.frames.length-1].map(n=> before.frames[n].metres / before.total),
      }
      const { url, ...meta } = await page.evaluate(([i, opts]) => window.snap(i, opts), [
        i, gateReview || (chase ? { minutes, road, tour: true, jersey: kit[jerseys[Math.floor(i/21)][i%21]] } : options[i]),
      ])
      const images = chase ? meta.frames : [{url}]
      for (const [j, frame] of images.entries()) {
        writeFileSync(file + (chase ? '-' + j + '.jpg' : '.jpg'), Buffer.from(frame.url.split(',')[1], 'base64'))
        delete frame.url
      }
      writeFileSync(file + '.json', JSON.stringify(meta))
      console.log(i, meta.name)
    }
  }
  await page.goto('about:blank')
  for (const [t, [slug, title, tint, country]] of tours.entries()) {
    const cells = []
    for (let j = 0; j < 21; j++) {
      const stem = join(out, pad(t * 21 + j))
      if (!existsSync(stem + '.json')) break
      const { name, raceLines } = JSON.parse(readFileSync(stem + '.json'))
      const photo = readFileSync(stem + (chase ? (minutes === 20 && !baseline ? '-2.jpg' : '-1.jpg') : '.jpg')).toString('base64')
      const timed = raceLines?.filter(l=>l.kind==='sprint'||l.kind==='checkpoint')
      const mark = baseline ? '<small>'+ (timed[0].kind==='checkpoint'?'TT':'S')+' &nbsp; '+timed.map(l=>(l.at/1000).toFixed(2)).join(' / ')+'</small>' : ''
      cells.push(`<figure><img src="data:image/jpeg;base64,${photo}"><figcaption>
        <b>${pad(j + 1)}</b><span>${name}</span>${mark}</figcaption></figure>`)
    }
    if (cells.length !== 21) continue
    const html = `<!doctype html><meta charset="utf-8"><style>
    @font-face{font-family:Barlow;src:url(data:font/woff2;base64,${font('barlow-condensed-latin-700-normal')})}
    @font-face{font-family:Geist;src:url(data:font/woff2;base64,${font('geist-latin-wght-normal')})}
    body{margin:0;padding:40px 42px 32px;background:#10171d;color:#f6f7ed;font:550 22px Geist}
    header,footer{display:flex;align-items:baseline;justify-content:space-between}
    header{border-top:6px solid ${tint};padding:16px 0 24px}
    h1{font:74px/1 Barlow;margin:0} em,b{color:${tint};font-style:normal}
    aside,footer{letter-spacing:3px;text-transform:uppercase;font-size:19px;color:#bfccd0}
    main{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 18px}
    figure{margin:0}img{width:100%;aspect-ratio:16/9;display:block}
    figcaption{height:51px;display:flex;align-items:center;gap:14px;white-space:nowrap}
    figcaption span{overflow:hidden;text-overflow:ellipsis}small{margin-left:auto;font-size:17px;color:${tint}}
    b{font:28px Barlow}footer{margin-top:12px;border-top:1px solid #57616a;padding-top:20px}
    </style><header><h1>${title} <em>2027</em></h1><aside>${country} &nbsp; / &nbsp; 21 stages</aside></header>
    <main>${cells.join('')}</main><footer><em>Rideplanner</em><span>Grand Tours &nbsp; / &nbsp; ${baseline ? 'Sprints &amp; time checks · km' : chase ? 'Rider camera' : 'Stage views'}</span></footer>`
    await page.setViewportSize({ width: 1800, height: 900 })
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({path:join(out, slug + '.jpg'),fullPage:true,quality:94})
  }
} finally {
  await browser.close()
}
