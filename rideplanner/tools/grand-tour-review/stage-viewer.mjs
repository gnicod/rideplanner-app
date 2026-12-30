// Portable viewer, all 42 stages. The JPG files stay beside the HTML to
// avoid decoding hundreds of images when moving between two stages.
import { readFileSync as read, writeFileSync as write, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const folder = process.argv[2]
const sites = JSON.parse(read(new URL('passages.json', import.meta.url)))
const places = ['giro', 'regions'].flatMap((id) => JSON.parse(read(new URL(id + '.json', import.meta.url))))
// One changed location per stage for stepping through the comparison
// gallery. Match by name so adding a new stop cannot shift a comparison.
const highlights = {
  Redipuglia: 'Watch for three crosses above the long flights of pale stone steps on the right.',
  'Črni Kal':
    'The bell tower leans slightly over the church wall. A dry-stone terrace and olive trees line the opposite verge.',
  'Nervesa della Battaglia': 'Look through the roofless arches of Sant’Eustachio above the vineyards on the left.',
  'Forlì · Porta Schiavonia':
    'The approach frames Porta Schiavonia and its brick walls on the left. The road passes beside the gate.',
  Tolentino: 'Follow the four dials up the clock tower on the right, from the calendar to the moon phase.',
  'Chieti · Fonte dei Cannelli':
    'The opening between houses reveals the three spouts of the wash-house below its central shield.',
  Cansano: 'Look above the striped awnings for shuttered windows, iron balconies and the bell tower.',
  'Ponte Real Ferdinando':
    'The rider crosses the Garigliano on Via Appia. The pedestrian bridge runs parallel, about 26 m to the right. Follow its chains from the stone columns down to the centre of the span.',
  'Terracina · Giove Anxur':
    'The long row of vaults sits above the rocky slope on the right, with a clear view between the trees.',
  'Tivoli · Tempio di Vesta': 'The open side of the temple reveals the remaining columns above the rocky promontory.',
  'Città di Castello': 'Look left for the small steam locomotive beside Villa Garavelle, just behind the fence.',
  'Castelnuovo di Garfagnana': 'The entrance below the gallery opens onto the stone frontage of the Rocca Ariostesca.',
  Collecchio: 'The garden gate and the three arches of Villa Paveri Fontana face the approach across the square.',
  Lecco: 'On Ponte Kennedy, look past the lampposts to the sailboats and the lakeside buildings on the left.',
  'Cernusco sul Naviglio':
    'The garden wings are shortened so you can see the central arcades of Villa Alari from the road.',
  'Passo di Gavia': 'Red shutters, the timber balcony and café umbrellas mark Rifugio Bonetta on the left.',
  'Ponte Visconteo':
    'The road threads between broken brick towers. Look through the side arches towards the tree-lined banks of the Mincio.',
  Stenico: 'The castle steps up the wooded outcrop on the right, above the village roofs.',
  'Borgo Valsugana': 'The keep of Castel Telvana rises behind the lower houses and arcades of the town.',
  'Pinzano al Tagliamento':
    'The trees sit behind the benches, leaving a clear view of the central balcony of Palazzo Savorgnan-Rizzolati.',
  'Piazza Venezia': 'Look left across the steps of the Vittoriano for the bronze figures and the marble colonnade.',
  'Melrose Abbey': 'Look through the sandstone arches on the left. The open tracery frames the sky as you pass.',
  'Morecambe Bay': 'Boats and fishing stakes mark the tidal channels beyond the low parapet on the right.',
  Rhigos: 'Look for the ice-cream van at the roadside pull-off as the road climbs through open moorland.',
  Barfleur: 'The fishing boats now sit beside a working quay with lamps and pots along the harbour edge.',
  Ploërmel: 'The astronomical clock is brought forward from its courtyard so you can see the dials from the street.',
  Redon: 'The pontoons project from the right bank below the line of waterfront buildings.',
  Cheverny: 'The garden front turns towards the approach. Look for the five slate roofs above the hedges.',
  'Nevers · Loire': 'Watch the river through the sequence of low stone arches on the right.',
  'Col du Berthiand': 'A roofed information board and stacked timber mark the edge of the forest at the pass.',
  'Le Salève':
    'The lookout on the Grand Piton sits on a rocky ledge to the left. Its distance from the road is compressed.',
  Serraval: 'The open timber shed reveals the cider press beside the orchard.',
  Roybon: 'The small bronze figure holding a torch has been enlarged so it stands out across the square.',
  Largentière: 'A double flight of stairs leads up to the square tower between two turrets.',
  'Mont Aigoual': 'Follow the fence on the left to the granite observatory and its rooftop instruments.',
  Najac: 'A long ridge of layered rock carries the castle above the houses on the right.',
  'Lacroix-Falgarde': 'Look across the parapet to the iron trusses of the old crossing.',
  Aurignac: 'The cylindrical keep rises above the lower walls, with the foreground opened up to the terrace.',
  Nay: 'Look for the tall arched openings behind the market stalls on the square.',
  Arette: 'The pink pelota wall faces the open court on the left, with spectators along its stepped edge.',
  Eauze: 'The vineyard yard includes a copper still and oak barrels inspired by the local distilleries.',
  'Place de l’Étoile':
    'The Arc stays to the left. Beyond the chains around its base, trees and mansard roofs frame the avenues.',
}
let frames = 0,
  stops = 0
const stages = sites.map((site, i) => {
  const num = String(i).padStart(2, '0')
  const base = 'Grand-rides/'
  const variants = {}
  let comparison
  let sequence
  let jersey
  for (const duration of [20, 30, 45]) {
    const path = base + duration + '/' + num
    const ride = JSON.parse(read(join(folder, path + '.json')))
    const first = ride.frames.length - 2 * ride.stops.length
    if (first < 3 || !ride.stops.length) throw Error(path)
    for (const [j, frame] of ride.frames.entries()) {
      const file = path + '-' + j + '.jpg'
      if (!(
        frame.metres >= 0 &&
        frame.metres <= ride.total &&
        frame.triangles > 10000 &&
        statSync(join(folder, file)).size > 10000
      ))
        throw Error(file)
      frames++
    }
    const names = ride.stops.map((p) => p.name)
    if (sequence && sequence.join('|') !== names.join('|')) throw Error(path)
    if (duration === 20 && existsSync(join(folder, base, 'previous', num + '.json'))) {
      const prefix = base + 'previous/' + num
      const previous = JSON.parse(read(join(folder, prefix + '.json')))
      const start = previous.frames.length - 2 * previous.stops.length
      const featured = names.findIndex((name) => Object.hasOwn(highlights, name))
      if (featured === -1) throw Error('No featured passage in ' + path)
      const photos = names.map((name, j) => {
        const index = previous.stops.findIndex((p) => p.name === name)
        if (index < 0) return null
        const n = start + 2 * index + 1
        const before = previous.frames[n].metres
        if (Math.abs(before - ride.frames[first + 2 * j + 1].metres) > 0.1) return null
        const file = prefix + '-' + n + '.jpg'
        statSync(join(folder, file))
        return file
      })
      if (!photos[featured]) throw Error('No matching rider view for ' + names[featured])
      comparison = { photos, featured: featured + 1 }
    }
    sequence = names
    jersey = ride.jersey
    variants[duration] = {
      path,
      first,
      name: ride.name,
      km: (ride.total / 1000).toFixed(1),
      locations: ride.stops.map((p) => ({ name: p.name, km: p.km.toFixed(1), note: highlights[p.name] })),
    }
  }
  stops += sequence.length
  const old = base + 'before/' + num + '-2.jpg'
  statSync(join(folder, old))
  return { variants, old, jersey, comparison, place: places[i].place, url: site.gpx, mode: site.mode, note: site.note }
})
const viewer = read(new URL('stage-viewer.html', import.meta.url), 'utf8')
  .replace('<!-- VIDEO -->', existsSync(join(folder, 'Maillots.mp4')) ? '<a href="Maillots.mp4">Watch 40 s ▶</a>' : '')
  .replace(
    '<!-- CROSSING -->',
    existsSync(join(folder, 'Ponte-Real-Ferdinando.mp4'))
      ? '<a href="Ponte-Real-Ferdinando.mp4">Ride across the Garigliano ▶</a>'
      : '',
  )
  .replace('/* DATA */', () => JSON.stringify(stages).replaceAll('<', '\\u003c'))
write(join(folder, 'Grand-rides.html'), viewer)
if (stages.every((s) => s.comparison)) write(join(folder, 'Stage-comparisons.html'), viewer)
console.log({ frames, stops, stages: stages.length })
