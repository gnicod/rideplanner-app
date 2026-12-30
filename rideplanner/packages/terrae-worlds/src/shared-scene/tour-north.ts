import type { Passage, PassageKit as Kit } from './tour-passage'
import * as details from './tour-details'

// Distances from the start of the racing trace, excluding the neutral rollout.
// https://cdn.cyclingstage.com/images/tour-de-france/2027/stage-1.gpx
// https://cdn.cyclingstage.com/images/tour-de-france/2027/stage-2-route.gpx (same pattern for 3–7)
// Fractions use the lengths of those traces. Buildings across a square, estate
// or harbour are set back from the kerb but brought nearer for the shorter rides.
const slate = '#464956',
  limestone = '#f2e3bf',
  bronze = '#393946',
  oak = '#744532'
const borders = { wall: '#bc886d', roof: slate }
const breton = { wall: '#ddceb1', roof: '#404653' }
const loire = { wall: limestone, roof: '#515769' }

export const north: Record<number, Passage[]> = {
  // https://www.scotborders.gov.uk/news/article/4897/world-s-biggest-bike-race-set-for-scottish-borders-in-2027
  1: [
    { at: 0.097, name: 'Moorfoot Hills', scene: 'pass' }, // 17.84 km
    { at: 0.1979, name: 'Innerleithen', scene: 'village', ...borders }, // 36.39 km
    { at: 0.3033, name: 'Galashiels', build: details.gala, side: 1, scene: 'town', ...borders }, // 55.77 km
    { at: 0.3381, name: 'Melrose Abbey', scene: 'park', side: -1, build: abbey }, // 62.16 km
    { at: 0.5068, name: 'Hawick', scene: 'town', side: -1, ...borders, build: clockHall }, // 93.18 km
    { at: 0.6858, name: 'Newcastleton', scene: 'village', ...borders }, // 126.10 km
  ],
  // https://englishlakes.co.uk/events/2027-tour-de-france-stage-2-keswick-to-liverpool/
  2: [
    { at: 0.0692, name: 'Grasmere', scene: 'river', side: 1 }, // 15.55 km, lake to west
    { at: 0.2433, name: 'Morecambe Bay', build: details.sands, scene: 'coast', side: 1 }, // 54.65 km
    { at: 0.3648, name: 'Lancaster', build: details.ashton, side: -1, scene: 'city', wall: '#c79066', roof: slate }, // 81.92 km
    { at: 0.3958, name: 'Jubilee Tower', scene: 'pass', side: 1, build: jubilee }, // 88.89 km
    { at: 0.5029, name: 'Forest of Bowland', scene: 'pass', side: -1 }, // 112.94 km, exposed fell
    { at: 0.6114, name: 'Blackburn', scene: 'town', wall: '#b4674e', roof: slate }, // 137.31 km
  ],
  // https://industry.visitwales.com/get-involved/welcoming-cyclists-wales/learn-more-about-le-tour-de-france-coming-cymru-2027
  3: [
    { at: 0.078, name: 'Y Drenewydd', scene: 'town', wall: '#eed7b4', roof: slate }, // 17.42 km
    {
      at: 0.2681,
      name: 'Llandrindod Wells',
      build: details.signalBox,
      side: 1,
      scene: 'town',
      wall: '#bd7054',
      roof: slate,
    }, // 59.85 km
    { at: 0.3223, name: 'Llanfair-ym-Muallt', scene: 'bridge', side: 1 }, // 71.93 km, Wye
    { at: 0.4856, name: 'Aberhonddu', scene: 'bridge', side: 1, build: brecon }, // 108.38 km
    { at: 0.5453, name: 'Bannau Brycheiniog', scene: 'pass', side: -1 }, // 121.70 km
    { at: 0.6558, name: 'Rhigos', build: details.rhigos, scene: 'cliff', side: 1 }, // 146.36 km
    { at: 0.7589, name: 'Rhondda', scene: 'pass', side: -1 }, // 169.37 km
  ],
  // https://www.encotentin.fr/temps-fort/le-tour-de-france/
  4: [
    { at: 0.3559, name: 'Flamanville', scene: 'village', ...breton }, // 60.92 km
    { at: 0.4859, name: 'Bricquebec', scene: 'town', side: -1, ...breton, build: keep }, // 83.18 km
    { at: 0.5605, name: 'Valognes', scene: 'town', ...loire }, // 95.96 km
    { at: 0.7328, name: 'Barfleur', scene: 'coast', side: 1, ...breton, build: quai }, // 125.44 km
    { at: 0.7731, name: 'La Pernelle', build: details.pernelle, side: -1, scene: 'village', ...breton }, // 132.35 km
  ],
  // https://www.letour.fr/fr/actus/2027/etape-5/pontorson-plumelec/1356691
  5: [
    { at: 0.2094, name: 'Combourg', scene: 'park', side: 1, build: combourg }, // 37.33 km
    { at: 0.503, name: 'Saint-Méen-le-Grand', scene: 'town', ...breton, side: -1, build: champions }, // 89.67 km
    { at: 0.5856, name: 'Mauron', scene: 'village', ...breton }, // 104.40 km
    { at: 0.7004, name: 'Ploërmel', build: details.orrery, side: 1, scene: 'town', ...breton }, // 124.86 km
    { at: 0.8072, name: 'Sérent', scene: 'fields', side: 1 }, // 143.89 km
  ],
  // https://www.rochefortenterre-tourisme.bzh/sinspirer/evenements/tour-de-france-2027-questembert-et-rochefort-en-terre/
  // https://tourdefranceparcours.fr/tour-de-france-2027/etape-6-2027/
  6: [
    { at: 0.1112, name: 'Questembert', scene: 'town', side: -1, ...breton, build: halles }, // 21.47 km
    { at: 0.168, name: 'Rochefort-en-Terre', build: details.stoneWell, side: -1, scene: 'village', ...breton }, // 32.44 km
    { at: 0.2946, name: 'Redon', build: details.redon, scene: 'bridge', side: 1 }, // 56.91 km, Pont Saint-Nicolas
    { at: 0.3952, name: 'Guémené-Penfao', scene: 'river', side: -1 }, // 76.34 km
    { at: 0.4931, name: 'Nozay', scene: 'town', ...breton }, // 95.24 km
    { at: 0.7496, name: 'Candé', scene: 'village', ...loire }, // 144.79 km
  ],
  // https://www.chambord.org/actualites/tour-de-france-2027-chambord-arrivee-du-contre-la-montre
  // https://www.departement41.fr/actualite/tour-de-france-2027-contre-la-montre-blois-chambord-le-9-juillet/
  7: [
    { at: 0.0318, name: 'Pont Jacques-Gabriel', scene: 'bridge', side: -1, build: obelisk }, // 1.22 km
    { at: 0.2267, name: 'Cellettes', scene: 'village', ...loire }, // 8.67 km
    { at: 0.3745, name: 'Troussay', build: details.troussay, scene: 'vineyard', side: 1 }, // 14.31 km
    { at: 0.4663, name: 'Cheverny', scene: 'park', side: -1, build: cheverny }, // 17.82 km
    { at: 0.5018, name: 'Cour-Cheverny', scene: 'town', ...loire }, // 19.18 km
    { at: 0.7495, name: 'Mont-près-Chambord', scene: 'village', ...loire }, // 28.65 km
  ],
}

// Melrose, roofless red sandstone transept. Leave sky through the tracery.
// https://www.openstreetmap.org/way/68424457
function abbey({ box: site, prop }: Kit) {
  // A diagonal view through the tracery. The approach side stays clear
  // of trees, with the old kirkyard and fragments below the transept.
  const box = details.elevation(site, -18, -24, -0.78, 4)
  for (let i = 0; i < 8; i++) {
    const u = -26 + i * 4.74,
      d = -11 - (i % 3) * 1.86
    site(u, d, 0.64, 0.69, 1.52, 0.41, '#968373', 0.09 * Math.sin(i))
    site(u, d, 1.43, 0.57, 0.28, 0.4, '#bda78d')
    if (i % 3 === 0) site(u, d, 1.14, 1.18, 0.25, 0.43, '#968373')
  }
  for (const u of [-33, -25, -17, 13, 21, 29]) {
    site(u, -8, 0.42, 8.07, 1.24, 0.71, '#a87156')
    site(u, -8, 1.09, 8.13, 0.21, 0.84, '#c59876')
  }
  for (const u of [-12, 8]) site(u, -8, 0.83, 1.14, 2.13, 1.12, '#b58360')

  const ashlar = '#b97759',
    trim = '#dfaa80'
  for (const s of [-1, 1]) {
    box(7 * s, -20, 7, 3, 18, 8, ashlar)
    box(7 * s, -15.8, 8, 1.3, 19, 1.5, trim)
    box(7 * s, -16, 18, 0.75, 2, 0.75, ashlar)
    box(14 * s, -21, 2, 12, 7, 2, ashlar)
    for (let i = 0; i < 4; i++) {
      const u = s * (9.6 + i * 3.1)
      box(u, -20, 4, 1, 10 - i * 0.85, 3, trim)
      box(u, -20, 8.85 - i * 0.78, 1.42, 0.51, 3.55, ashlar)
    }
    for (let i = 0; i < 9; i++) {
      const x = 5.5 - i * 0.63
      box(x * s, -17, 13 + i * 0.65, 1.36, 1.05, 2, ashlar)
      box(x * s, -16.5, 11.86 + i * 0.65, 0.94, 0.61, 0.66, trim)
    }
    prop('broadleaf', s * 32, s < 0 ? -35 : -19, 1.2)
  }
  box(0, -18, 1, 12, 6, 3, ashlar)
  for (let i = -3; i <= 3; i++)
    box(i * 1.35, -17, 8.48 - Math.abs(i) * 0.56, 0.31, 9.3 - Math.abs(i) * 1.12, 0.52, trim)
  for (let i = -3; i <= 3; i++) prop('shrub', i * 6, -10, 1.1)
}

// The projecting town hall clock is only 11 m from the trace.
// https://www.openstreetmap.org/node/12920399864
function clockHall({ box, prop }: Kit) {
  box(0, -14, 5, 24, 14, 9, '#b57657')
  box(0, -14, 13, 25, 2.1, 10, slate)
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      for (const y of [2.4, 6.6, 10.2]) box(s * (4 + i * 3.1), -9.4, y, 1.49, 2.4, 0.4, bronze)
    }
  box(0, -10, 8, 5, 20, 5, '#c3845f')
  for (let j = 0; j < 7; j++) box(0, -10, 18 + j * 1.13, 5.8 - j * 0.89, 1.27, 5.8 - j * 0.89, slate)
  for (const y of [11.8, 17.1]) box(0, -10, y, 5.65, 0.42, 5.65, limestone)
  for (const z of [-1, 0, 1]) box(0, -7.4, 14.4 + z, 3.1 - Math.abs(z) * 0.69, 1.05, 0.21, limestone)
  box(0, -7.21, 14.87, 0.18, 1.1, 0.19, bronze)
  box(-0.48, -7.21, 14.34, 1.1, 0.2, 0.17, bronze)
  for (const u of [-15, 15]) prop('lamp', u, -7)
}

// https://www.openstreetmap.org/way/200987541
function jubilee({ box, prop }: Kit) {
  const grit = '#958570'
  box(0, 10, 3.2, 5.5, 10, 5.5, grit)
  box(0, 10, 8.2, 6, 0.45, 6, '#c9b797')
  for (const s of [-1, 1])
    for (let i = -2; i <= 2; i++) {
      box(i * 1.24, 10 + s * 2.52, 8.87, 0.72, 1, 0.75, grit)
      if (Math.abs(i) < 2) box(s * 2.52, 10 + i * 1.24, 8.87, 0.75, 1, 0.72, grit)
    }
  box(0, 7.2, 4.7, 1.47, 2.81, 0.28, bronze)
  for (let i = 0; i < 12; i++) {
    box(5.5 - i * 0.48, 6.45, 0.29 * i + 0.21, 0.53, 0.27, 1.32, grit)
    box(5.5 - i * 0.48, 5.89, 0.29 * i + 1.23, 0.63, 0.1, 0.11, bronze)
    if (i % 2 === 0) box(5.5 - i * 0.48, 5.89, 0.29 * i + 0.71, 0.09, 1, 0.1, bronze)
  }
  for (const u of [-21, -17, -10, 18, 23, 30]) prop('sheep', u, 11 + Math.cos(u) * 4, 1, 1, u)
}

// Across the Usk the old castle and hotel rise over the north bank.
// https://www.openstreetmap.org/way/713913453
function brecon({ box, prop }: Kit) {
  box(-33, 17, 3, 25, 12, 10, '#e4d3b3')
  box(-33, 17, 9.5, 26, 1.6, 11, slate)
  for (let i = 0; i < 7; i++) for (const y of [2.7, 6.7]) box(-42 + i * 3.1, 11.87, y, 1.35, 2.19, 0.33, bronze)
  for (const x of [-46, -20]) {
    box(x, 16, 5, 5, 15, 7, '#8e7961')
    for (let i = -1; i <= 1; i++) box(x + i * 1.84, 12.76, 13, 1.1, 1.32, 1, '#aa8c6f')
  }
  for (let i = -7; i <= 7; i++) {
    box(i * 6, 5.7, 0.33, 6.02, 1.27, 0.64, '#988478')
    box(i * 6, 5.7, 1, 6.02, 0.16, 0.71, '#cebc9b')
    if (i % 4 === 0) prop('lamp', i * 6, 6.32)
  }
}

// Polygonal keep and lower defensive wall seen from the southern approach.
// https://www.openstreetmap.org/way/536730030
function keep({ box, prop }: Kit) {
  const stone = '#a9987a'
  box(0, -13, 2, 38, 8, 2.5, stone)
  for (let j = -9; j <= 9; j++) box(2 * j, -12.5, 6.5, 1.14, 1.19, 1.39, stone)
  for (let j = -3; j <= 3; j++) {
    const w = 12 - Math.max(0, Math.abs(j) - 1) * 2.22
    box(0, -19 + j * 1.64, 10, w, 25, 1.73, j % 2 ? '#b49f85' : stone)
    box(0, -19 + j * 1.64, 22.4, w + 0.52, 0.51, 1.84, '#ddc69f')
  }
  for (const u of [-2, 0, 2]) for (const y of [9, 15, 20]) box(u, -13.13, y, 0.65, 2.3, 0.32, bronze)
  for (const u of [-23, 21, 29]) prop('broadleaf', u, -17, 1.38)
}

// Barfleur. Set the hulls on the waterline and give the fishers a quay.
// https://www.openstreetmap.org/node/6697080318
function quai({ box: site, prop }: Kit) {
  for (let i = -9; i <= 9; i++) {
    const x = i * 4.73
    site(x, 8.24, -1.11, 4.92, 2.32, 5.51, '#8a8477')
    site(x, 10.94, 0.09, 4.84, 0.22, 0.47, limestone)
    if (i % 2 === 0) {
      site(x, 10.53, 0.39, 0.39, 0.86, 0.54, bronze)
      site(x, 10.53, 0.78, 0.85, 0.23, 0.54, bronze)
    }
  }
  const box: Kit['box'] = (x, d, y, w, h, l, c, lean, turn) => {
    const shore = d < 8
    site(x, shore ? d + 1 : d + (x < 0 ? 4.7 : 8), shore ? y + 0.1 : y - 1.11, w, h, l, c, lean, turn)
  }
  for (const x of [-21, -7, 7, 21]) {
    site(x, 9, 2.94, 0.17, 6.21, 0.17, bronze)
    site(x, 9, 6.18, 1.03, 0.47, 0.52, limestone)
    prop('walker', x + 2.35, 7.77, 1, '#254377', 0, 0.11)
  }
  for (const u of [-13, 12]) {
    box(u, 11, 0.42, 9, 1.25, 3, oak)
    box(u, 11, 1.25, 11, 1.11, 4, u > 0 ? '#26607a' : '#ae3a25')
    box(u, 11, 1.88, 11.34, 0.26, 4.25, limestone)
    box(u + 1, 11, 2.86, 3.42, 2, 2.86, limestone)
    box(u + 1, 9.55, 3.21, 2.87, 0.93, 0.12, bronze)
    box(u + 1, 11, 3.98, 3.82, 0.32, 3.42, slate)
    box(u - 2, 11, 4, 0.19, 8, 0.19, oak)
    box(u - 1.13, 11, 7.28, 1.78, 1.1, 0.11, '#cf3932')
    for (let i = 0; i < 5; i++) {
      const x = u + 3 - i * 1.57
      box(x, 6.88, 0.55, 1.23, 1, 0.91, i % 2 ? oak : '#caa457')
      box(x, 9, 1.36, 0.42, 0.71, 0.45, i % 2 ? '#ff8b31' : limestone)
    }
    for (const s of [-1, 1]) {
      const dx = s * 5
      box(u - 2 + dx * 0.5, 11, 4.72, 7.12, 0.1, 0.11, bronze, -s * 0.81)
      box(u + 1 + s * 0.75, 9.43, 3.21, 0.11, 0.99, 0.14, limestone)
    }
  }
  prop('van', 32, 8.29, 1, '#c8d3d9', Math.PI / 2, 0.12)
}

// Château de Combourg, across Rue Châteaubriand, west of the trace.
function combourg({ box, prop }: Kit) {
  box(0, 21, 6, 25, 15, 10, '#b69d79')
  for (let j = 0; j < 5; j++) box(0, 21, 14 + j, 24 - j, 1.15, 11 - j * 2, slate)
  for (let j = -2; j <= 2; j++) for (const y of [5, 10]) box(j * 3.2, 15.92, y, 1.12, 2.21, 0.39, bronze)
  for (const u of [-11, 11]) {
    box(u, 17, 7, 8, 20, 6, '#ac9478')
    box(u, 17, 7, 6, 20, 8, '#c1aa84')
    for (let j = 0; j < 9; j++) box(u, 17, 17 + j, 9 - j, 1.17, 9 - j, slate)
    for (const y of [3, 8, 13]) box(u, 12.96, y, 1.12, 2.27, 0.28, bronze)
    prop('broadleaf', 2 * u, 15, 1.6)
  }
}

// A roadside celebration in the home town of Louison Bobet.
function champions({ box, prop }: Kit) {
  for (const u of [-14, 0, 14]) {
    box(u, -9, 3, 0.14, 6, 0.14, slate)
    box(u, -9, 5.3, 3, 0.12, 0.13, oak)
    box(u, -9, 4.09, 1.83, 2.45, 0.14, '#ffc626')
    box(u, -9, 4.82, 3.04, 0.92, 0.17, '#ffc626')
    for (const y of [3.19, 3.54]) box(u, -8.89, y, 1.87, 0.17, 0.1, bronze)
    prop('stall', u, -14)
    for (let j = -2; j <= 2; j++) prop('fan', u + j * 1.24, -6.8, 1, j % 2 ? '#fff5dc' : '#202331')
  }
}

// Seventeen oak bays on granite shoes. https://pop.culture.gouv.fr/notice/merimee/PA00091601
function halles({ box, prop }: Kit) {
  for (let j = 0; j < 18; j++) {
    const x = (j - 8.5) * 2.85
    for (const d of [-8, -18]) {
      box(x, d, 0.28, 0.84, 1.1, 0.84, '#aa9881')
      box(x, d, 2.64, 0.42, 3.94, 0.42, oak)
    }
    box(x, -13, 4.46, 0.39, 0.39, 10.5, oak)
  }
  for (let k = -2; k <= 2; k++)
    for (let j = 0; j < 8; j++) {
      box(k * 10, -13, 4.91 + j * 0.51, 10.12, 0.58, 11.8 - j * 1.48, slate)
    }
  for (let i = -2; i <= 2; i++) {
    prop('stall', i * 8.55, -11)
    prop('walker', i * 8.55 + 1.3, -6.51)
  }
}

// The 14 m pyramid at midspan, upstream of the carriageway.
// https://www.bloischambord.com/lactu/carnet-dambiances/lhistoire-a-travers-les-ponts-de-blois-chambord/
function obelisk({ box }: Kit) {
  box(0, -7, 1, 3.5, 4, 3.5, limestone)
  for (const y of [0.37, 3.08]) box(0, -7, y, 3.77, 0.44, 3.77, '#c8af85')
  box(0, -5.24, 1.73, 1.63, 1.47, 0.15, bronze)
  for (let i = 0; i < 22; i++) {
    const w = 2.46 - i * 0.109
    box(0, -7, 3.45 + i * 0.49, w, 0.55, w, limestone)
  }
}

// Cheverny's five pale pavilions and hipped slate roofs seen across the lawn.
// https://www.openstreetmap.org/way/107251244
function cheverny({ box: site, prop }: Kit) {
  // The park opens to reveal the whole garden front, not the blind gable.
  const box = details.elevation(site, -21, -28, -0.61, 8)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const u = s * (6 + i * 4)
      site(u, -8.7, 0.76, 4.11, 1.43, 1.13, '#41682e')
      site(u, -9.6, 0.41, 4.09, 0.77, 0.94, '#68833b')
      prop('blooms', u, -7.42, 1.26, i % 2 ? '#cf537d' : '#fff0c1')
    }
    site(s * 4, -8.74, 1.61, 1.35, 3.69, 1.35, limestone)
    site(s * 4, -8.74, 3.51, 1.69, 0.41, 1.69, '#dec292')
    site(s * 4, -8.74, 3.98, 0.61, 0.67, 0.61, '#bf9659')
  }
  box(0, -16.2, 2.48, 2.51, 5.08, 0.56, bronze)
  for (const u of [-10.7, -5.66, 5.66, 10.7]) {
    box(u, -16.89, 4.42, 0.51, 9.07, 0.59, '#fff2dc')
    box(u, -16.91, 9.05, 0.81, 0.41, 0.76, '#ead2a4')
  }
  for (let i = -5; i <= 5; i++) {
    box(i * 3.71, -17.33, 10.36, 1.48, 2.27, 1.28, '#f0d7a8')
    box(i * 3.71, -16.6, 10.41, 0.84, 1.51, 0.22, bronze)
  }

  for (const i of [-2, -1, 0, 1, 2]) {
    const x = i * 8.25,
      h = i === 0 ? 14 : i % 2 ? 9 : 12
    box(x, -21, h / 2 - 1, 8.39, h + 2, 8, limestone)
    for (let j = 0; j < 5; j++) box(x, -21, h + 0.59 + j * 0.95, 8.78 - j * 1.34, 1, 8.74 - j * 1.5, slate)
    for (const y of [2.12, 6.39, 10.73])
      if (y < h) {
        for (const u of [-2.49, 0, 2.49]) {
          box(x + u, -16.94, y, 1.35, 2.68, 0.22, '#425263')
          box(x + u, -16.79, y, 0.13, 2.71, 0.12, limestone)
          box(x + u, -16.79, y + 0.49, 1.39, 0.14, 0.13, limestone)
        }
      }
    box(x, -21, h - 0.16, 8.69, 0.45, 8.55, '#fff4d2')
    if (i % 2 === 0) for (const side of [-1, 1]) box(x + side * 2.97, -21, h + 2.6, 0.81, 5.91, 1.3, limestone)
  }
  for (const sign of [-1, 1]) {
    prop('broadleaf', sign * 39, sign < 0 ? -39 : -24, 1.42)
    prop('walker', sign * 2.7, -11, 1, 1, 0.3)
  }
}
