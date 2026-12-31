import type { Passage, PassageKit } from './tour-passage'
import * as details from './tour-details'

const chalk = '#f2e7cb'
const slate = '#454c59'
const shadow = '#303d46'
const iron = '#344f55'
const pine = '#395c44'
const tile = '#a64c38'
const timber = '#88573d'
const concrete = '#b7b7ab'

// Distances use cumulative ground distance on tracks 28–34. Side refers to
// the direction of travel, including on the loop behind the Aigoual summit.
// The sight lines are compressed along with the ride, especially on the lakes.
export const east: Record<number, Passage[]> = {
  // https://www.creusotmontceautourisme.fr/passage-du-tour-de-france/
  // 32.6, 64.6, 105.4, 129.8 and 181.8 km. South of Nevers cathedral.
  8: [
    { at: 0.1454, name: 'Nérondes', scene: 'village', wall: '#ead7b7', roof: tile },
    { at: 0.2882, name: 'Nevers · Loire', build: details.loireBridge, scene: 'river', side: 1 },
    { at: 0.47, name: 'Châtillon-en-Bazois', scene: 'park', side: -1, build: bazois },
    { at: 0.5788, name: 'Château-Chinon', scene: 'town', wall: '#d9c7af', roof: slate },
    { at: 0.8105, name: 'Autun', build: details.theatre, side: -1, scene: 'town', wall: '#e1c4a4', roof: '#914535' },
  ],
  // https://www.letour.fr/fr/actus/2027/etape-9/villars-les-dombes-parc-des-oiseaux-grand-colombier/1356695
  // 11.2, 37.7, 57.4, 68.3, 90.0 and 114.4 km. North shore of Nantua.
  9: [
    {
      at: 0.0691,
      name: 'Chalamont',
      build: details.hallesQuarter,
      side: 1,
      scene: 'village',
      wall: '#ebd8b8',
      roof: tile,
    },
    { at: 0.2331, name: 'Poncin', scene: 'town', wall: '#f5e4c3', roof: '#a65e41' },
    { at: 0.3545, name: 'Col du Berthiand', side: 1, build: details.berthiand, scene: 'forest' },
    { at: 0.4216, name: 'Lac de Nantua', scene: 'river', side: 1 },
    { at: 0.5558, name: 'Col de Cuvéry', scene: 'fields', side: -1, build: retord },
    { at: 0.7065, name: 'Col de Richemond', scene: 'pass', side: -1, build: richemond },
  ],
  // https://www.letour.fr/fr/actus/2027/etape-10/annecy-sallanches/1356696
  // The D199 returns to Domancy for a second, separate ascent.
  10: [
    { at: 0.07476, name: 'Ponts de la Caille', scene: 'bridge', side: -1 },
    { at: 0.1666, name: 'Le Salève', scene: 'pass', side: -1, build: saleve },
    {
      at: 0.3379,
      name: 'La Roche-sur-Foron',
      side: 1,
      build: roche,
      scene: 'town',
      wall: '#f4ddb5',
      roof: '#74463e',
    },
    { at: 0.43353, name: 'Montée de Brison', scene: 'forest', side: 1, build: brison },
    { at: 0.4567, name: 'Mont-Saxonnex', scene: 'village', side: -1, build: saxonnex },
    { at: 0.5438, name: 'Magland', side: 1, build: loche, scene: 'cliff' },
    { at: 0.65501, name: 'Côte de Domancy (1)', scene: 'pass', side: -1, build: domancy },
    { at: 0.74318, name: 'Montée du Bettex', scene: 'pass', side: 1, build: bettex },
    {
      at: 0.7933,
      name: 'Saint-Gervais-les-Bains',
      side: 1,
      build: montJoly,
      scene: 'town',
      wall: '#ffead2',
      roof: slate,
    },
    { at: 0.87308, name: 'Côte du Plateau d’Assy', scene: 'forest', side: 1, build: assy },
    { at: 0.95005, name: 'Côte de Domancy (2)', scene: 'pass', side: -1, build: domancy },
  ],
  // https://www.letour.fr/fr/etape-11
  // The race crosses the dam on the descent from the Col du Pré.
  11: [
    { at: 0.108, name: 'Col de la Colombière', build: colombiere, scene: 'pass', side: 1 },
    { at: 0.2215, name: 'La Clusaz', side: 1, build: clusaz, scene: 'town', wall: '#d9b795', roof: timber },
    { at: 0.2692, name: 'Col de la Croix Fry', scene: 'forest' },
    { at: 0.3972, name: 'Serraval', build: details.biscantin, scene: 'fields', side: 1 },
    { at: 0.5221, name: 'Ugine', scene: 'town', wall: '#d3b6a4', roof: slate },
    { at: 0.56973, name: 'Col de la Forclaz de Queige', scene: 'forest', side: -1, build: queige },
    { at: 0.6684, name: 'Beaufort', scene: 'village', side: -1, build: beaufort },
    { at: 0.7537, name: 'Col du Pré', scene: 'pass', side: 1, build: pre },
    { at: 0.7737, name: 'Barrage de Roselend', scene: 'river', side: 1 },
    { at: 0.97467, name: 'Montée de Bisanne', scene: 'pass', side: -1, build: bisanne },
  ],
  // https://www.letour.fr/en/news/2027/stage-12/chambery-valence-2/1356735
  // 10.6, 21.0, 36.0, 58.2, 90.3 and 108.1 km.
  12: [
    { at: 0.0657, name: 'Saint-Christophe', scene: 'cliff', side: -1 },
    { at: 0.1299, name: 'Saint-Laurent-du-Pont', scene: 'village', roof: tile },
    { at: 0.2225, name: 'Voiron · Saint-Bruno', scene: 'city', side: -1, build: saintBruno },
    { at: 0.3595, name: 'Tullins', scene: 'town', wall: '#fcd39f', roof: '#b4674a' },
    { at: 0.5581, name: 'Roybon', build: details.roybon, side: 1, scene: 'village', wall: '#c4a88f', roof: '#904b39' },
    { at: 0.6678, name: 'Hauterives · Palais idéal', scene: 'park', side: -1, build: cheval },
  ],
  // https://www.letour.fr/fr/etape-13
  // 13.2, 45.4, 56.6, 77.1, 92.5 and 113.3 km.
  13: [
    { at: 0.0807, name: 'Largentière', build: details.argentaria, side: 1, scene: 'town', wall: '#c59674', roof: tile },
    { at: 0.2777, name: 'Saint-Paul-le-Jeune', scene: 'forest' },
    { at: 0.3459, name: 'Saint-Ambroix', scene: 'village', wall: '#e8b88c', roof: tile },
    { at: 0.4716, name: 'Alès · Gardon', scene: 'river', side: -1 },
    { at: 0.5656, name: 'Anduze', scene: 'town', side: 1, build: anduze, wall: '#e7b781', roof: tile },
    { at: 0.693, name: 'Quissac', scene: 'vineyard', side: 1 },
  ],
  // https://www.letour.fr/fr/etape-14
  // 24.3, 45.3, [Navacelles terrain], 87.7, 114.8, 121.0 and 145.8 km.
  14: [
    { at: 0.1223, name: 'Pont du Diable', scene: 'bridge', side: -1, build: diable },
    { at: 0.2274, name: 'La Vacquerie', scene: 'fields', side: 1 },
    { at: 0.4403, name: 'Le Vigan', scene: 'town', wall: '#e0b394', roof: tile },
    { at: 0.5767, name: 'Col de la Serreyrède', build: details.serreyrede, side: -1, scene: 'forest' },
    { at: 0.6079, name: 'Mont Aigoual', scene: 'pass', side: -1, build: aigoual },
    { at: 0.7324, name: 'Vebron', scene: 'village', wall: '#ceac91', roof: slate },
  ],
}

// https://chateaubazois.com/ — garden front, slate roofs and the keep.
function bazois({ box, prop }: PassageKit) {
  const cream = '#e2c497'
  box(0, -21, 4, 26, 13, 9, cream)
  box(0, -21, 10.6, 27, 0.56, 10, chalk)
  for (let j = 0; j < 5; j++) box(0, -21, 11 + j * 0.88, 27 - j * 1.6, 0.95, 10 - j * 2, slate)
  for (let j = -3; j <= 3; j++) {
    for (const h of [2.4, 6.8]) {
      box(j * 3, -16.39, h, 1.56, 2.77, 0.35, chalk)
      box(j * 3, -16.18, h, 1.19, 2.46, 0.21, shadow)
      box(j * 3, -16.04, h, 0.12, 2.46, 0.12, chalk)
    }
    if (j % 2) {
      box(j * 3, -17, 11.8, 1.73, 2.39, 1.7, cream)
      box(j * 3, -16.07, 11.8, 1.06, 1.66, 0.25, shadow)
      box(j * 3, -17, 13.07, 2, 0.4, 2.14, slate)
    }
  }
  for (const s of [-1, 1]) {
    const x = s * 12
    box(x, -19, 5.2, 6.4, 15.2, 6.4, cream)
    box(x, -19, 12.7, 7, 0.6, 7, chalk)
    for (let i = 0; i < 7; i++) box(x, -19, 13.5 + i, 7 - i, 1.05, 7 - i, slate)
    box(x, -19, 20.56, 0.19, 1.3, 0.19, '#cf9933')
    for (const h of [2, 6, 10]) box(x, -15.73, h, 1.47, 2.42, 0.3, shadow)
    for (let i = 0; i < 4; i++) prop('poplar', s * (19 + i * 7), -16, 0.96)
    box(9 * s, -9, 0.42, 11, 1.2, 1.2, pine)
    box(9 * s, -9, 1.08, 11, 0.34, 0.81, '#7f9639')
    prop('blooms', s * 3, -9, 1.3)
  }
  for (let i = 0; i < 5; i++) box(0, -15.75 + i * 0.61, 1 - i * 0.25, 4.7 + i * 0.43, 0.56, 0.67, chalk)
}

function retord({ prop, box }: PassageKit) {
  prop('field-barn', 19, -23, 1.17)
  for (let i = 0; i < 10; i++) {
    const x = i * 9 - 44
    box(x, -8, 0.45, 0.17, 1.38, 0.2, timber)
    if (i < 9) box(x + 4.5, -8, 0.87, 9.1, 0.14, 0.12, timber)
    if (i % 3) prop('cow', x, -14 - (i % 4) * 3, 0.97, '#ffffff', i)
  }
}

// The road follows the GPX past the near face of each building. Using
// depth strips keeps the two round towers circular from the approach as
// well as from the side. The two stone profiles use different silhouettes.
function drum(box: PassageKit['box'], x: number, d: number, base: number, r: number, h: number, colour: string) {
  const pitch = r / 6
  for (let i = -6; i <= 6; i++) {
    const chord = 2 * Math.sqrt(r * r - (i * pitch * 0.98) ** 2)
    box(x, d + i * pitch, base + h / 2, chord, h, pitch * 1.04, colour)
  }
}

// https://www.openstreetmap.org/node/6721176517
// https://commons.wikimedia.org/wiki/Category:Monument_des_Maquis_de_Richemond
// The memorial is a modest slab with a rough top in a clearing 9 m left.
// The gold lines stand for the engraving, without inventing names.
function richemond({ box, prop }: PassageKit) {
  const granite = '#918e88',
    gold = '#d7ad60'
  box(0, -10, -0.1, 7, 0.46, 7, '#c7c1af')
  box(0, -10.65, 1.04, 1.06, 2.1, 3.54, granite)
  box(0, -10.65, 2.25, 0.98, 0.44, 3.13, granite)
  box(0, -10.82, 2.54, 0.87, 0.23, 2.48, granite)
  box(0, -11.33, 2.67, 0.77, 0.13, 1.31, granite)
  for (const [d, h, w] of [
    [-10.65, 2.06, 1.69],
    [-10.65, 1.78, 1.25],
  ])
    box(-0.56, d, h, 0.06, 0.1, w, gold)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++)
      box(-0.557, -10.65 + s * 0.58, 1.49 - i * 0.141, 0.06, 0.042, 0.86 - (i % 3) * 0.07, gold)
    const wreath = -10.64 + s * 0.57
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      box(
        -0.86,
        wreath + 0.42 * Math.cos(a),
        0.61 + 0.42 * Math.sin(a),
        0.3,
        0.28,
        0.31,
        i % 3 === 0 ? '#ab4137' : pine,
      )
    }
    for (const [j, c] of ['#28478b', chalk, '#c0362d'].entries())
      box(-1.04, wreath + j * 0.082, 0.59, 0.056, 0.61, 0.087, c)
  }
  box(-0.57, -11.82, 1.96, 0.07, 0.63, 0.1, gold)
  for (const y of [2.01, 2.19]) box(-0.58, -11.82, y, 0.07, 0.076, 0.4, gold)
  box(1, -14, 0.52, 0.1, 2.31, 0.1, iron)
  box(1, -14, 2, 0.18, 1.26, 1.97, chalk)
  box(0.89, -14.29, 1.93, 0.06, 0.75, 1.18, '#789382')
  // Soft forest edge behind the stone, with an open approach.
  for (let i = -4; i <= 4; i++) {
    prop('spruce', i * 9, -19 - (i % 2) * 3, 1.07 + (i % 3) * 0.11, 1, i)
    if (i !== 0) prop('shrub', i * 8, -13, 1.5)
  }
  prop('bench', 9, -9)
  prop('walker', 6, -8, 0.98, '#375366')
}

// https://www.montsdugenevois.com/a-voir-a-faire/culture/visites-et-decouvertes/la-tour-bastian-beaumont-fr-3841979/
// The low, rendered lookout stands on the Grand Piton, on the Geneva
// side of the pass. Compress the 321 m sight line across the lapiaz.
function saleve({ box, prop }: PassageKit) {
  const rock = '#b9b59f'
  // Break the uniform ledge into pale, tilted limestone beds. Extend
  // the exposed jointed rock to the foot of the trail.
  for (let i = -6; i <= 6; i++) {
    const u = i * 3.48,
      h = 7.21 - 0.88 * Math.abs(i) + 0.51 * Math.sin(2 * i)
    box(u, -28, h / 2 - 1, 4.23, h + 2.42, 11.38, i % 2 ? rock : '#a7a693', 0.13 * Math.cos(i))
    for (let j = 0; j < 3; j++) {
      const y = h * 0.32 * (3 - j)
      box(
        u + 0.68 * Math.sin(i + j),
        -22.31 + j * 0.96,
        y * 0.46 - 1,
        4.25,
        y + 1.89,
        3.8,
        ['#c5bfab', '#a19f90', '#d4cbb4'][j],
        0.15 * Math.sin(i + 1.2 * j),
        0.18 * Math.cos(j + i),
      )
    }
    prop('rock', u, -17.29, 1.92 + 0.84 * Math.cos(i), '#c4c6b0', i)
    if (i % 2) prop('gorse', u, -15.8, 1.45)
  }
  for (let i = -3; i <= 3; i++) {
    const height = 7.6 - Math.abs(i) * 1.48
    for (let j = 0; j < 3; j++)
      prop(
        'rock',
        i * 4.25 + j - 1,
        -21 - j * 0.99,
        1.91 + ((i + 4 + j) % 3) * 0.33,
        '#c3c4b8',
        j,
        0.45 * height * (j - 1),
      )
  }
  drum(box, 0, -28, 6.83, 4, 10.48, '#897566')
  drum(box, 0, -28, 17.29, 4.32, 0.42, '#514c40')
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8
    box(3.82 * Math.cos(a), -28 + 3.82 * Math.sin(a), 18.21, 0.1, 1.46, 0.11, iron)
    box(3.82 * Math.cos(a), -28 + 3.82 * Math.sin(a), 18.92, 1.59, 0.13, 0.14, iron, 0, -a - Math.PI / 2)
  }
  for (const x of [-27, -24, 24, 29, 33]) prop('spruce', x, -25, 1.07 + 0.18 * Math.sin(x))
  for (let j = 0; j < 6; j++) {
    box(-18 + j * 1.17, -10.39, 0.51, 0.19, 1.19, 0.18, timber)
    box(-18 + j * 1.17, -10.39, 0.96, 1.26, 0.15, 0.15, timber)
  }
  for (let i = -1; i <= 1; i++) {
    // Tall round-headed lookouts around the upper gallery.
    const u = i * 2.52,
      d = i === 0 ? -23.68 : -24.71
    box(u, d, 15.46, 1.07, 1.49, 0.37, shadow)
    box(u, d, 16.33, 0.79, 0.38, 0.35, shadow)
    box(i === 0 ? -3.93 : -3.35, -28 + u, 15.46, 0.39, 1.49, 1.07, shadow)
    box(i === 0 ? -3.93 : -3.35, -28 + u, 16.33, 0.36, 0.38, 0.79, shadow)
  }
  for (let i = 0; i < 26; i++) {
    const a = 2.4 * i
    box(3.92 * Math.cos(a), -28 + 4 * Math.sin(a), 8.09 + (i % 8) * 0.82, 0.52, 0.23 + (i % 3) * 0.05, 0.47, rock)
  }
  for (let i = -5; i <= 5; i++) {
    prop('rock', i * 6, -12 - (i % 2) * 1.43, 0.88 + (i % 3) * 0.19, '#cdcab6', i, -0.21)
    if (i % 2) prop('gorse', i * 6 + 3, -14, 1.12)
  }
  // Wayfinding arrows at the trail from the road.
  box(-9, -7.59, 1.26, 0.14, 2.76, 0.14, timber)
  for (const s of [-1, 1]) box(-9, -7.59 + s * 0.52, 2.24 + s * 0.19, 0.21, 0.23, 1.42, '#dcac44')
  prop('walker', -6, -8, 0.99, '#4e6997')
  prop('walker', -4, -9, 1.06, '#be513a')
}

// https://www.intramuros.org/larochesurforon/decouvrir/10952
// La Roche is named after the split rock. The round keep sits above
// the town, visible here beyond the walls rather than beside the lane.
function roche({ prop, box }: PassageKit) {
  const grey = '#9b998d',
    ledge = '#797a74'
  for (const s of [-1, 1]) {
    box(7, 29 + s * 6, 5.75, 16, 15, 10.4, ledge)
    box(7, 29 + s * 6, 13.21, 15, 2.72, 10, grey)
    for (let j = 0; j < 5; j++) {
      const rise = 2.41 * j
      prop('rock', -0.43, 29 + s * (6 + j * 0.11), 2.64, '#a4a294', j * 0.38, rise)
      prop('rock', j * 4, 29 + s * (13 - 0.61 * j), 2.11, '#8a877a', j * 0.69, rise * 0.89)
    }
    prop('broadleaf', 7 + s * 12, 32, 1.08)
    prop('shrub', s * 10, 14, 1.88)
  }
  drum(box, 6, 29, 0.1, 5.47, 23.7, grey)
  drum(box, 6, 29, 14.01, 6.17, 0.71, '#b4ac96')
  drum(box, 6, 29, 23.65, 5.63, 0.66, ledge)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    box(6 + 4.99 * Math.cos(a), 29 + 5.1 * Math.sin(a), 24.38, 1.11, 0.47, 1.04, grey)
  }
  for (const y of [6.9, 10.35, 17.22, 21.51]) box(0.5, 29, y, 0.26, 1.56, 0.41, shadow)
  box(6, 23.17, 20, 0.43, 1.42, 0.25, shadow)
  box(6, 29, 25.86, 0.14, 3.72, 0.14, iron)
  box(6, 30.39, 26.76, 0.12, 1.68, 2.68, tile)
  box(6, 30.39, 26.76, 0.15, 0.34, 2.68, chalk)
  box(6, 30.42, 26.76, 0.15, 1.68, 0.37, chalk)
  prop('house', -24, 34, 1.05)
  prop('house', 36, 15, 1.13)
  for (const x of [-18, 1, 20]) {
    box(x, 9, 0.61, 18.99, 1.42, 0.58, '#aa987e')
    box(x, 9, 1.39, 19, 0.21, 0.81, chalk)
    prop('lamp', x, 7.29)
    prop('blooms', x + 2, 8.35, 1.48)
  }
  prop('walker', 12, 6.7, 1, '#b45239')
  prop('walker', 14, 6.35, 0.97, '#497974')
}

// https://www.magland.fr/Patrimoine-historique
// https://commons.wikimedia.org/wiki/Category:Maison_forte_de_Loche
// Model both the exposed masonry end and the old café façade of the
// fortified house. Its east-facing double stair meets the southbound road.
function loche({ box, prop }: PassageKit) {
  const ashlar = '#c6bda8',
    plaster = '#998673',
    trim = '#ebe0cb'
  const terracotta = '#9a5c43'
  box(4, 17.4, 5.48, 17.2, 15.2, 15.7, ashlar)
  box(4, 9.42, 6.1, 17.17, 13.89, 0.36, plaster)
  box(4, 17.4, 13.05, 18.3, 0.52, 16.9, '#4d4036')
  // Four shrinking eaves meet the short ridge on the almost square plan.
  for (let i = 0; i < 14; i++) {
    box(4, 17.4, 13.35 + i * 0.32, 18.75 - i * 1.17, 0.35, 17.34 - i * 1.23, terracotta)
  }
  box(4, 17.4, 17.69, 3.8, 0.31, 1.14, '#754735')
  box(6, 18.8, 17.24, 1.02, 3.3, 1.11, ashlar)
  box(6, 18.8, 18.89, 1.34, 0.27, 1.31, slate)
  for (const s of [-1, 1]) {
    const x = 4 + s * 8.46
    for (let i = 0; i < 14; i++) box(x, 9.44, 0.45 + i * 0.89, i % 2 ? 1.12 : 0.72, 0.8, 0.67, ashlar)
    box(x - s * 0.9, 9.03, 6.65, 0.18, 12.95, 0.19, iron)
    // Double flight of stone stairs rising to the former café.
    for (let i = 0; i < 10; i++) box(4 + s * (6.61 - i * 0.49), 8, i * 0.145, 0.51, 0.51 + i * 0.29, 2.1, ashlar)
    box(4 + s * 4.4, 6.99, 2.52, 5.89, 0.11, 0.14, iron, -s * 0.54)
    for (let i = 0; i < 5; i++) box(4 + s * (2.35 + i * 0.96), 6.98, 3.28 - i * 0.57, 0.09, 1.06, 0.14, iron)
  }
  box(4, 8, 1.13, 3.96, 3.66, 2.26, ashlar)
  box(4, 9, 4.41, 2.32, 3.11, 0.56, timber)
  for (const x of [-1.12, 4, 9.12]) {
    for (const y of [4.67, 9.07]) {
      if (x === 4 && y < 6) continue
      box(x, 9.18, y, 1.98, 2.64, 0.42, trim)
      box(x, 8.99, y, 1.45, 2.15, 0.22, shadow)
      box(x, 8.82, y, 0.13, 2.15, 0.17, ashlar)
      box(x, 8.82, y + 0.39, 1.57, 0.14, 0.17, ashlar)
    }
  }
  for (const s of [-1, 1]) box(4 + s * 2.7, 9.09, 7.18, 2.67, 0.54, 0.24, '#dec49b')
  // Barn-side cross windows in deep chalk reveals under the eaves.
  for (let i = 0; i < 6; i++) box(-4.65, 11.1 + i * 2.51, 12, 0.31, 0.89, 0.76, shadow)
  for (const d of [12, 16.76, 22.69])
    for (const y of [1.46, 5.36, 9.48]) {
      const w = d === 16.76 ? 1.92 : 1.04
      box(-4.63, d, y, 0.29, 2.27, w + 0.34, trim)
      box(-4.81, d, y, 0.18, 1.93, w, shadow)
      box(-4.94, d, y + 0.39, 0.17, 0.19, w, trim)
      if (w > 1.3) box(-4.97, d, y, 0.14, 1.9, 0.18, trim)
    }
  for (let i = 0; i < 22; i++) {
    const d = 10.62 + (i % 5) * 2.6
    box(-4.64, d, 2.93 + Math.floor(i / 5) * 2.04, 0.19, 0.28, 0.97, i % 3 ? '#ae9f8c' : '#d6cdb9')
  }
  prop('alpage-chapel', 35, 24, 1.43)
  prop('chalet', -29, 23, 1.22)
  prop('lamp', -13, 7.6)
  prop('walker', -8, 6.61, 1, '#277873')
  prop('walker', -9.77, 6.38, 1, '#c0443e')
  prop('pot', 15, 8.4, 1.4)
}

// https://www.saintgervais.com/mairie/que-faire-a-saint-gervais/la-culture-patrimoine/le-patrimoine/lancien-hotel-du-mont-joly/
// Mansard, raised corner pavilions, shallow iron balconies and entrance
// marquise of the former spa hotel, on the right of the Mont-Blanc avenue.
function montJoly({ box, prop }: PassageKit) {
  const honey = '#ebc084',
    brick = '#af6248',
    zinc = '#424659',
    rail = '#385048'
  box(4, 18, 8.6, 39.7, 21.6, 11.4, honey)
  box(4, 18, 1.07, 40, 5.5, 11.6, '#cfad86')
  for (const h of [3.78, 7.61, 11.45, 15.28, 19.1]) box(4, 18, h, 40.31, 0.38, 12.43, h < 5 ? chalk : brick)
  for (let i = 0; i < 6; i++) box(4, 18, 19.42 + i * 0.62, 40.6 - 0.82 * i, 0.69, 12.8 - i * 1.4, zinc)
  // Hotel bays with a full-width open gallery on the ground floor.
  for (let j = -4; j <= 4; j++) {
    const x = 4 + j * 4.26
    box(x, 12.06, 1.31, 2.78, 2.88, 0.41, shadow)
    box(x, 12.03, 2.89, 2.31, 0.65, 0.41, shadow)
    box(x, 12.01, 3.28, 1.33, 0.25, 0.41, shadow)
    box(x + 1.97, 12.04, 1.67, 0.45, 3.48, 0.63, chalk)
    for (let level = 0; level < 4; level++) {
      const y = 5.81 + level * 3.79
      box(x, 12.11, y, 2.32, 3, 0.44, chalk)
      box(x, 11.89, y, 1.86, 2.59, 0.23, shadow)
      box(x, 11.74, y, 0.14, 2.59, 0.16, '#ae7757')
      box(x, 11.72, y + 0.5, 1.87, 0.14, 0.18, '#ae7757')
      box(x, 11.62, y - 1.42, 3.56, 0.23, 1.41, rail)
      box(x, 10.94, y - 0.39, 3.56, 0.13, 0.14, rail)
      for (let k = -2; k <= 2; k++) box(x + k * 0.79, 10.94, y - 0.98, 0.092, 1.06, 0.11, rail)
      if (level === 0 && j % 2) box(x, 10.86, y - 1, 2.53, 0.39, 0.39, '#b74344')
    }
    if (Math.abs(j) < 4) {
      box(x, 13.99, 20.49, 2.26, 2.21, 3.51, honey)
      box(x, 12.17, 20.62, 1.51, 1.69, 0.2, shadow)
      box(x, 13.97, 21.72, 2.68, 0.37, 4, zinc)
    }
  }
  // Alternate bands wrap the corner closest to the incoming rider.
  for (const x of [-14.14, 21.72]) {
    for (let i = 0; i < 13; i++) box(x, 12.19, 4.21 + i * 1.16, 4.04, 0.21, 0.65, brick)
    for (let j = 0; j < 7; j++) box(x, 16.5, 19.61 + j * 0.77, 6.15 - j * 0.76, 0.82, 10.52 - j * 1.43, zinc)
    box(x, 16.5, 25.44, 0.2, 2.04, 0.2, iron)
    box(x, 16.5, 26.64, 0.41, 0.58, 0.41, '#c99958')
  }
  for (const d of [14.45, 17.96, 21.49])
    for (let i = 0; i < 5; i++) {
      const y = 1.93 + i * 3.77
      box(-15.9, d, y, 0.39, 2.84, 2.08, chalk)
      box(-16.14, d, y, 0.21, 2.42, 1.73, shadow)
      box(-16.26, d, y, 0.11, 2.45, 0.15, brick)
      box(-16.42, d, y - 1.25, 1.1, 0.19, 2.36, rail)
      box(-16.89, d, y - 0.43, 0.12, 0.17, 2.41, rail)
      for (const s of [-1, 1]) box(-16.89, d + s * 1.08, y - 0.8, 0.12, 1, 0.13, rail)
    }
  // The entrance pavilion rises above the central mansard.
  box(-4.6, 15, 21.17, 5.63, 3.8, 5.86, honey)
  box(-4.6, 12.01, 21.51, 2.1, 2.47, 0.26, shadow)
  box(-4.6, 11.86, 21.51, 0.19, 2.47, 0.14, brick)
  for (const s of [-1, 1]) box(-4.6 + s * 1.67, 15, 23.44, 3.94, 0.39, 6.47, zinc, -s * 0.45)
  box(-4.6, 15, 24.7, 2.98, 2.51, 2.98, rail)
  box(-4.6, 13.43, 24.89, 1.17, 1.5, 0.21, honey)
  box(-6.14, 15, 24.89, 0.21, 1.5, 1.17, honey)
  for (let i = 0; i < 5; i++) box(-4.6, 15, 25.89 + i * 0.36, 4 - i * 0.78, 0.41, 4 - i * 0.78, zinc)
  box(-4.6, 15, 28.09, 0.19, 1.21, 0.19, iron)
  // Raised glass canopy over the double doors.
  for (let i = -5; i <= 5; i++) {
    const y = 4.82 - 0.042 * i * i
    box(-4.6 + 0.59 * i, 10.03, y, 0.63, 0.24, 4.19, '#95b8ba')
    box(-4.6 + 0.59 * i, 7.94, y, 0.64, 0.26, 0.23, rail)
  }
  for (const s of [-1, 1]) {
    box(-4.6 + s * 2.95, 8.57, 1.71, 0.19, 3.92, 0.19, rail)
    prop('pot', -4.6 + s * 4.18, 8.9, 1.26)
    prop('lamp', s * 21, 6.6)
    prop('broadleaf', s * 32, s < 0 ? 24 : 15, 1.16)
  }
  prop('bench', 9, 8.3)
  prop('walker', 11, 6.87, 1.05, '#be4c39')
  prop('walker', 13, 7, 0.99, '#2d7a72')
}

// https://www.laclusaz.com/details/eglise-sainte-foy/
// The old bell tower survived the 1975 reconstruction. A broad, low
// shingled nave and the adjacent covered market frame the village square.
function clusaz({ box, prop }: PassageKit) {
  const quartz = '#ad9f8c',
    roof = '#695147',
    patina = '#4e565b'
  box(0, 20, -0.26, 43, 0.66, 26, '#c7b9a2')
  box(4, 23, 2.1, 22, 6.3, 14, quartz)
  for (let i = 0; i < 8; i++) box(4, 23, 5.42 + i * 0.46, 22 - 2.74 * i, 0.48, 14, '#5f4337')
  for (const s of [-1, 1]) {
    box(4 + s * 6.25, 22, 7.14, 13.43, 0.53, 17.38, roof, -s * 0.328)
    box(4 + s * 6.25, 13.25, 7.14, 13.51, 0.27, 0.39, timber, -s * 0.328)
    for (let i = 0; i < 5; i++)
      box(4 + s * (1 + i * 2.35), 13.58, 8.35 - (1 + i * 2.35) * 0.34, 0.32, 0.49, 5.31, timber)
  }
  for (let i = -3; i <= 3; i++) {
    box(4 + i * 1.14, 15.92, 2.52, 1.1, 4.96, 0.29, '#25383d')
    box(4 + i * 1.14, 15.76, 3.55, 0.14, 2.85, 0.17, timber)
  }
  // Twin sets of open bells on both the approaching and street faces.
  const x = -5,
    d = 24
  box(x, d, 8, 6, 19, 6, quartz)
  for (let i = 0; i < 9; i++) {
    box(x - 3, d + (i % 3) * 1.45 - 1.42, 6.57 + 0.86 * i, 0.28, 0.31, 0.89, '#d7c8aa')
    box(x + (i % 3) * 1.61 - 1.52, d - 3, 6.57 + 0.86 * i, 0.89, 0.31, 0.28, '#d7c8aa')
  }
  for (const h of [13, 16.3, 19.61]) box(x, d, h, 6.48, 0.41, 6.48, chalk)
  for (const h of [14.68, 17.97]) {
    box(x, d, h, 6.08, 3.08, 6.08, '#d3c7b7')
    for (const delta of [-2.07, -1.03, 1.03, 2.07]) {
      box(x - 3.1, d + delta, h - 0.18, 0.28, 1.88, 0.75, shadow)
      box(x + delta, d - 3.1, h - 0.18, 0.75, 1.88, 0.28, shadow)
      box(x - 3.1, d + delta, h + 0.91, 0.26, 0.38, 0.55, shadow)
      box(x + delta, d - 3.1, h + 0.91, 0.55, 0.38, 0.26, shadow)
    }
  }
  // Bulb, lantern, tall cupola and weather vane.
  let y = 19.8
  for (const [w, h] of [
    [6.37, 0.41],
    [5.66, 0.72],
    [4.85, 0.75],
    [4.11, 0.88],
    [3.32, 0.72],
    [3.92, 0.4],
    [4.12, 0.33],
    [3.19, 0.46],
    [2.46, 1.84],
    [2.98, 0.32],
    [2.32, 0.68],
    [1.92, 0.57],
    [1.61, 1.09],
    [1.01, 0.74],
    [0.52, 0.62],
  ]) {
    box(x, d, y + h / 2, w, h + 0.025, w, patina)
    y += h
  }
  box(x, d, y + 0.91, 0.14, 1.94, 0.14, iron)
  box(x, d, y + 1.17, 1.58, 0.15, 0.15, iron)
  // Low roof of the market hall with empty space between the posts.
  for (const i of [-1, 1]) for (const j of [-1, 1]) box(22 + i * 3.86, 15 + j * 3, 1.81, 0.41, 3.74, 0.41, timber)
  for (let i = 0; i < 8; i++) box(22, 15, 3.82 + i * 0.34, 11 - i * 1.38, 0.42, 9 - i * 1.15, roof)
  prop('chalet', 37, 20, 1.25)
  prop('chalet', -26, 32, 1.16)
  for (const i of [-2, -1, 0, 1, 2]) {
    prop('pot', i * 6, 9, 1.26, '#be3e35')
    prop('blooms', i * 6, 9, 0.95, '#f8e6d3', 0, 0.82)
  }
  prop('walker', -8, 11, 1.04, '#34838c')
  prop('walker', -7, 10, 0.96, '#a64835')
  prop('bench', 9, 11)
}

// https://www.cluses-montagnes-tourisme.com/restaurant/restaurant-la-colombiere/
// https://commons.wikimedia.org/wiki/File:Chapelle_Notre-Dame_du_col_de_la_Colombi%C3%A8re.jpg
// Both the timber chalet and the chapel lie on the right from Le Reposoir.
function colombiere({ box, prop }: PassageKit) {
  const boards = '#754c35',
    cap = '#49423e',
    scarlet = '#c6312b'
  // Small stone sanctuary set uphill from the restaurant terrace.
  for (let i = 0; i < 4; i++) {
    box(-18, 28, i * 0.54, 16 - i * 1.54, 0.87, 13 - i * 1.61, '#8e9255')
    prop('rock', -23 + i * 3, 22, 1.56, '#9b967e', i)
  }
  box(-18, 28, 6.48, 8.48, 0.41, 7.3, cap, 0.24)
  for (let i = 0; i < 8; i++) {
    const h = 3.82 + i * 0.225
    box(-21.28 + i * 0.94, 28, 1.77 + h / 2, 0.98, h, 6.2, '#b3a78d')
  }
  box(-18, 24.84, 3.68, 2.42, 2.71, 0.31, shadow)
  box(-18, 24.84, 5.18, 1.89, 0.57, 0.33, shadow)
  box(-18, 24.84, 5.53, 1.12, 0.27, 0.32, shadow)
  box(-18, 24.62, 4.1, 0.19, 3.79, 0.17, chalk)
  box(-18, 24.62, 4.65, 2.27, 0.18, 0.17, chalk)
  for (const z of [26.69, 29.3]) box(-21.72, z, 4.08, 0.24, 1.36, 0.63, shadow)
  // Weathered boards on the gable, white render and shuttered windows.
  box(5, 18.64, 1.18, 17, 6.46, 9.42, chalk)
  box(5, 18.64, 6.46, 17, 4.36, 9.42, boards)
  for (let i = -14; i <= 14; i++) {
    const h = 7.85 - Math.abs(i) * 0.27
    box(5 + i * 0.586, 13.91, 4.43 + h * 0.5, 0.57, h, 0.32, i % 3 === 0 ? '#976846' : '#82543a')
    box(5 + i * 0.586, 18.64, 8.14 + (h - 3.62) * 0.5, 0.61, h - 3.62, 9.41, boards)
  }
  for (const s of [-1, 1]) {
    box(5 + 4.98 * s, 18.27, 10.22, 11.02, 0.41, 11, cap, -s * 0.426)
    box(5 + 4.98 * s, 12.79, 10.22, 11.11, 0.22, 0.21, '#bcbdb3', -s * 0.426)
    for (const z of [15.43, 18.65, 21.88]) {
      box(5 + s * 8.51, z, 2.41, 0.32, 2.61, 2.39, shadow)
      box(5 + s * 8.51, z, 6.16, 0.33, 1.94, 1.25, shadow)
      box(5 + s * 8.74, z, 6.16, 0.14, 1.98, 0.25, timber)
    }
  }
  for (let j = -2; j <= 2; j++) {
    const x = 5 + j * 3.34
    box(x, 13.84, 2.63, 2.51, 2.72, 0.35, shadow)
    box(x, 13.61, 2.63, 0.18, 2.72, 0.22, timber)
    if (j) {
      box(x, 13.68, 6.52, 1.21, 2.02, 0.34, shadow)
      for (const s of [-1, 1]) box(x + s * 0.87, 13.62, 6.52, 0.48, 2.03, 0.22, boards)
    }
  }
  // Savoyard cross and the raised terrace with folded and open parasols.
  box(5, 13.56, 8.27, 1.93, 2.04, 0.39, scarlet)
  box(5, 13.32, 8.27, 1.94, 0.32, 0.19, chalk)
  box(5, 13.32, 8.27, 0.34, 2.05, 0.19, chalk)
  box(5, 10.74, 0.03, 18.54, 1.91, 6.41, '#87796b')
  for (let i = 0; i < 4; i++) box(5, 7.58, 1.14 + i * 0.28, 18.65, 0.21, 0.17, '#b38258')
  for (let i = -3; i <= 3; i++) {
    box(5 + i * 3, 7.61, 1.51, 0.18, 1.2, 0.26, boards)
    const x = 5 + i * 2.46
    if (i % 2) {
      box(x, 9.71, 2.52, 0.11, 3.87, 0.11, iron)
      box(x, 9.71, 3.92, 0.44, 2.31, 0.44, scarlet)
      box(x, 9.71, 4.1, 0.49, 0.21, 0.49, chalk)
    } else {
      prop('umbrella', x, 11, 1.08, chalk, 0, 1)
      box(x, 10.18, 1.56, 0.14, 1, 0.14, iron)
      box(x, 10.18, 2.02, 1.61, 0.14, 1.23, timber)
    }
  }
  for (let i = 0; i < 4; i++) box(-4.42 - i * 0.49, 10.47, 0.43 - 0.12 * i, 0.52, 1.16 - i * 0.25, 3, concrete)
  prop('walker', -7, 10, 1, '#b14735')
  prop('fan', -8, 7.73, 0.98, '#276c76')
  prop('van', 28, 14, 0.91, '#eadcbf', 1.57)
  prop('car', 21, 14, 0.96, '#385975', 1.57)
}
function saxonnex(kit: PassageKit) {
  const { prop } = kit
  details.faucigny(kit)
  prop('alpage-chapel', 6, -16, 1.5)
  for (const s of [-1, 1]) {
    prop('chalet', 28 * s, -19, 1.18)
    prop('spruce', 18 * s, -21, 1.34)
    prop('spruce', 22 * s, -27, 0.87)
    for (let i = 0; i < 6; i++) prop('rock', s * (4 + i * 3), -10, 0.81 + (i % 3) * 0.33)
  }
}

// Summer fruitière with wheels of Beaufort in the market stalls.
function beaufort({ prop, box }: PassageKit) {
  for (let i = -1; i <= 1; i++) {
    const x = i * 10
    prop('chalet', x * 1.5, -23, 1.13)
    prop('stall', x, -10, 1.18, i === 0 ? '#377660' : '#aa392d')
    for (let j = -1; j <= 1; j++) {
      box(x + j, -8.6, 0.64, 0.92, 1.23, 0.85, timber)
      for (let k = 0; k < 2 + (j === 0 ? 2 : 0); k++)
        box(x + j, -8.6, 1.32 + k * 0.16, 0.73, 0.147, 0.74, k % 2 ? '#e79b38' : '#ffd675')
    }
    prop('walker', x - 2.7, -7.3)
  }
}

// https://www.voiron.fr/cms_viewFile.php?idtf=7329&path=OAP-Centre-ville.pdf#page=20
// Broad steps and twin Gothic spires above Place de la République.
function saintBruno({ box, prop }: PassageKit) {
  const ashlar = '#cfc3ae'
  box(0, -21, 6, 16, 16, 12, ashlar)
  for (let i = 0; i < 6; i++) box(0, -21, 14 + i, 12 - i * 2, 1.12, 12, ashlar)
  for (let i = 0; i < 9; i++) box(0, -15 + i * 0.54, 1.84 - i * 0.22, 17 + i * 0.33, 0.46, 0.59, chalk)
  for (const x of [-7, 7]) {
    box(x, -17, 9, 5, 21, 6.6, ashlar)
    for (const y of [6.8, 13.2, 19.5]) box(x, -17, y, 5.52, 0.57, 7, chalk)
    for (const s of [-1, 1]) {
      box(x + s * 2.15, -13.65, 10, 0.63, 19, 0.58, chalk)
      for (const y of [9.6, 16.3]) box(x + s * 0.87, -13.59, y, 1.02, 4, 0.27, shadow)
      box(x + s * 2.15, -13.65, 20.87, 0.43, 3.43, 0.44, chalk)
    }
    for (let i = 0; i < 12; i++) box(x, -17, 20 + i, 4.8 - 0.4 * i, 1.07, 5.3 - 0.43 * i, slate)
    box(x, -17, 32, 0.16, 2.4, 0.16, iron)
    box(x, -17, 32.5, 1.38, 0.2, 0.17, iron)
    prop('lamp', x * 1.83, -8)
    prop('broadleaf', x * 3, -16, 1.43)
  }
  for (const x of [-6.9, 0, 6.9]) {
    box(x, -13.5, 4.22, 3.04, 4.54, 0.48, shadow)
    for (let i = 0; i < 4; i++) box(x, -13.5, 6.61 + i * 0.38, 2.68 - 0.71 * i, 0.44, 0.49, shadow)
  }
  for (let i = -4; i <= 4; i++) box(0, -14.7, 11.46 + i * 0.52, Math.sqrt(25 - i * i) * 0.94, 0.56, 0.67, iron)
  box(0, -14.27, 11.46, 0.17, 4.75, 0.22, chalk)
  box(0, -14.27, 11.46, 4.83, 0.17, 0.22, chalk)
}

// https://www.facteurcheval.com/histoire/ — small grottos, pinnacles and
// the three colossal figures supporting the east façade's stone terrace.
function cheval({ box, prop }: PassageKit) {
  const ochre = '#bd955f'
  box(0, -19, 2.72, 24, 7.88, 7, ochre)
  for (let i = -6; i <= 6; i++) {
    const h = 7.6 + Math.cos(i * 3) * 1.75
    box(i * 2, -16, h * 0.45, 1.52, h * 1.1, 2.3, '#d4b683')
    box(i * 2, -14.79, 3.48, 0.78, 3.77, 0.29, shadow)
    for (let j = 0; j < 4; j++) box(i * 2, -16, h + j * 0.47, 1.89 - j * 0.48, 0.6, 2 - j * 0.54, ochre)
    prop('rock', i * 2, -13, 1.14, '#dbc099')
  }
  box(6, -13, 7.05, 9, 0.62, 3, chalk)
  for (const x of [3.3, 6, 8.7]) {
    box(x, -12.57, 2.82, 1.43, 5.24, 1.43, ochre)
    box(x, -12.57, 4.41, 2.02, 0.72, 1.8, chalk)
    box(x, -12.57, 5.64, 1.32, 1.96, 1.28, '#ddc294')
    box(x, -11.89, 5.62, 0.31, 0.89, 0.41, ochre)
    box(x, -12.57, 6.59, 1.84, 0.37, 1.89, chalk)
  }
  for (const s of [-1, 1]) {
    prop('broadleaf', s * 19, -15, 1.2)
    prop('hedge', s * 10, -8)
    prop('blooms', s * 4, -8, 1.7)
  }
}

// https://www.cevennes-tourisme.fr/organiser-son-sejour/poterie-danduze-les-enfants-de-boisset-anduze-fr-3858476/
// Glazed Anduze pots in front of a pottery yard, below the clock tower.
function anduze({ box, prop }: PassageKit) {
  prop('tower', 19, 24, 1.35)
  prop('bastide', -6, 21, 1.38)
  for (let i = -3; i <= 3; i++) {
    const x = i * 4
    prop('pot', x, 8.4, 1.27 + (i % 2) * 0.24, ['#de8836', '#a74e2a', '#547452', '#edb545'][(i + 3) % 4])
    box(x, 10, 0.71, 2.9, 1.49, 1.47, '#d28e52')
    for (let j = -1; j <= 1; j++) prop('pot', x + j, 10, 0.86, '#da9451', 0, 1.45)
    if (i % 3 === 0) prop('umbrella', x, 13, 1.12, '#efc351')
  }
  for (const x of [-25, -21, 24, 33]) prop('olive', x, 14, 1.3)
}

// https://www.saintguilhem-valleeherault.fr/mes-inspirations/legendaires/le-site-du-pont-du-diable/le-pont-du-diable
// Old masonry bridge on the downstream side of the road crossing.
function diable({ box, prop }: PassageKit) {
  for (const x of [-11, 11])
    for (let i = -10; i <= 10; i++) {
      const underside = -1.87 + 6.6 * Math.sqrt(1 - (i / 10) ** 2)
      const top = 5.52 + 0.45 * (1 - Math.abs(x + i) / 21)
      box(x + i, -22, (underside + top) / 2, 1.09, top - underside, 5, '#c2a277')
      box(x + i, -22, top + 0.23, 1.08, 0.54, 5.23, chalk)
      box(x + i, -19.42, underside + 0.29, 1.08, 0.68, 0.22, '#977854')
    }
  for (const s of [-1, 1]) {
    box(s * 25, -22, 2.5, 8, 7.3, 5, '#c2a277')
    for (let j = 0; j < 6; j++) prop('rock', s * (24 + j * 3), -18, 2 + j * 0.24)
    prop('holm-oak', s * 35, -15, 1.4)
  }
}

// https://www.cevennes-tourisme.fr/nature/paysages/mont-aigoual/
// Granite observatory, crenellated observation tower and wind instruments.
function aigoual({ box: site, prop }: PassageKit) {
  const box = details.elevation(site, -22, -23, -0.68, 6)
  // Instrument lawn, louvred thermometer screens and the pitched
  // observatory wing. Distinguish the approach from an ordinary fort.
  for (const u of [-21, -13]) {
    for (const s of [-1, 1]) site(u + s * 0.84, -10.1, 0.94, 0.18, 2.1, 0.24, chalk)
    site(u, -10.1, 2.38, 1.85, 1.32, 1.49, slate)
    for (let i = 0; i < 6; i++) site(u, -10.1, 1.81 + i * 0.22, 2.1, 0.14, 1.74, chalk)
    site(u, -10.1, 3.13, 2.34, 0.27, 2.07, chalk)
  }
  for (let i = -5; i <= 5; i++) {
    site(i * 4.22, -7.12, 0.62, 0.11, 1.41, 0.11, iron)
    for (const y of [0.65, 1.21]) site(i * 4.22, -7.12, y, 4.28, 0.074, 0.09, iron)
  }
  for (let i = 0; i < 6; i++) box(0, -22, 9.21 + i * 0.49, 28.98, 0.54, 10 - i * 1.65, slate)
  for (const sign of [-1, 1])
    for (const y of [2.4, 6.06]) {
      box(-14.12, -22 + sign * 2.39, y, 0.32, 2.38, 1.44, chalk)
      box(-14.32, -22 + sign * 2.39, y, 0.21, 1.81, 1.11, iron)
    }
  for (const h of [3, 7, 11]) box(-11.29, -17, h, 0.28, 1.94, 0.97, iron)
  site(22, -12, 5, 0.15, 10.22, 0.16, iron)
  for (let j = 0; j < 5; j++)
    site(22.62 + j * 1.1, -12, 9.65 - j * 0.22, 1.18, 1.72 - j * 0.25, 1.54 - j * 0.24, j % 2 ? chalk : '#d25a38', -0.2)

  const granite = '#a29a8a'
  box(0, -22, 3.25, 28, 10, 9, granite)
  box(0, -22, 8.55, 29, 0.77, 10, slate)
  for (let i = -5; i <= 5; i++)
    for (const y of [2.4, 6.06]) {
      box(i * 2.46, -17.46, y, 1.42, 2.18, 0.27, chalk)
      box(i * 2.46, -17.31, y, 1.08, 1.83, 0.19, iron)
    }
  box(-8, -17, 6.56, 6.36, 16, 6.36, granite)
  box(-8, -17, 14.31, 7, 0.78, 7, chalk)
  for (let i = -2; i <= 2; i++)
    for (const s of [-1, 1]) {
      box(-8 + i * 1.5, -17 + s * 3, 15.09, 0.81, 1, 0.85, granite)
      if (Math.abs(i) < 2) box(-8 + s * 3, -17 + i * 1.5, 15.09, 0.85, 1, 0.81, granite)
    }
  for (const y of [3, 7, 11]) box(-8, -13.72, y, 1.1, 1.88, 0.21, iron)
  for (const x of [-8, 10]) {
    box(x, -17, 14, 0.18, 12, 0.18, slate)
    for (const h of [16, 19]) {
      box(x, -17, h, 2.88, 0.13, 0.19, slate)
      for (const s of [-1, 1]) box(x + s * 1.4, -17, h + 0.23, 0.38, 0.48, 0.38, chalk)
    }
  }
  for (let i = -5; i <= 5; i++) prop('rock', i * 4.8, -11, 1 + (i % 3) * 0.21)
}

// Short dry-stone terraces below the wooded bank at Brison.
function brison({ box, prop }: PassageKit) {
  for (let i = 0; i < 14; i++) {
    const u = -39 + 5.2 * i
    box(u, 9.7, 0.48, 5.55, 2.15, 1.2, i % 2 ? '#998e7c' : '#aca795')
    box(u, 9.7, 1.65, 5.53, 0.23, 1.46, chalk)
    prop(i % 3 ? 'broadleaf' : 'spruce', u, 15 + 1.7 * Math.cos(i), 0.98, 1, i)
    prop('blooms', u, 8.55, 1.17)
  }
}

// The same stretch of hillside is ridden twice. The race decorations
// recall the world championship held here in 1980.
function domancy({ box, prop }: PassageKit) {
  const bands = ['#1975ad', '#bd2933', '#24242e', '#eab520', '#228858']
  for (const u of [-28, -12, 7, 23]) {
    box(u, -8.2, 2.76, 0.11, 5.69, 0.11, iron)
    box(u, -8.97, 4.12, 0.12, 2.78, 1.5, '#fffbed')
    bands.forEach((c, i) => box(u - 0.08, -8.97, 4.61 - 0.23 * i, 0.08, 0.237, 1.51, c))
  }
  prop('field-barn', 3, -21, 1.14)
  for (const u of [-35, -22, -9, 14, 29]) {
    prop('broadleaf', u, -14.9, 0.88, 1, u)
    prop('hedge', u, -10.7, 1.2, 1, u)
  }
}

// Frame the ski area against the mountains beyond the road. Keep the
// cable and cabin in one tangent frame, clear of the race gantry.
function bettex({ box, prop }: PassageKit) {
  for (const d of [-22, 18]) {
    box(0, d, 5.7, 0.95, 13.8, 1.09, '#647276')
    box(0, d, 12.35, 7.94, 0.72, 0.86, iron)
    for (const u of [-3, 3]) box(u, d, 12.84, 0.49, 0.49, 3.5, slate)
  }
  for (const u of [-3, 3]) box(u, -2, 12.95, 0.1, 0.098, 41, iron)
  box(-3, 10, 12.4, 0.17, 1.15, 0.22, iron)
  box(-3, 10, 10.67, 2.29, 2.46, 2.45, '#b9322d')
  box(-3, 10, 10.92, 2.34, 1.23, 2.52, '#1a3744')
  box(-3, 10, 11.84, 2.43, 0.22, 2.63, chalk)
  prop('chalet', 14, 19, 1.13)
  prop('chalet', 37, 22, 1.28)
  for (const u of [-25, -14, 25, 50]) prop('spruce', u, 16, 1.1, 1, u)
}

// Long, receding south-facing balconies on the Plateau d'Assy.
// https://www.passy-mont-blanc.com/decouvrir-passy/destination-culturelle/les-sanatoriums-du-plateau-d-assy/
function assy({ box, prop }: PassageKit) {
  box(0, 22, 5.25, 26, 13.5, 8, chalk)
  for (let i = 0; i < 4; i++) {
    const h = 2.27 + i * 2.81
    box(0, 17.87, h, 25, 1.88, 0.38, '#34515a')
    box(0, 16.9, h - 0.99, 26.4, 0.57, 2.48, '#fffdec')
    box(0, 15.7, h - 0.21, 26.4, 0.11, 0.13, slate)
  }
  for (let i = -4; i <= 4; i++) box(i * 3.15, 16.95, 5.6, 0.21, 12.1, 2.67, chalk)
  box(-10, 22, 6.96, 4, 15.74, 9, '#bd9b75')
  for (const u of [-25, -16, 15, 21, 40]) prop('spruce', u, 12, 1.17, 1, u)
}

function queige({ prop }: PassageKit) {
  prop('field-barn', 2, -17, 1.03)
  for (let j = 0; j < 11; j++) {
    const u = -48 + j * 9.7
    if (Math.abs(u) > 10) prop('broadleaf', u, -13.1, 0.94 + 0.16 * Math.sin(u), 1, u)
    prop('shrub', u, -9.1, 1.15, 1, u)
  }
}

function pre({ box, prop }: PassageKit) {
  // Grazing land on the open side before the plunge to Roselend.
  for (let i = 0; i < 17; i++) {
    const u = -39 + i * 4.74
    box(u, 9, 0.56, 0.13, 1.55, 0.13, timber)
    box(u, 9, 1.04, 4.89, 0.12, 0.15, timber)
    if (i % 3 === 1) prop('cow', u, 13 + 0.8 * Math.cos(i), 1.08, '#fff8dd', i * 2.7)
    if (i % 2) prop('blooms', u + 1.2, 7.8, 1.2, 1, u)
  }
}

function bisanne({ prop, box }: PassageKit) {
  for (const u of [-54, -32, -15, 14, 28, 46]) {
    box(u, -7, 1.66, 0.11, 3.77, 0.11, '#e45927')
    box(u, -7, 3.15, 0.12, 0.32, 0.12, chalk)
    prop('rock', u, -8.5, 0.84, '#a2a292', u, -0.21)
  }
}
