// Bundle the named passages recorded by chase.js. Each entry has a gateway
// frame and a closer view. Files are local so touring the gallery works offline.
import { existsSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'

const folder = process.argv[2]
const refs = JSON.parse(read(new URL('route-photos.json', import.meta.url)))
const all = JSON.parse(read(new URL('passages.json', import.meta.url)))
const requested = process.argv[3] ?? 'tour'
for (const tour of ['tour', 'giro']) {
  if (tour !== requested && requested !== 'both') continue
  const giro = tour === 'giro'
  const start = giro ? 0 : 21
  const places = JSON.parse(read(new URL(giro ? 'giro.json' : 'regions.json', import.meta.url)))
  const sites = all.slice(start, start + 21)
  const jpg = (path) => 'data:image/jpeg;base64,' + read(join(folder, path)).toString('base64')
  const rows = sites.map((site, day) => {
    const i = start + day,
      base = 'tour20/' + String(i).padStart(2, '0')
    const { name, frames, stops, total } = JSON.parse(read(join(folder, base + '.json')))
    const first = 3 + refs.filter((p) => p.stage === i).length
    if (frames.length !== first + stops.length * 2) throw Error('Missing captures ' + i)
    const points = stops.map((p, j) => {
      const n = first + 2 * j
      if (frames[n].metres > p.station || frames[n + 1].metres > p.station || p.station > total) throw Error(p.name)
      return {
        name: p.name,
        km: p.km.toFixed(1),
        pos: p.station / total,
        entrance: jpg(base + '-' + n + '.jpg'),
        close: jpg(base + '-' + (n + 1) + '.jpg'),
      }
    })
    const clip = {
      'gt-napoli': 'Ponte-Real-Ferdinando.mp4',
      'gt-aprica': 'Passo-di-Gavia.mp4',
      'gt-sallanches': 'Ponts-de-la-Caille.mp4',
      'gt-portet': 'Col-du-Tourmalet.mp4',
      'gt-sacre-coeur': 'Paris-Eiffel.mp4',
      'gt-mende': 'Navacelles-descent.mp4',
    }[site.key]
    return {
      name,
      points,
      site: places[day].place,
      note: site.note,
      cirque: site.key === 'gt-mende' && existsSync(join(folder, 'Cirque-de-Navacelles.html')),
      clip: clip && existsSync(join(folder, clip)) ? clip : null,
      gpx: site.gpx,
      mode: site.mode,
      photo: jpg(base + '-2.jpg'),
    }
  })
  const data = JSON.stringify(rows).replaceAll('<', '\\u003c')
  const template = read(new URL('route-gallery.html', import.meta.url), 'utf8')
  const html = giro
    ? template.replaceAll('Tour des Régions', 'Giro delle Terre').replaceAll('#fed970', '#ffa6c8')
    : template
  write(
    join(folder, (giro ? 'Giro' : 'Tour') + '-passage-gallery.html'),
    html.replace('/* DATA */', () => data),
  )
  console.log(
    rows.length,
    'stages',
    rows.reduce((n, r) => n + r.points.length, 0),
    'passages',
  )
}
