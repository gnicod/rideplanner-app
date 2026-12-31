import { tourSites } from './tour-sites'
import { Color } from 'three'
import type { Light, LightSpec } from '@terrae/engine/scene'
import type { ScenicStyle } from './scenic-landscape'

type Stage = Extract<ScenicStyle, object>['landmark']
// Zenith, sky, horizon, sunshine, bounce from the ground, visibility (m).
const skies = {
  sea: ['#165890', '#68cbdb', '#ffe6c1', '#fff1c8', '#c9a175', 4800],
  fields: ['#33568a', '#83bfdb', '#ffdfb3', '#ffdda3', '#cf975f', 3700],
  pass: ['#164780', '#79b6ce', '#fff0d9', '#fff0cd', '#9ea897', 6600],
  valley: ['#254e83', '#74b9ce', '#ffe6c3', '#ffebbc', '#a3ac67', 4400],
  moor: ['#384e72', '#89afbd', '#f9ead8', '#ffedc7', '#889564', 3200],
  atlantic: ['#225682', '#82bfca', '#ffe6c5', '#ffefc3', '#aba479', 3900],
  city: ['#395c95', '#97c2e5', '#ffd9a8', '#ffda9d', '#ca9780', 3400],
} as const

// The stage world runs along +X. Use side light across the road, varying
// the sun's bearing, height and fraction of the sky covered by fair clouds.
const stages: Record<Stage, [keyof typeof skies, number, number, number]> = {
  'gt-miramare': ['sea', 288, 34, 0.34],
  'gt-koper': ['sea', 225, 48, 0.46],
  'gt-canova': ['fields', 298, 32, 0.39],
  'gt-misano': ['sea', 239, 56, 0.21],
  'gt-sibillini': ['pass', 315, 44, 0.64],
  'gt-lanciano': ['fields', 211, 41, 0.29],
  'gt-campo': ['pass', 229, 36, 0.48],
  'gt-napoli': ['sea', 303, 30, 0.32],
  'gt-livata': ['valley', 236, 38, 0.51],
  'gt-norcia': ['fields', 305, 40, 0.63],
  'gt-mugello': ['fields', 218, 33, 0.42],
  'gt-due-santi': ['valley', 241, 37, 0.58],
  'gt-reggio': ['fields', 313, 48, 0.33],
  'gt-bobbio': ['valley', 224, 32, 0.55],
  'gt-milano': ['city', 238, 45, 0.4],
  'gt-aprica': ['pass', 308, 45, 0.58],
  'gt-veneto': ['fields', 217, 36, 0.48],
  'gt-campiglio': ['pass', 226, 48, 0.39],
  'gt-sacile': ['valley', 293, 31, 0.6],
  'gt-zoncolan': ['pass', 216, 37, 0.73],
  'gt-colosseo': ['city', 296, 26, 0.29],
  'gt-carlisle': ['moor', 233, 29, 0.91],
  'gt-mersey': ['moor', 304, 36, 0.74],
  'gt-cardiff': ['atlantic', 227, 40, 0.8],
  'gt-cherbourg': ['atlantic', 288, 33, 0.69],
  'gt-plumelec': ['moor', 311, 44, 0.77],
  'gt-angers': ['valley', 219, 38, 0.39],
  'gt-chambord': ['fields', 294, 34, 0.45],
  'gt-forge': ['valley', 229, 40, 0.68],
  'gt-colombier': ['valley', 302, 31, 0.59],
  'gt-sallanches': ['pass', 225, 43, 0.45],
  'gt-saisies': ['pass', 299, 39, 0.63],
  'gt-valence': ['fields', 238, 47, 0.3],
  'gt-peyrou': ['sea', 304, 49, 0.24],
  'gt-mende': ['fields', 232, 47, 0.36],
  'gt-albi': ['fields', 289, 37, 0.52],
  'gt-capitole': ['city', 236, 41, 0.36],
  'gt-pau': ['valley', 305, 39, 0.67],
  'gt-portet': ['pass', 223, 35, 0.49],
  'gt-laruns': ['pass', 320, 42, 0.61],
  'gt-libourne': ['fields', 213, 31, 0.44],
  'gt-sacre-coeur': ['city', 303, 27, 0.37],
}

export function tourAtmosphere(stage: Stage) {
  const [region, az, el, cover] = stages[stage]
  const [top, mid, bot, sun, bounce, far] = skies[region]
  return {
    cover,
    // Fair-weather filament opacity in the existing drifting sky layer.
    // Follow the route’s cloud cover, leaving gaps of blue over the ridges.
    veil: .56 + 2.45 * cover,
    far,
    flags: tourSites[stage].flags,
    // Sunlit Painterly normally pulls every fair-weather sky towards the
    // same cobalt. Bring back the stage gradient after the theme is applied.
    // Blend from the weather-adjusted sky so passing clouds stay in place.
    finish(graded: Light, local: Light, spec: LightSpec) {
      if (spec !== 'midday') return graded
      const high = region === 'pass'
      const coast = region === 'sea' || region === 'atlantic'
      graded.top.lerp(local.top, high ? .52 : .75)
      graded.mid.lerp(local.mid, coast ? .85 : .71)
      graded.bot.lerp(local.bot, high ? .54 : .69)
      graded.fog.lerp(local.fog, .6)
      graded.hemiGround.lerp(local.hemiGround, .46)
      // Grade before the final curve so detail survives on bright skin,
      // light buildings and sunlit flags. Keep the team's source dyes.
      graded.grade.saturation *= .86
      graded.grade.contrast *= .965
      graded.grade.exposure *= .967
      return graded
    },
    light(l: Light, spec: LightSpec) {
      // Work on this world's fresh preset before weather and theme grading.
      // Custom sun bearings, solar time and other light picks stay intact.
      if (spec !== 'midday') return l
      l.az = az
      l.el = el
      l.top.set(top)
      l.mid.set(mid)
      l.bot.set(bot)
      l.sun.set(sun)
      l.fog.lerp(new Color(bot), 0.56)
      l.hemiGround.lerp(new Color(bounce), 0.63)
      l.hemiI += 0.15
      l.sunI -= 0.06 * cover
      // The sky dome, shaded crowns and the distant ridges share the
      // same air colour. Keep the route's sight distance and weather.
      const pass = region === 'pass'
      const ocean = region === 'sea' || region === 'atlantic'
      l.hemiSky.lerp(l.mid, .22)
      l.rim.lerp(l.sun, .4)
      l.rimAmt *= 1.14
      l.grade.hazeKm = far * (pass ? .00065 : .00086)
      l.grade.hazeAmt = pass ? .56 : ocean ? .42 : .48
      l.haze = pass ? .15 : region === 'moor' ? .26 : .19
      return l
    },
  }
}
