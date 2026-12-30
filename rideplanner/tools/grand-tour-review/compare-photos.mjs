// Bundle attribution, the original Commons thumbnails and actual chase-camera
// frames together. No external requests are made when the viewer is opened.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2]
const data = (file) => JSON.parse(read(new URL(file, import.meta.url)))
const tours = ['Giro delle Terre', 'Tour des Régions']
const labels = ['Similar direction', 'Other viewpoint', 'Setting only']
const stages = ['giro', 'regions'].flatMap((slug) => data(slug + '.json'))
const photos = data('photographs.json')
const evidence = data('route-photos.json')
const passages = data('passages.json')
const jpeg = (path) => 'data:image/jpeg;base64,' + read(path).toString('base64')
const routeNotes = {
  '01': 'Photographed from the parallel cycle lane.',
  14: 'Photographed from the pavement.',
  '14-2': 'A pedestrian view from the piazza.',
  20: 'Taken on the parallel pedestrian and cycle promenade in Rome.',
  '31-2': 'Winter view with snow.',
  38: 'Winter ski scene at the tunnel mouth. The game shows the summer road.',
}
const source = [
  ['Tour', 'Day', 'Site', 'Viewpoint', 'Comparison', 'File', 'Photographer', 'Licence', 'Licence URL', 'Source'],
]
if (photos.length !== 42 || stages.length !== 42 || new Set(photos.map((p) => p.source)).size !== 42)
  throw Error('Expected 42 distinct photographs')
const rows = stages.map(({ landmark, place, treatment, fraction }, i) => {
  const num = String(i).padStart(2, '0')
  const { angle, view, name, source: url, author, license, link } = photos[i]
  const match = labels['ABC'.indexOf(angle)]
  if (!match || !url.startsWith('https://commons.wikimedia.org/') || !link.startsWith('https://creativecommons.org/'))
    throw Error('Check attribution at ' + num)
  const rides = ['photo20', 'photo30', 'photo45', 'prephoto'].map((dir, k) => {
    const stem = join(root, dir, num)
    const { name, total, frames, sight } = JSON.parse(read(stem + '.json'))
    const n = k === 0 || k === 3 ? 2 : 1
    if (!frames[n] || frames[n].triangles < 10000) throw Error(stem)
    return {
      name,
      approach: sight == null ? null : Math.round(sight - frames[n].metres),
      src: jpeg(stem + '-' + n + '.jpg'),
    }
  })
  const day = String((i % 21) + 1).padStart(2, '0')
  source.push([tours[Math.floor(i / 21)], day, place, match, view, name, author, license, link, url])
  const passage = passages[i]
  if (passage.key !== landmark) throw Error('GPX mismatch ' + num)
  const stem = join(root, 'photo20', num)
  const meta = JSON.parse(read(stem + '.json'))
  const roads = evidence
    .filter((p) => p.stage === i)
    .map((p, j) => {
      const metres = meta.frames[3 + j]?.metres
      const target = p.scaled
        ? meta.total * p.fraction
        : p.passM != null
          ? meta.sight + p.passM - p.toGo
          : meta.total - p.toGo
      if (!Number.isFinite(metres) || Math.abs(target - metres) > 0.1) throw Error('Wrong road frame ' + p.id)
      const station = p.scaled
        ? 'Same fraction of the full stage'
        : p.passM == null
          ? 'Same distance from finish'
          : 'Relative to the landmark pass'
      const match = p.viewError == null ? 'Nearby street' : 'Course direction'
      const view =
        (routeNotes[p.id] ? routeNotes[p.id] + ' ' : '') +
        p.offset +
        ' m from GPX · ' +
        Math.round(p.trackHeading) +
        '° course' +
        (p.viewError == null ? '' : ' · ' + Math.round(Math.abs(p.viewError)) + '° difference') +
        '. ' +
        p.change
      source.push([tours[Math.floor(i / 21)], day, place, match, view, p.id, p.author, p.licence, p.licenceURL, p.page])
      return {
        ...p,
        station,
        match,
        view,
        metres,
        src: jpeg(stem + '-' + (3 + j) + '.jpg'),
        photo: jpeg(join(root, 'route-references', p.id + '.jpg')),
      }
    })
  return {
    passage,
    roads,
    day,
    landmark,
    place,
    treatment,
    match,
    view,
    name,
    url,
    author,
    license,
    link,
    rides,
    photo: jpeg(join(root, 'references', num + '.jpg')),
  }
})
write(
  join(root, 'Reference-photos.csv'),
  '\ufeff' + source.map((row) => row.map((x) => '"' + x.replaceAll('"', '""') + '"').join(',')).join('\r\n'),
)
const payload = JSON.stringify({ rows, tours }).replaceAll('<', '\\u003c')
write(
  join(root, 'Photographic-roadbook.html'),
  read(new URL('photo-viewer.html', import.meta.url), 'utf8').replace('/* DATA */', () => payload),
)
