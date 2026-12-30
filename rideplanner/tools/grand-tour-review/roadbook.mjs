// Bundle local rider-camera captures and route research for an offline review.
// No engine or browser required. Each day is identified by its game landmark.
import { readFileSync as read, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const [, , directory, destination, thirty, fortyFive] = process.argv
const tours = ['giro', 'regions']
const rows = []
for (const [t, tour] of tours.entries()) {
  const notes = JSON.parse(read(new URL('./' + tour + '.json', import.meta.url)))
  for (const [day, note] of notes.entries()) {
    const rides = [directory, thirty, fortyFive].flatMap((dir, index) => {
      if (!dir) return []
      const stem = join(dir, String(21 * t + day).padStart(2, '0'))
      if (!existsSync(stem + '.json')) throw Error('Missing capture ' + stem)
      const { name, frames, total, sight = note.fraction * total } = JSON.parse(read(stem + '.json'))
      if (frames.length < 3) throw Error('Expected three rider views at ' + stem)
      const images = frames.slice(0, 3).map(({ metres }, i) => ({
        km: (metres / 1000).toFixed(2),
        offset: Math.round(metres - sight),
        src: 'data:image/jpeg;base64,' + read(stem + '-' + i + '.jpg').toString('base64'),
      }))
      return [{ name, total, sight, images, minutes: [20, 30, 45][index] }]
    })
    const extra = []
    const gallery = t === 1 ? 'Tour-passage-gallery.html' : 'Giro-passage-gallery.html'
    if (existsSync(join(dirname(destination), gallery))) {
      extra.push(['Explore this stage', gallery + '#stage-' + (day + 1)])
    }
    if (note.landmark === 'gt-mende' && existsSync(join(dirname(destination), 'Cirque-de-Navacelles.html'))) {
      extra.push(['Cirque de Navacelles · photo comparison', 'Cirque-de-Navacelles.html'])
    }
    rows.push({ rides, extra, ...note })
  }
}
const template = read(new URL('./roadbook.html', import.meta.url), 'utf8')
writeFileSync(
  destination,
  template.replace('/*STAGES*/[]', () => JSON.stringify(rows).replaceAll('<', '\\u003c')),
)
