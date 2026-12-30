import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place } from './tour-roadside'
import type { tourSites } from './tour-sites'

type Site = keyof typeof tourSites
// Length of the built-up run-in, floors, building line, spacing between
// side streets, wall, roof, shutters. Distances are on the miniature route.
type Block = [number, number, number, number, string, string, string]
const blocks: Partial<Record<Site, Block>> = {
  'gt-miramare': [1250, 4, 14, 7, '#ebd4b8', '#955b46', '#49695f'],
  'gt-koper': [1600, 3, 18, 8, '#eddbbd', '#a45840', '#59857d'],
  'gt-lanciano': [1350, 3, 14, 6, '#ddbe9c', '#ad6748', '#535545'],
  'gt-campo': [590, 2, 12, 5, '#c7bcac', '#805545', '#536060'],
  'gt-napoli': [2200, 5, 15, 8, '#e3ac78', '#ad6544', '#46675c'],
  'gt-norcia': [610, 2, 14, 5, '#dac3a7', '#945b4b', '#5b674d'],
  'gt-reggio': [2100, 4, 14, 6, '#df9f6b', '#a55740', '#4e654d'],
  'gt-milano': [2450, 5, 15, 8, '#dcc4a1', '#806867', '#354f4d'],
  'gt-aprica': [980, 3, 15, 7, '#e6c6a9', '#775446', '#704435'],
  'gt-veneto': [540, 2, 16, 6, '#e0c49f', '#ab6540', '#52604b'],
  'gt-campiglio': [800, 3, 16, 5, '#f3d9bb', '#654c48', '#643e30'],
  'gt-sacile': [1100, 3, 13, 6, '#d7ad91', '#995540', '#416456'],
  'gt-colosseo': [2450, 4, 18, 9, '#d8ae87', '#854937', '#455e50'],
  'gt-carlisle': [1500, 2, 14, 6, '#a85e49', '#494858', '#f0dfc2'],
  'gt-mersey': [2300, 5, 19, 7, '#d2bda6', '#555564', '#efdbb6'],
  'gt-cardiff': [1550, 3, 16, 6, '#ccaf87', '#514d4d', '#efe0bd'],
  'gt-cherbourg': [980, 3, 16, 6, '#b7b2a1', '#414b59', '#eeeeee'],
  'gt-angers': [1850, 4, 16, 7, '#e0cdb0', '#444755', '#697889'],
  'gt-plumelec': [430, 2, 13, 5, '#cfbda3', '#414558', '#40556b'],
  'gt-forge': [1050, 2, 17, 5, '#bc856a', '#6c5550', '#535a58'],
  'gt-sallanches': [860, 3, 14, 7, '#dcc7b0', '#795449', '#695048'],
  'gt-mende': [2160, 3, 14, 7, '#dec096', '#665856', '#6e766c'],
  'gt-valence': [1980, 4, 19, 8, '#e8c496', '#a75b46', '#497279'],
  'gt-peyrou': [2700, 4, 15, 6, '#f0d7ad', '#a96a4a', '#5d7768'],
  'gt-albi': [1420, 3, 14, 6, '#bb6f55', '#964e37', '#4d605e'],
  'gt-capitole': [3000, 4, 16, 8, '#d0876d', '#a05a44', '#6192a0'],
  'gt-pau': [1600, 4, 14, 6, '#ebcfac', '#454758', '#4b675f'],
  'gt-laruns': [700, 2, 15, 6, '#dfd1bd', '#4d525e', '#894f38'],
  'gt-libourne': [390, 2, 20, 7, '#dfc4a0', '#8c523f', '#527270'],
  'gt-sacre-coeur': [2800, 5, 17, 7, '#e9d8bd', '#545a66', '#444754'],
}

export function approachDistrict(
  key: Site,
  track: Track,
  finish: number,
  sight: number,
  mirror: boolean,
  place: Place,
  occupied?: (s: number) => boolean,
) {
  const palette = blocks[key]
  if (!palette) return
  const [extent, floors, setback, block, paint, roof, shutter] = palette
  const paris = key === 'gt-sacre-coeur',
    montpellier = key === 'gt-peyrou'
  const stone = '#e9dcbe',
    iron = '#3c4248'
  const start = finish - extent
  const inside = (s: number) => s >= start && s < finish + (key === 'gt-mende' ? -1470 : 190)
  const frontage = (s: number) =>
    inside(s) && Math.abs(s - sight) > (montpellier ? 340 : key === 'gt-albi' && s < sight ? 232 : 145)
  const brit = ['gt-carlisle', 'gt-cardiff', 'gt-mersey'].includes(key)
  const wide = ['gt-valence', 'gt-mersey', 'gt-capitole', 'gt-milano', 'gt-peyrou'].includes(key)
  function render(a: number, b: number) {
    if (b < start || a >= finish + 190) return
    for (let n = Math.ceil((a - start) / 12); start + n * 12 < b; n++) {
      const s = start + n * 12
      if (!frontage(s) || occupied?.(s)) continue
      const p = trackAt(track, s),
        [tx, tz] = tangentAt(track, s)
      const yaw = -Math.atan2(tz, tx),
        grade = Math.atan2(trackAt(track, s + 6).y - trackAt(track, s - 6).y, 12)
      for (const side of [-1, 1]) {
        const sign = side * (mirror ? -1 : 1)
        const phase = n + (side === 1 ? 2 : 0)
        const cross = phase % block === 0
        const broadway = key === 'gt-capitole' || key === 'gt-peyrou'
        const base = setback + (phase % 11 < 3 ? 1 : 0) + (broadway ? 5 : 0)
        const facade = base - 4.25
        const hue = phase % 5
        const box = (x: number, d: number, y: number, w: number, h: number, l: number, c: string, pitch = 0) => {
          place('box', p.x + x * tx - d * sign * tz, p.y + y, p.z + x * tz + d * sign * tx, w, h, l, c, yaw, pitch)
        }
        const pavement = base - 3.49
        box(0, 3.54 + pavement / 2, -0.26, 12.65, 0.69, pavement, cross ? '#737578' : '#bcb6a7', grade)
        box(0, 3.67, 0.04, 12.35, 0.17, 0.21, stone, grade)
        // Keep the seafront and public gardens open, with a second
        // building line on the skyline beyond intersecting streets.
        const open =
          (key === 'gt-peyrou' && Math.abs(finish - s - 380) < 48) ||
          (key === 'gt-koper' && side === 1 && s > finish - 450) ||
          (side === -1 && ['gt-miramare', 'gt-cherbourg', 'gt-napoli', 'gt-mersey', 'gt-koper'].includes(key)) ||
          (side === 1 && key === 'gt-cardiff' && n % 31 < 10)
        if (!open) {
          const h2 = 4 + 3 * (floors + (phase % 4))
          box(0, base + 20, h2 / 2 - 2, 14, h2 + 4, 12, phase % 3 ? paint : '#b8afa0')
          box(0, base + 20, h2, 14, 0.91, 12.4, roof)
          if (!cross) {
            const levels = floors + (phase % 5 === 1 ? 1 : 0)
            const h = 4 + levels * 2.88
            const wall = hue === 1 ? '#e4d7bd' : hue === 3 ? '#c5aa8b' : paint
            box(0, base, h / 2 - 1.6, 12.4, h + 3.2, 8.5, wall)
            box(0, base, h + 0.47, 12.58, 1.1, 8.84, roof)
            box(0, facade, h, 12.43, 0.44, 0.74, stone)
            box(0, facade, 3.68, 12.4, 0.28, 0.59, stone)
            box(3.9, base, h + 1, 0.87, 2.4, 0.86, wall)
            if (paris || brit) {
              box(0, base, h + 1.54, 12, 1.4, 6.6, roof)
              for (const x of [-3.9, 0, 3.9]) box(x, facade + 0.57, h + 1.25, 1.45, 1.42, 0.97, stone)
            }
            for (const x of [-4.33, -1.45, 1.45, 4.33]) {
              for (let l = 0; l < levels; l++) {
                const y = 5.39 + l * 2.88
                box(x, facade, y, 1.3, 1.99, 0.23, (l + phase) % 5 ? '#344858' : '#8c999d')
                box(x, facade - 0.14, y - 1.05, 1.68, 0.17, 0.41, stone)
                if (l === 0 || l === levels - 1) {
                  if (brit) box(x, facade - 0.15, y + 0.18, 1.37, 0.11, 0.08, shutter)
                  else for (const dir of [-1, 1]) box(x + 0.87 * dir, facade - 0.12, y, 0.36, 2.02, 0.16, shutter)
                }
              }
              box(x, facade, 1.64, 2.61, 3.16, 0.27, hue === 1 ? '#413f39' : '#243849')
              if (hue !== 2) box(x, facade - 0.86, 3.02, 2.9, 0.26, 1.94, phase % 3 ? shutter : '#a14637')
            }
            if (!brit || paris) {
              box(0, facade - 0.38, 4.32, 11.86, 0.22, 0.93, stone)
              box(0, facade - 0.81, 5.08, 11.88, 0.085, 0.12, iron)
              for (let k = -10; k <= 10; k++) box(0.56 * k, facade - 0.8, 4.7, 0.053, 0.73, 0.067, iron)
            }
          } else {
            box(0, base, 0.01, 11.9, 0.09, 21, '#686569')
            for (let j = -4; j <= 4; j++) box(j * 1.1, 6.1, 0.105, 0.55, 0.036, 2.73, '#e6dfc9', grade)
          }
        }
        if (key === 'gt-peyrou' && Math.abs(finish - s - 380) < 36) {
          box(0, 5.7, 0.77, 12.3, 1.44, 0.34, '#797775', grade)
          box(0, 5.7, 1.51, 12.3, 0.14, 0.56, stone, grade)
        }
        if (cross) continue
        const prop = (
          shape: Parameters<Place>[0],
          x: number,
          d: number,
          scale: number,
          c: string | number = 1,
          rot = 0,
        ) =>
          place(
            shape,
            p.x + x * tx - d * sign * tz,
            p.y + 0.09 + x * Math.tan(grade),
            p.z + x * tz + d * sign * tx,
            scale,
            scale,
            scale,
            c,
            yaw + rot + (sign > 0 ? Math.PI : 0),
          )
        if (phase % 2 === 0) prop('lamp', -4.2, 5.1, 1.06, '#ffffff')
        if ((wide || open || paris) && phase % 3 !== 1)
          prop(key === 'gt-napoli' ? 'palm' : 'broadleaf', 2.4, 7.83, 1.02, 1, n)
        if (key === 'gt-capitole' || (key === 'gt-koper' && open)) prop('broadleaf', -3.7, 9.52, 1.59, 1, n * 0.7)
        if (key === 'gt-koper' && open) box(0, 6, 0.105, 12.33, 0.034, 2.52, '#b36352', grade)
        if (key === 'gt-mende' || key === 'gt-pau' || key === 'gt-milano')
          prop('car', 3.3, 5.45, 0.89, hue === 1 ? '#8f5043' : '#748083', Math.PI / 2)
        if (hue === 2 && !open) prop('car', -0.63, 5.59, 0.91, ['#594941', '#cbc5b7', '#324752'][n % 3], Math.PI / 2)
        if (hue === 1 || hue === 3) prop('bench', -1, 7.35, 1, '#ffffff')
        for (let i = 0; i < 2 + (phase % 3); i++)
          prop(
            'walker',
            -3.9 + i * 1.32,
            6.82 + (i % 2),
            0.87 + 0.04 * (i % 3),
            [iron, '#c1a17f', '#638392', '#8e4237'][(phase + i) % 4],
            i * 0.8,
          )
      }
    }
  }
  return { inside, render }
}
