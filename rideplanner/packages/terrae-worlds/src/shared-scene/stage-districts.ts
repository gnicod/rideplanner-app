import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { pavingIndex, type Place } from './tour-roadside'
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
  walks = pavingIndex(),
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
  const alpine = key === 'gt-aprica' || key === 'gt-sallanches' || key === 'gt-laruns' || key === 'gt-campiglio'
  const arcades = key === 'gt-reggio' || key === 'gt-sacile'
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
        const box = (
          x: number,
          d: number,
          y: number,
          w: number,
          h: number,
          l: number,
          c: string,
          pitch = 0,
          shade?: number,
        ) => {
          place(
            'box',
            p.x + x * tx - d * sign * tz,
            p.y + y,
            p.z + x * tz + d * sign * tx,
            w,
            h,
            l,
            c,
            yaw,
            pitch,
            shade,
          )
        }
        const pavement = base - 3.49
        const d = 3.54 + pavement / 2
        if (cross) box(0, d, -.26, 12.65, .69, pavement, '#737578', grade)
        else walks.lay(place, sign, '#bcb6a7', {
          x: p.x - d * sign * tz, y: p.y - .26, z: p.z + d * sign * tx,
          length: 12.65, height: .69, width: pavement, yaw, pitch: grade,
        })
        box(0, 3.67, 0.04, 12.35, 0.17, 0.21, stone, grade)
        // Keep the seafront and public gardens open, with a second
        // building line on the skyline beyond intersecting streets.
        const runIn = s > finish - 300
        const circus = key === 'gt-colosseo' && s > finish - 460
        const cadoudal = key === 'gt-plumelec'
        const village = runIn && alpine
        const open =
          circus || cadoudal || village ||
          (runIn && side === 1 && (key === 'gt-pau' || key === 'gt-valence')) ||
          (key === 'gt-peyrou' && Math.abs(finish - s - 380) < 48) ||
          (key === 'gt-koper' && side === 1 && s > finish - 450) ||
          (side === -1 && ['gt-miramare', 'gt-cherbourg', 'gt-napoli', 'gt-mersey', 'gt-koper'].includes(key)) ||
          (side === 1 && key === 'gt-cardiff' && n % 31 < 10)
        if (circus) {
          // The last straight is beside the Circus Maximus. Broken brick
          // vaults across the lawn, hillside retaining wall on the right.
          box(0, 9.65, 0.53, 12.35, 1.16, 0.55, '#b8a285', grade)
          box(0, 9.65, 1.14, 12.35, 0.15, 0.67, stone, grade)
          if (side < 0) {
            box(0, 44, -0.08, 12.7, 0.64, 67, '#93a45e', grade)
            const rise = 9 + 1.4 * (n % 5)
            box(0, 83, rise * 0.5 - 2, 13, rise + 4, 17, '#ab6548')
            for (const x of [-4, 0, 4]) {
              box(x, 74, rise * 0.38, 2.92, rise * 0.71, 2, '#593e32')
              for (const dir of [-1, 1]) box(x + dir * 0.79, 72.9, rise * 0.73, 1.98, 0.52, 1.3, '#d89269', -dir * 0.57)
            }
          } else {
            const top = 2.8 + (n % 11 > 7 ? 0.55 : 0)
            box(0, 19, top / 2 - 0.5, 12.7, top + 1, 5, '#ab846a', grade)
            box(0, 19, top, 12.75, 0.29, 5.4, stone, grade)
            for (const x of [-4, 2]) {
              box(x, 16.37, top / 2, 0.81, top + 0.46, 1.01, '#be9268')
              box(x, 16.37, top + 0.24, 1.02, 0.23, 1.18, stone)
            }
          }
        }
        if (!open) {
          const h2 = 4 + 3 * (floors + (phase % 4))
          box(0, base + 20, h2 / 2 - 2, 14, h2 + 4, 12, phase % 3 ? paint : '#b8afa0')
          box(0, base + 20, h2, 14, 0.91, 12.4, roof)
          // Windows turn the corner into the side streets. Fixed exposure
          // keeps the random seed for shoppers, flags and race furniture.
          if (cross || h2 > 6 + floors * 3) {
            for (const x of [-4.6, -1.5, 1.5, 4.6])
              for (let y = h2 - 2; y > (cross ? 3 : 4 + floors * 3); y -= 3)
                box(x, base + 13.96, y, 1.57, 1.97, 0.2, shutter, 0, 0.79)
            box(0, base + 13.91, h2 - 0.44, 13.96, 0.28, 0.49, stone, 0, 0.95)
          }
          if (!cross) {
            const levels = floors + (phase % 5 === 1 ? 1 : 0)
            const h = 4 + levels * 2.88
            const wall = hue === 1 ? '#e4d7bd' : hue === 3 ? '#c5aa8b' : paint
            box(0, base, h / 2 - 1.6, 12.4, h + 3.2, 8.5, wall)
            box(0, base, h + 0.47, 12.58, 1.1, 8.84, roof)
            box(0, facade, h, 12.43, 0.44, 0.74, stone)
            box(0, facade, 3.68, 12.4, 0.28, 0.59, stone)
            box(3.9, base, h + 1, 0.87, 2.4, 0.86, wall)
            if (phase % block === 1) {
              // Render the exposed end, on the approach side of each block.
              for (let l = 0; l < levels; l++)
                for (const z of [-2.5, 0, 2.5]) {
                  const y = 5.39 + l * 2.88
                  box(-6.22, base + z, y, 0.18, 1.98, 1.35, '#364552', 0, 0.86)
                  box(-6.3, base + z, y - 1.07, 0.42, 0.18, 1.65, stone, 0, 0.94)
                }
              box(-6.26, base, 3.68, 0.46, 0.28, 8.7, stone, 0, 0.95)
            }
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
            if (arcades && runIn) {
              // Project the covered footway towards the spectator line.
              const brick = key === 'gt-reggio' ? '#ba6b49' : '#f0d7b4'
              box(0, facade - 1.21, 3.79, 12.34, 0.54, 2.56, brick)
              for (const x of [-5.85, -2.93, 0, 2.93, 5.85]) {
                box(x, facade - 2.3, 1.73, 0.43, 3.64, 0.44, brick)
                box(x, facade - 2.3, 2.7, 0.64, 0.21, 0.61, stone)
                for (const dir of [-1, 1]) box(x + dir * 0.52, facade - 2.3, 3.24, 1.48, 0.48, 0.42, brick, dir * 0.63)
              }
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
        if (circus) {
          prop('parasol', 0, 12.1, 1.42 + hue * 0.095, 1, n)
          if (side < 0 && hue % 2) prop('cypress', -1.7, 52, 1.75, 1, n)
          if (side > 0) {
            prop('holm-oak', -2.5, 25, 1.45 + hue * 0.13, 1, n)
            prop('shrub', 0.65, 14.7, 1.84, 1, n)
          }
        } else if (village) {
          // A staggered roof line keeps the mountains visible in the gaps.
          const ossau = key === 'gt-laruns'
          const scale = ossau ? 1.06 : key === 'gt-aprica' ? 1.41 : 1.24
          prop(ossau ? 'cottage' : phase % 4 === 1 ? 'locanda' : 'chalet', -0.5, 15 + phase % 4, scale, 1)
          if (phase % 3 !== 2) prop(ossau ? 'broadleaf' : 'spruce', 4.2, 11.1, 1 + hue * 0.1, 1, n)
          prop('blooms', -2, 8.86, 1.15, hue % 2 ? '#f4c559' : '#cf4554')
        } else if (cadoudal) {
          prop('hedge', 2, 10.1, 1.4, 1)
          prop('gorse', -1, 10.2, 1.36, 1, n)
          if (phase % 3 === 1) prop('cottage', -1, 25, 1.12)
          else prop('broadleaf', -3.2, 15, 1.27, 1, n)
        } else if ((wide || open || paris) && phase % 3 !== 1)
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
