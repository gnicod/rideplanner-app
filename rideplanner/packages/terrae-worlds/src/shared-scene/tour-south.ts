import type { Passage, PassageKit } from './tour-passage'
import * as details from './tour-details'

// Fractions are cumulative horizontal distance on the 2027 stage GPX, with
// town centres projected onto the road and mountain passes at local crests.
// https://www.cyclingstage.com/tour-de-france-2027-gpx/
// https://www.letour.fr/en/parcours-general
const slate = '#454855'
const limestone = '#e6d3ac'
const tile = '#a24f39'
const dark = '#35383d'

export const south: Record<number, Passage[]> = {
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-15-2027/
  15: [
    { at: 0.24643, name: 'Naucelle', build: details.anglais, side: -1, scene: 'village', wall: '#bc9473', roof: slate }, // 41.61 km
    { at: 0.40546, name: 'Rieupeyroux', scene: 'town', wall: '#c7b49b', roof: slate }, // 68.46 km
    { at: 0.5326, name: 'Villefranche-de-Rouergue', scene: 'river', side: 1 }, // 89.92 km
    {
      // 112.28 km. Square early keep and taller round donjon on the ridge.
      // https://www.tourisme-aveyron.com/fr/diffusio/patrimoine-culturel-visites/forteresse-royale-de-najac-najac_TFO18778650928
      at: 0.665,
      name: 'Najac',
      scene: 'village',
      side: 1,
      wall: '#c2a184',
      roof: slate,
      build({ box: site, prop }) {
        const box = details.elevation(site, 25, 29, 0.61, 6, 0.94)
        const stone = '#b29a7d'
        // A long shale ridge descends from the donjon into the village.
        // Overlapping strata hide the old rectangular end of the pedestal.
        for (let i = -8; i <= 8; i++) {
          const x = i * 3.47,
            height = 10.4 - 1.42 * Math.max(0, Math.abs(i) - 4)
          box(x, 27, (height - 2) / 2, 4.52, height + 2, 14, '#897866', -0.15 * Math.sign(i))
          for (let j = 0; j < 3; j++) {
            const h = height * (0.84 - j * 0.21) + 0.53 * Math.sin(i + j)
            box(
              x + 0.58 * Math.cos(i + j),
              19 - j * 1.41,
              h / 2 - 0.62,
              4.48,
              h + 1.52,
              3.98,
              ['#95836c', '#a99a85', '#998d71'][j],
              0.16 * Math.sin(i + 3 * j),
              0.18 * Math.cos(i),
            )
          }
        }
        for (const x of [-19, 20]) {
          site(x, 18, 2.44, 7.87, 6.12, 6.25, '#d7b48e')
          for (let j = 0; j < 5; j++) site(x, 18, 5.75 + j * 0.49, 8.35 - j * 1.57, 0.57, 6.91, slate)
          for (const s of [-1, 1]) {
            site(x + s * 1.82, 14.82, 3.82, 1.22, 1.61, 0.21, dark)
            site(x + s * 1.82, 14.65, 2.9, 1.54, 0.21, 0.33, limestone)
          }
        }
        box(0, 25, 13, 30, 8, 8, stone)
        for (let u = -14; u <= 14; u += 2) box(u, 21.6, 17.45, 1, 1, 1.2, limestone)
        for (const [u, top] of [
          [-11, 22],
          [8, 30],
        ]) {
          box(u, 22, top / 2 - 1, 8, top + 2, 8, stone)
          if (u > 0) {
            box(u, 22, top / 2 - 1, 5, top + 2, 10, stone)
            box(u, 22, top / 2 - 1, 10, top + 2, 5, stone)
            box(u, 22, top - 0.8, 9.5, 0.6, 10.4, limestone)
          }
          for (const v of [-1.6, 1.6]) box(u + v, u > 0 ? 16.94 : 17.94, top - 5, 0.32, 4, 0.16, dark)
          for (let j = -3; j <= 3; j += 2) box(u + j, 18, top + 0.55, 1, 1.2, 1.4, stone)
        }
        for (let i = 0; i < 10; i++) prop('rock', -18 + i * 4, 14 + (i % 3), 2.4 + (i % 2))
        prop('broadleaf', -31, 26, 1.1)
        prop('broadleaf', 26, 18, 1.5)
      },
    },
    { at: 0.74504, name: 'Laguépie', scene: 'bridge', side: 1 }, // 125.79 km, Aveyron
  ],
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-16-2027/
  16: [
    { at: 0.26132, name: 'Portet-sur-Garonne', scene: 'river', side: -1 }, // 8.55 km
    { at: 0.34115, name: 'Pinsaguel', scene: 'town', wall: '#da9579', roof: tile }, // 11.16 km
    {
      at: 0.45702,
      name: 'Lacroix-Falgarde',
      build: details.lacroix,
      side: 1,
      scene: 'village',
      wall: '#e1b09c',
      roof: tile,
    }, // 14.95 km
    {
      // 24.29 km, just over the crest at the round tank in the recreation ground.
      // https://www.openstreetmap.org/way/63704561
      // https://metropole.toulouse.fr/sites/toulouse-fr/files/2024-09/aap_pech_david.pdf
      at: 0.74255,
      name: 'Pech David',
      scene: 'park',
      side: 1,
      build({ box, prop }) {
        const white = '#e7e6da'
        // A chord per vertical rib of the cylindrical tank.
        for (let u = -7; u <= 7; u++) {
          const depth = 2 * Math.sqrt(58 - u * u)
          box(u, 23, 7, 1.02, 15, depth, u % 2 ? white : '#d4d7cc')
          box(u, 23, 14.7, 1.03, 0.45, depth + 0.4, '#a3a8a2')
        }
        for (const u of [-4, 0, 4]) {
          box(u, 23, 17, 0.18, 5, 0.18, dark)
          box(u, 23, 19.5, 0.55, 1.7, 0.45, white)
        }
        for (const u of [-20, 17, 26]) {
          prop('bench', u, 10)
          prop('walker', u + 2, 8)
          prop('broadleaf', u + 3, 17, 0.9)
        }
      },
    },
  ],
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-17-2027/
  17: [
    { at: 0.12572, name: 'Carbonne', scene: 'river', side: -1 }, // 23.32 km
    { at: 0.32263, name: 'Aurignac', build: details.comtal, side: 1, scene: 'village', wall: limestone, roof: tile }, // 59.85 km
    { at: 0.44532, name: 'Boulogne-sur-Gesse', scene: 'town', wall: '#f5cb92', roof: tile }, // 82.61 km
    {
      // 109.92 km, the covered market on the right, across from the mairie.
      // https://www.openstreetmap.org/way/286384751
      at: 0.59255,
      name: 'Trie-sur-Baïse',
      scene: 'town',
      side: 1,
      wall: '#f3d9ac',
      roof: tile,
      build({ box, prop }) {
        for (const d of [11, 21]) {
          for (let u = -16; u <= 16; u += 4) {
            box(u, d, 2.4, 0.32, 5.2, 0.32, '#3e5a56')
            box(u, d, 0.32, 0.62, 0.7, 0.62, limestone)
          }
          box(0, d, 4.9, 33, 0.45, 0.55, '#3e5a56')
        }
        for (let j = 0; j < 5; j++) box(0, 16, 5.4 + j * 0.45, 35, 0.48, 13 - j * 2.6, tile)
        for (let j = -2; j <= 2; j++) {
          prop('stall', j * 6, 13.5, 1, j % 2 ? '#f5bd49' : '#b34436')
          prop('walker', j * 6 + 1, 8.2)
          prop('pot', j * 6 - 1, 9.5)
        }
      },
    },
    { at: 0.76328, name: 'Vic-en-Bigorre', scene: 'town', wall: '#e6c19a', roof: slate }, // 141.59 km
  ],
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-18-2027/
  18: [
    { at: 0.08898, name: 'Nay', build: details.nay, side: 1, scene: 'town', wall: limestone, roof: slate }, // 15.43 km
    { at: 0.2845, name: 'Col du Soulor', scene: 'pass', side: -1, build: soulor }, // 49.33 km
    { at: 0.50058, name: 'Luz-Saint-Sauveur', scene: 'village', side: 1, build: luz, wall: '#d8cfc0', roof: slate }, // 86.8 km
    { at: 0.6078, name: 'Col du Tourmalet', scene: 'pass', side: 1, build: tourmalet }, // 105.39 km
    { at: 0.8046, name: 'Hourquette d’Ancizan', scene: 'pass', side: -1, build: ancizan }, // 139.50 km
  ],
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-19-2027/
  19: [
    { at: 0.15815, name: 'Saint-Jean-le-Vieux', scene: 'village', wall: '#fff3de', roof: tile }, // 25.27 km
    { at: 0.2771, name: 'Col de Burdincurutcheta', scene: 'pass', side: 1, build: burdin }, // 44.28 km
    { at: 0.33242, name: 'Col de Bagargui', scene: 'pass', side: -1, build: iraty }, // 53.11 km
    { at: 0.5948, name: 'Col de Soudet', scene: 'pass', side: -1, build: soudet }, // 95.05 km
    { at: 0.73222, name: 'Arette', build: details.pelota, side: -1, scene: 'village', wall: '#f3eddd', roof: slate }, // 116.98 km
    { at: 0.8846, name: 'Col de Marie Blanque', scene: 'forest', side: 1, build: marieBlanque }, // 141.33 km
  ],
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-20-2027/
  20: [
    { at: 0.06787, name: 'Plaisance du Gers', scene: 'village', wall: '#e0b78d', roof: tile }, // 13.41 km
    { at: 0.24757, name: 'Eauze', side: 1, build: details.eauze, scene: 'vineyard', wall: '#f0ce99', roof: tile }, // 48.92 km
    { at: 0.55074, name: 'Casteljaloux', scene: 'town', wall: limestone, roof: tile }, // 108.82 km
    { at: 0.74938, name: 'La Réole', build: details.rouergue, scene: 'river', side: -1 }, // 148.07 km, Garonne
    {
      // 161.75 km. The D670 passes beside the gate, 19 m to its east.
      // https://www.openstreetmap.org/way/501388836
      at: 0.81863,
      name: 'Sauveterre-de-Guyenne',
      scene: 'town',
      side: -1,
      wall: limestone,
      roof: tile,
      build({ box, prop }) {
        const ochre = '#c9ad82'
        for (const sign of [-1, 1]) {
          box(sign * 3.5, -17, 4, 3, 10, 6, ochre)
          box(sign * 4.5, -14, 3, 1.2, 8, 2, '#bda177')
          box(sign * 10, -18, 1.8, 10, 5, 1.6, ochre)
          for (let i = 0; i < 5; i++) box(sign * (2.9 - 0.2 * i), -17, 5.4 + i * 0.7, 2, 0.75, 6.2, limestone)
          prop('cypress', sign * 18, -15, 1.2)
          prop('pot', sign * 6, -10)
        }
        box(0, -17, 11, 10, 5.4, 6, ochre)
        box(0, -17, 13.7, 10.4, 0.45, 6.4, limestone)
        for (const u of [-3, 0, 3]) box(u, -13.94, 11, 0.35, 1.9, 0.18, dark)
        for (let j = 0; j < 5; j++) box(-4 + 2 * j, -14.5, 14.4, 1.1, 1.1, 1.1, ochre)
      },
    },
  ],
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-21-2027/
  21: [
    {
      // 19.75 km, château left of the eastbound avenue. Slate pavilions and gold gates.
      at: 0.16935,
      name: 'Versailles',
      scene: 'city',
      side: -1,
      wall: limestone,
      roof: slate,
      build({ box, prop }) {
        const gilt = '#dfb74a'
        for (const u of [-18, 0, 18]) {
          box(u, -31, 7, 18, 16, 10, limestone)
          box(u, -31, 15, 18.5, 1, 11, '#faf0cf')
          for (let i = 0; i < 4; i++) box(u, -31, 16 + i, 18.3 - i * 1.6, 1.1, 10 - i * 1.5, slate)
          for (const v of [-6, -3, 0, 3, 6]) {
            for (const y of [4, 11]) box(u + v, -25.9, y, 1.5, 4.4, 0.35, '#485564')
            box(u + v, -25.7, 13.4, 2.1, 0.3, 0.4, '#fff0d4')
          }
          box(u, -31, 19.7, 13, 0.45, 0.5, gilt)
        }
        for (let u = -20; u <= 20; u++) {
          const h = 4 + 2 * Math.exp((-u * u) / 24)
          box(u, -12, h / 2, 0.14, h, 0.14, '#433d38')
          box(u, -12, h, 0.32, 0.62, 0.32, gilt)
        }
        for (const y of [0.5, 3.6]) box(0, -12, y, 40, 0.25, 0.26, gilt)
        for (const u of [-21, -6, 6, 21]) {
          box(u, -12, 2.6, 1.6, 5.8, 1.6, limestone)
          box(u, -12, 5.6, 1.9, 0.5, 1.9, gilt)
          prop('lamp', u, -9)
        }
      },
    },
    {
      // 41.26 km, first passage around the obelisk, 43 m on the left.
      at: 0.35389,
      name: 'Place de la Concorde',
      scene: 'city',
      side: -1,
      build(kit) {
        const { box, prop } = kit
        details.fountains(kit)
        box(0, -23, 1.6, 6, 4, 6, '#ab9282')
        box(0, -23, 4, 5, 1, 5, limestone)
        for (let j = 0; j < 15; j++) {
          const w = 3.2 - j * 0.09
          box(0, -23, 5.2 + j * 1.45, w, 1.49, w, '#d4ae89')
        }
        for (let j = 0; j < 5; j++) box(0, -23, 26.4 + j * 0.42, 2 - j * 0.4, 0.44, 2 - j * 0.4, '#edc249')
        for (const u of [-28, -14, 14, 28]) prop('lamp', u, -11, 1.5)
      },
    },
    {
      // 50.2 km, second turn around the Arc. Keep the centre of the roundabout to the left.
      at: 0.43053,
      name: 'Place de l’Étoile',
      scene: 'city',
      side: -1,
      build({ box: site, prop }) {
        // The large arch should read from the incoming avenue. Tilt the
        // monument into the approach, while keeping the lamps on the kerb.
        const box = details.elevation(site, -33, -28, -1.03, 9, 0.93)
        // The skyline on the far side of the roundabout is a series
        // of short mansard blocks split by tree-lined radial avenues.
        for (let j = -4; j <= 4; j++) {
          const u = j * 15,
            edge = -77 + 0.008 * u * u
          const bay = details.elevation(site, 0, edge, -0.016 * u, u)
          const stone = ['#e1cfb1', '#e9d8bd', '#d0bfa5'][(j + 6) % 3]
          site(u, -44, -0.75, 16.15, 1.57, 35, '#b8af9e')
          if (j === -2 || j === 2) {
            site(u, edge, -0.49, 13.42, 0.95, 57, '#71737b')
            prop('casa-tall', u, -103, 1.82, 1, 0, -0.71)
          } else {
            const h = 14.85 + 1.23 * Math.cos(j * 2.7)
            bay(0, -6, h / 2 - 2, 15.91, h + 4, 12, stone)
            bay(0, -6, h + 1, 16.14, 2.26, 12.2, slate)
            bay(0, -6, h + 2.6, 15.73, 1.16, 9.05, slate)
            for (const x of [-5.7, -2.85, 0, 2.85, 5.7]) {
              for (let k = 0; k < 4; k++) bay(x, 0.05, h - 2.05 - 3.23 * k, 1.37, 2.18, 0.16, '#435563')
              bay(x, 0.15, h + 1.05, 1.44, 1.7, 0.43, limestone)
              bay(x, 0.4, h + 1.06, 0.94, 1.27, 0.16, dark)
            }
            for (const y of [h - 10, h - 3.31, h]) {
              bay(0, 0.41, y, 15.95, 0.34, 1.22, limestone)
              if (y < h) bay(0, 0.9, y + 0.73, 15.95, 0.25, 0.19, dark)
            }
            bay(5.41, -5.66, h + 3, 1.36, 3.54, 1.31, stone)
          }
          prop('broadleaf', u - 5, edge + 9.4, 1.48, 1, j, -0.21)
          prop('broadleaf', u + 5, edge + 12.6, 1.34, 1, j * 2.3, -0.17)
          prop('lamp', u, edge + 17, 1.48)
        }
        const carved = '#dec59f'
        for (let i = 0; i < 17; i++) {
          const a = ((i + 0.5) * Math.PI) / 17
          box(5.5 * Math.cos(a), -25.75, 18 + 5.5 * Math.sin(a), 1.01, 1.01, 0.71, '#fff0cf', a)
        }
        for (const s of [-1, 1]) {
          // Sculpted groups over a stepped plinth, shields and relief frieze.
          const x = 10 * s
          box(x, -25.03, 4.41, 7.61, 0.84, 2.31, limestone)
          for (let j = -1; j <= 1; j++) {
            const u = x + j * 1.76,
              y = 10.21 - Math.abs(j) * 1.94
            box(u, -24.86, (y + 4.41) / 2, 1.29, y - 4.41, 1.03, carved, j * 0.22)
            box(u, -24.91, y + 0.56, 1.14, 1.24, 1.03, limestone)
            box(u, -24.9, y - 1.09, 2.26, 0.71, 0.96, limestone, j * 0.62)
          }
          for (const k of [-1, 1]) {
            box(x + 1.32 * k, -24.94, 12.12, 4.42, 1.15, 0.84, carved, 0.71 * k)
            box(x + 1.96 * k, -25.11, 11.86, 3.41, 0.84, 0.61, limestone, 0.39 * k)
          }
          box(x, -25.5, 17.42, 6.54, 2.67, 0.88, carved)
          for (let j = -2; j <= 2; j++) box(x + j * 1.13, -24.98, 17.31, 0.61, 1.82, 0.31, limestone, j * 0.14)
          box(x, -25.69, 20.18, 7.24, 0.54, 0.91, '#fff5d8')
          box(x, -25.25, 2.73, 10.36, 0.41, 1.55, limestone)
        }
        for (let i = -13; i <= 13; i++) box(i * 1.06, -25.71, 26, 0.64, 1.83, 0.46, i % 2 ? carved : limestone)
        for (let i = -9; i <= 9; i++) {
          const u = i * 3.2,
            d = -9.8 - 0.037 * u * u
          site(u, d, 0.73, 0.23, 1.62, 0.23, dark)
          site(u, d, 1.57, 0.39, 0.2, 0.39, '#cca961')
          if (i < 9)
            site(
              u + 1.6,
              -9.8 - 0.037 * (u + 1.6) ** 2,
              1.07,
              Math.hypot(3.2, 0.237 * (u + 1.6)),
              0.11,
              0.13,
              dark,
              0,
              Math.atan(0.074 * (u + 1.6)),
            )
        }
        for (const s of [-1, 1]) {
          box(s * 10, -33, 11, 10, 24, 14, limestone)
          box(s * 10, -33, 1, 11, 2.6, 15, '#bca583')
          box(s * 10, -25.9, 10, 6.4, 12, 1, '#ccb998')
          for (let i = 0; i < 8; i++) {
            const r = Math.sqrt(25 - (i * 0.66) ** 2)
            box((s * (5 + r)) / 2, -33, 18 + i * 0.66, 5.1 - r, 0.7, 14, limestone)
          }
          prop('lamp', s * 22, -13, 1.4)
        }
        box(0, -33, 27, 30, 8.3, 14, limestone)
        for (const y of [24, 28, 31]) box(0, -33, y, 31, 0.75, 15, '#fff2d6')
        for (let j = -6; j <= 6; j++) box(2.2 * j, -25.8, 29.5, 1.6, 1.5, 0.5, '#c3ad89')
      },
    },
  ],
}

const timber = '#885337'
const granite = '#a59b8c'
const cream = '#fff1d2'
const pine = '#27534c'

// Timber lookout, stone retaining walls and the chalet on the left when
// climbing from Ferrières. The pull-off is shortened to keep it on the bend.
// https://www.paysdenay.fr/item/725-projet-col-du-soulor
// https://www.openstreetmap.org/way/193639716
function soulor({ box, prop }: PassageKit) {
  box(2, -19, 1, 16, 5, 11, granite)
  box(2, -19, 5.2, 16, 3.6, 11, cream)
  for (let j = 0; j < 8; j++) box(2, -19, 7 + j * 0.49, 16 - 2 * j, 0.52, 11, cream)
  for (const sign of [-1, 1]) box(2 + sign * 4.5, -19, 8.84, 10.28, 0.43, 13, slate, -sign * 0.455)
  for (const u of [-4, -1, 2, 5, 8]) {
    box(u, -13.46, 5.15, 2.2, 2.64, 0.21, timber)
    box(u, -13.34, 5.15, 1.94, 2.32, 0.14, '#35505a')
    box(u, -13.27, 5.15, 0.12, 2.4, 0.1, cream)
  }
  box(2, -13.4, 1.6, 4.1, 3.3, 0.36, dark)
  box(2, -11.8, 3.36, 18, 0.43, 4, timber)
  for (let u = -7; u <= 11; u += 1.5) {
    box(u, -9.93, 4.1, 0.12, 1.3, 0.14, dark)
    if ((u + 7) % 4.5 === 0) box(u, -10.2, 1.28, 0.38, 4, 0.38, timber)
  }
  box(2, -9.93, 4.72, 18.3, 0.17, 0.21, timber)
  for (const u of [-3, 4, 6]) prop('walker', u, -11, 1, 1, 0.2 * u, 3.57)
  for (const sign of [-1, 1]) {
    box(-18 + sign * 1.75, -9, 1.58, 0.2, 3.47, 0.25, timber)
    for (let j = 0; j < 5; j++) box(15 * sign + j * 3 * sign, -12, 0.36, 3.2, 1.13, 0.67, granite)
  }
  box(-18, -9, 2.32, 3.44, 1.76, 0.31, pine)
  box(-18, -9, 3.32, 4.3, 0.24, 1.26, slate)
  prop('walker', -19, -7.3)
  prop('van', -29, -17, 1.13, '#d6d8d1')
  prop('bench', 18, -9)
  prop('cow', 30, -19, 1.13, 1, 1.6)
}

// Saint-André. The enclosure, clock keep and paired bell openings are
// brought forward from the square south of the D918.
// https://www.luz-tourisme.com/offres/eglise-fortifiee-dite-des-templiers-luz-saint-sauveur-fr-5705293/
// https://www.openstreetmap.org/way/91588250
function luz({ box, prop }: PassageKit) {
  const ash = '#b7aa91'
  box(1, 25, 5, 23, 14, 11, ash)
  // The church's steep stepped bell gable faces the approaching rider.
  for (let j = 0; j < 8; j++) box(1, 25, 12.35 + j * 0.72, 23.7, 0.76, 11.6 - j * 1.4, slate)
  for (let j = 0; j < 9; j++) box(-11, 25, 12.35 + j * 0.85, 1.6, 0.9, 12 - j * 1.3, ash)
  box(-11, 25, 5.75, 1.6, 12.7, 12, ash)
  for (const d of [23.45, 26.55]) {
    box(-11.89, d, 12.2, 0.29, 3.54, 1.68, dark)
    box(-11.89, d, 14.11, 0.29, 0.44, 1.22, dark)
    box(-12, d, 11.87, 0.24, 1.06, 0.78, '#99703f')
    box(-12, d, 11.3, 0.24, 0.22, 1.21, '#d2ad67')
  }
  for (const [u, h] of [
    [-13, 10],
    [9, 18],
  ]) {
    box(u, 16, h / 2 - 1, 6.7, h + 2, 6.7, ash)
    for (let i = 0; i < 6; i++) box(u, 16, h + i * 0.65, 7.6 - i * 1.24, 0.68, 7.6 - i * 1.24, slate)
    for (const y of [5.8, 9.1, 12.5].filter((v) => v < h)) {
      box(u - 3.4, 16, y, 0.2, 1.67, 0.38, dark)
      box(u, 12.61, y, 0.34, 1.55, 0.14, dark)
    }
  }
  box(9, 12.56, 16, 2.8, 2.8, 0.34, dark)
  box(9, 12.36, 16, 2.41, 2.41, 0.13, cream)
  box(9, 12.23, 16.4, 0.12, 0.97, 0.17, dark)
  box(9.36, 12.22, 16.17, 0.93, 0.13, 0.16, dark, 0.47)
  for (const sign of [-1, 1]) {
    box(sign * 9, 11, 1.9, 14, 5.5, 1.1, granite)
    box(sign * 16, 20, 1.9, 1.1, 5.5, 19, granite)
    for (let j = 0; j < 7; j++) {
      box(sign * (3 + 2 * j), 11, 5, 1.07, 0.97, 1.16, ash)
      box(sign * 16, 12 + j * 2.6, 5, 1.14, 0.97, 1.42, ash)
    }
    prop('broadleaf', sign * 23, 14, 0.9)
    prop('pot', sign * 2.8, 9.67)
    prop('lamp', sign * 14, 8)
  }
  box(0, 11, 4.37, 4.8, 1.28, 1.25, granite)
  box(0, 11, 5.07, 5.2, 0.32, 1.65, slate)
  prop('walker', -1, 9)
  prop('walker', 1, 8.5)
}

// Luz–Barèges is the ascent. Maison Octave stands on the right, with
// the silver cyclist on the left before the road turns towards La Mongie.
// https://www.openstreetmap.org/node/1635143971
// https://www.openstreetmap.org/node/1836590156
// https://commons.wikimedia.org/wiki/File:Le_col_du_Tourmalet_réaménagé_en_2023.jpg
function tourmalet({ box, prop }: PassageKit) {
  const jade = '#145746'
  const stone = '#918b83'
  box(2, 16, 2.45, 19, 7.7, 10, stone)
  box(10, 23, 2.2, 12, 8.3, 8.4, stone)
  for (const sign of [-1, 1]) {
    for (const u of [-3, 7]) box(u, 16 + sign * 2.8, 8.45, 7.63, 0.39, 10.25, slate, -sign * 0.71, -Math.PI / 2)
    box(10 + sign * 3.21, 23, 8.1, 7.83, 0.38, 9.5, slate, -sign * 0.54)
  }
  for (let j = 0; j < 8; j++) {
    box(2, 16, 6.61 + j * 0.58, 19, 0.62, 10 - j * 1.24, stone)
    box(-7.62, 16, 6.56 + j * 0.7, 0.64, 0.74, 10.83 - j * 1.32, cream)
  }
  for (const u of [-5, -1.5, 2, 5.5, 9]) {
    box(u, 10.93, 2.83, 2.04, 3.25, 0.25, '#23343a')
    box(u, 10.78, 4.26, 2.3, 0.24, 0.42, jade)
    for (let i = 0; i < 4; i++) box(u, 10.89, 4.52 + i * 0.24, 2.07 - i * i * 0.13, 0.26, 0.29, jade)
  }
  for (const d of [13, 16, 19]) {
    box(-7.62, d, 3, 0.36, 3.2, 1.91, '#203b41')
    box(-7.66, d, 4.67, 0.47, 0.53, 1.75, jade)
    box(-8, d, 7.11, 0.21, 1.74, 1.07, dark)
    for (const sign of [-1, 1]) box(-8, d + sign * 0.84, 7.08, 0.22, 1.73, 0.54, jade)
  }
  box(-8.04, 16, 8.86, 0.22, 0.52, 4.04, tile)
  box(2, 9.38, 0.2, 21, 2.02, 3.4, stone)
  for (let i = -8; i <= 12; i += 2) box(i, 7.78, 1.71, 0.16, 1.08, 0.19, timber)
  for (const y of [1.65, 2.23]) box(2, 7.78, y, 20.29, 0.15, 0.16, timber)
  prop('umbrella', -8, 9.2, 1.18, '#b23736', 0, 1.18)
  for (const u of [-6, -2, 3, 5, 8]) prop('walker', u, 9.19, 1, 1, u, 1.22)
  for (const u of [-26, -15, 21, 36]) {
    for (let i = 0; i < 6; i++) box(u, 6.8, i * 0.65 + 0.25, 0.16, 0.68, 0.16, i % 2 ? '#cf382a' : cream)
    prop('fan', u + 2, 7, 1, '#f5ce31')
    prop('fan', u + 3, 7.3, 1, '#e4593f')
  }

  // Original faceted climber, enlarged for the short course. All segments
  // share one local tangent to keep the wheels round on the ramp.
  const pedestal = -12.15
  const steel = '#f7fbff',
    glint = '#fffce7',
    frame = '#899da7'
  const bar = (x: number, y: number, x2: number, y2: number, t: number, c: string, z = 0) =>
    box(
      z,
      pedestal + (x + x2) / 2,
      (y + y2) / 2,
      Math.hypot(x2 - x, y2 - y) + 0.04,
      t,
      t,
      c,
      Math.atan2(y2 - y, x2 - x),
      -Math.PI / 2,
      'alloy',
    )
  box(0, pedestal, 0.26, 2.5, 1.62, 6.6, granite)
  box(0, pedestal, 1.11, 2.7, 0.19, 6.83, '#ded5bd')
  box(0, pedestal, 0.97, 2.6, 0.11, 6.7, '#64666a')
  box(-1.26, pedestal, 0.48, 0.07, 0.53, 1.26, '#644733')
  for (const x of [-1.46, 1.46]) {
    for (let i = 0; i < 20; i++) {
      const t = (i * Math.PI) / 10,
        a = t + Math.PI / 10
      const u = x + Math.cos(t),
        y = 2.25 + Math.sin(t)
      bar(u, y, x + Math.cos(a), 2.25 + Math.sin(a), 0.135, frame)
      if (i % 2 === 0) bar(x, 2.25, u, y, 0.044, steel)
    }
  }
  bar(-1.46, 2.25, -0.5, 3.62, 0.15, steel)
  bar(-1.46, 2.25, -0.15, 2.17, 0.16, frame)
  bar(-0.15, 2.17, -0.63, 4.02, 0.15, frame)
  bar(-0.88, 4, -0.37, 4, 0.16, dark)
  bar(-0.5, 3.62, 1.07, 3.61, 0.18, steel)
  bar(-0.15, 2.17, 1.07, 3.55, 0.19, frame)
  bar(1.46, 2.25, 0.97, 3.96, 0.16, steel)
  bar(0.94, 3.95, 1.61, 3.95, 0.18, frame)
  bar(-0.15, 2.17, 0.13, 2.66, 0.17, frame)
  bar(-0.15, 2.17, -0.46, 1.78, 0.17, frame)
  // Opposed cranks, knees, torso, bent arms and helmet.
  bar(-0.34, 4.28, 0.19, 3.11, 0.42, steel, 0.23)
  bar(0.19, 3.11, -0.49, 1.84, 0.24, frame, 0.23)
  bar(-0.3, 4.28, 0.8, 3.69, 0.47, steel, -0.21)
  bar(0.8, 3.69, 0.1, 2.75, 0.29, glint, -0.21)
  bar(-0.05, 2.74, 0.42, 2.68, 0.19, frame, -0.21)
  bar(-0.39, 4.24, 0.71, 4.99, 0.72, steel)
  bar(0.64, 5, 0.93, 4.37, 0.29, frame, -0.25)
  bar(0.93, 4.37, 1.44, 3.97, 0.24, steel, -0.25)
  bar(0.71, 5.05, 1.14, 5.31, 0.37, steel)
  bar(1.02, 5.41, 1.35, 5.2, 0.53, steel)
  bar(0.79, 5.71, 1.55, 5.55, 0.27, glint)
  for (const u of [-12, -9, 18, 20, 25]) prop('fan', u, u < 0 ? -15.5 : -8, 1, u > 0 ? '#c24a34' : '#3078bc')
}

// Small farm just beyond the north saddle, on the left going towards
// Ancizan. Keep the high meadow open around it.
// https://www.openstreetmap.org/way/229255127
// https://commons.wikimedia.org/wiki/File:Col_de_la_Hourquette_d%27Ancizan_65-_petite_ferme_sommet.jpg
function ancizan({ box, prop }: PassageKit) {
  const ash = '#7b7262'
  box(3, -14, 1.21, 10.1, 4.8, 7.64, ash)
  for (let j = 0; j < 8; j++) box(3, -14, 3.8 + j * 0.53, 10 - 1.25 * j, 0.56, 7.61, timber)
  for (const sign of [-1, 1]) {
    box(3 + 2.8 * sign, -14, 5.55, 7.52, 0.33, 8.67, slate, -sign * 0.711)
    box(3 + 2.8 * sign, -9.61, 5.55, 7.52, 0.26, 0.21, dark, -sign * 0.711)
  }
  // Slate dormer, shadowed shed doors and an outside log pile.
  box(0.3, -15.7, 5.82, 2.21, 0.21, 1.31, '#253b49', 0.711)
  box(-2.11, -13.1, 1.45, 0.27, 2.85, 3.34, '#352f2b')
  box(3, -10.11, 1.41, 2.4, 2.91, 0.29, '#553622')
  box(3, -10, 4.88, 1.04, 1.35, 0.18, '#24292b')
  for (let k = 0; k < 4; k++)
    for (let j = 0; j < 5 - k; j++) {
      const d = -13.1 - j * 0.39 - k * 0.19
      box(-7, d, 0.19 + k * 0.36, 3.8, 0.36, 0.38, timber)
      box(-8.92, d, 0.19 + k * 0.36, 0.08, 0.3, 0.3, '#d3a268')
    }
  for (let k = 0; k < 10; k++) {
    const u = -39 + k * 3.1
    box(u, -9.3, 0.63, 0.17, 1.52, 0.18, ash)
    if (k < 9) for (const h of [0.59, 1.19]) box(u + 1.55, -9.3, h, 3.17, 0.12, 0.16, timber)
  }
  for (const [u, d, a] of [
    [-25, -13, 0.2],
    [-20, -17, -0.5],
    [-15, -12, 0.6],
    [14, -11, 2.4],
    [22, -15, 1.2],
  ])
    prop('cow', u, d, 1.14, 1, a)
  prop('walker', -11, -8)
  for (let j = 0; j < 9; j++) prop('gorse', 10 + j * 3.5, -12 - ((j * 7) % 11), 0.91, 1, j)
}

// Above the beech woods, a bare shoulder with a timber guardrail, a small
// monitoring station and grazing ewes rather than summit development.
// https://www.openstreetmap.org/node/14488004001
// https://commons.wikimedia.org/wiki/Category:Col_de_Burdincurutcheta
function burdin({ box, prop }: PassageKit) {
  for (let j = 0; j < 22; j++) {
    const u = -44 + j * 4
    box(u, 6.78, 0.36, 0.27, 1.43, 0.28, '#72634b')
    if (j < 21) box(u + 2, 6.7, 0.97, 4.22, 0.24, 0.34, '#ad8c63')
    prop('gorse', u, 9.1 + (j % 4) * 2.1, 0.76 + 0.2 * (j % 3), 1, j)
    if (j % 3 === 0) prop('rock', u - 1, 16, 1.44, '#9d8674', j, -0.65)
  }
  for (let j = 0; j < 12; j++) {
    const u = j * 2.51 - 10
    prop('sheep', u, 13 + ((j * 5) % 9), 1.11, 1, 0.83 * j)
  }
  box(-19, 23, 3.1, 0.19, 6.5, 0.19, '#687779')
  box(-19, 23, 1.43, 1.1, 1.26, 0.87, '#e8ede8')
  box(-19, 23, 3.38, 1.95, 0.17, 1.43, '#334f6a', 0.47)
  box(-19, 23, 6.1, 1.35, 0.14, 0.17, cream)
  for (const s of [-1, 1]) box(-19 + s * 0.57, 23, 6.34, 0.32, 0.4, 0.28, cream)
  // Basque supporters' ikurriña faces the approach.
  box(6, 8.2, 3, 0.12, 6.3, 0.14, '#5e5045')
  box(6, 9.81, 5.04, 0.11, 2.04, 3.26, '#c83232')
  for (const s of [-1, 1]) box(5.91, 9.81, 5.04, 3.63, 0.41, 0.12, '#17834e', s * 0.555, -Math.PI / 2)
  box(5.85, 9.81, 5.04, 0.12, 2.04, 0.28, cream)
  box(5.82, 9.81, 5.04, 0.12, 0.28, 3.27, cream)
  for (let j = 0; j < 8; j++) prop('fan', 1 + j * 1.3, 5.37, 1, ['#ebede3', '#cc2c26', '#21885c'][j % 3])
}

// The road runs through the Iraty chalet station at the named saddle
// 418 m beyond the GPX elevation maximum. The ornithology hut is first.
// https://www.openstreetmap.org/way/232839619
// https://chalets-iraty.com/les-commerces-services/
function iraty({ box, prop }: PassageKit) {
  for (const [u, d, k] of [
    [-17, -15, 0.91],
    [4, -22, 1.34],
    [27, -16, 1],
  ]) {
    const log = u < 0 ? '#794933' : '#985731'
    const b = (x: number, z: number, y: number, w: number, h: number, l: number, c: string, a = 0) =>
      box(u + x * k, d + z * k, y * k, w * k, h * k, l * k, c, a)
    b(0, 0, 0.28, 10.5, 2.72, 8.2, granite)
    b(0, 0, 3.07, 10.47, 3.12, 8, log)
    for (let i = 0; i < 8; i++) b(0, 0, 4.79 + i * 0.63, 10.6 - i * 1.29, 0.67, 8, log)
    for (const s of [-1, 1]) {
      b(s * 2.98, 0, 6.79, 8.71, 0.41, 10.6, '#474345', -s * 0.777)
      b(s * 2.98, 5.36, 6.79, 8.78, 0.36, 0.27, '#e5c7a1', -s * 0.777)
      b(s * 3.2, 4.05, 3.4, 2.12, 1.79, 0.21, '#31494c')
      b(s * 3.2, 4.2, 3.4, 0.12, 1.8, 0.12, cream)
      b(-5.27, s * 2.15, 3.48, 0.2, 1.6, 1.51, '#263a46')
      b(-5.43, s * 2.15, 2.57, 0.46, 0.26, 1.93, '#deb085')
    }
    b(0, 4.07, 2.88, 1.71, 2.52, 0.23, '#392a27')
    b(0, 4.08, 6.19, 2.2, 2.14, 0.24, '#2b4146')
    b(0, 4.26, 6.19, 0.13, 2.14, 0.12, cream)
    b(0, 4.9, 1.67, 11, 0.32, 2.17, timber)
    b(0, 5.94, 2.77, 11, 0.2, 0.2, timber)
    for (let j = -7; j <= 7; j++) b(j * 0.75, 5.93, 2.24, 0.18, 1.1, 0.17, log)
    b(2.24, -2.35, 8.28, 0.81, 3.08, 0.91, granite)
    prop('walker', u + k, d + 5 * k, k, 1, 0.5, 1.84 * k)
    prop('broadleaf', u + 8.2 * k, d - 2, 1.09 * k, 1, u)
  }
  prop('umbrella', 2, -10, 1.17, '#e7aa41')
  prop('bench', 1, -9)
  prop('walker', 6, -8)
  prop('walker', 9, -9)
  for (let i = 0; i < 8; i++) prop('sheep', -41 + i * 1.93, -14 - ((i * 3) % 8), 1, 1, i)
}

// The blue cycling milestone, double poles and pale split limestone of
// the descent towards Arette, with no chalet at this road junction.
// https://commons.wikimedia.org/wiki/File:Au_col_de_Soudet_-_panoramio.jpg
// https://www.geosoc.fr/liens-docman/geodiversite/1780-n-2-juin-2023/file.html#page=55
function soudet({ box, prop }: PassageKit) {
  const blue = '#177fc2'
  box(-6, -6.5, 1.42, 0.48, 3.11, 0.91, '#edf1e9')
  for (const y of [0.56, 1.33, 2.66]) box(-6.01, -6.5, y, 0.51, 0.5, 0.94, blue)
  for (const u of [-28, 10, 48]) {
    for (const d of [-17, -20]) box(u, d, 5.2, 0.31, 11.4, 0.33, '#838789')
    box(u, -18.5, 10.83, 0.37, 0.37, 5.64, '#73787b')
    for (const d of [-16, -18.5, -21]) {
      box(u, d, 11.16, 0.24, 0.64, 0.23, '#414d4c')
      if (u < 48) for (const s of [-1, 1]) box(u + 19 + s * 9.5, d, 10.9, 19.15, 0.067, 0.067, dark, s * 0.062)
    }
  }
  for (let j = 0; j < 15; j++) {
    const u = 12 + j * 2.69
    prop('rock', u, -12 - (j % 4) * 2.4, 1.79 + (j % 5) * 0.58, '#d5d0c3', j, -0.43)
    prop('rock', u - 1.1, -9.6, 1.02 + (j % 3) * 0.38, '#bab7a6', j * 0.5, -0.47)
    prop('gorse', u, -7.65, 0.79, 1, j)
  }
  prop('fan', -2, -6, 1, '#e4ae3a')
  prop('walker', 1, -7)
}

// A small stone memorial in the wooded clearing on the D294.
// https://flocar-sudouest.fr/spip.php?article488
function marieBlanque({ box, prop }: PassageKit) {
  const granite = '#847e73'
  box(2, 12, 0.02, 4.2, 0.8, 3.9, granite)
  box(2, 12, 0.56, 3.35, 0.35, 3.16, '#b7b2a1')
  for (let i = 0; i < 6; i++)
    box(2, 12 + i * 0.07, 0.94 + i * 0.48, 1.14, 0.51, 2.45 - 0.19 * i, i % 2 ? granite : '#888379')
  box(1.39, 12.1, 1.89, 0.12, 1.04, 1.38, '#394341')
  for (let i = 0; i < 5; i++)
    box(1.31, 12.1, 2.19 - i * 0.15, 0.06, 0.051, i % 2 ? 0.77 : 1, '#d6cba8')
  for (const u of [-12, 11, 24, 35, 54]) {
    prop('broadleaf', u, 15 + Math.cos(u) * 3, 1.15, 1, u)
    prop('shrub', u + 2, 9.5, 1.2, 1, u)
  }
  prop('blooms', 1, 10.1, 1.12)
  prop('bench', 8, 10.5)
}
