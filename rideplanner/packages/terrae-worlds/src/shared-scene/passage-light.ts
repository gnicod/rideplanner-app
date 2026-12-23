import { BufferAttribute } from 'three'
import type { LivingSite } from '../shared/open-world/living-worlds'
import type { StripBuf } from '@terrae/engine/scene-kit'
import type { networkRoads } from './open-world-roads'
import { journeys } from './living-journey'

// Light is expressed in linear colour on the existing asphalt. Use the
// lateral and station coordinates of this road, including its bends. Only
// include the effects that can appear in the currently loaded world.
const effects = {
  reef: `
    vec2 p = vec2(x*.94 + d*.31, d*.82 - x*.34);
    float wave = sin(2.6*p.x+sin(2.1*p.y+t)+t*.7) + cos(2.7*p.y+sin(p.x+t*.62));
    float lace = 1. - smoothstep(.015,.22,abs(wave));
    lit = lit * vec3(.12,.34,.43) + vec3(.008,.066,.094) +
      vec3(.026,.24,.25) * lace * (.65+.35*sin(p.y+t));`,
  lava: `
    float rim = smoothstep(.6,4.7,abs(x));
    float flicker = .83+.11*sin(d*1.3+t*2.7)+.06*sin(d*.58-t*1.4);
    lit = lit * vec3(.28,.11,.14) + vec3(.68,.083,.012) * (.034+rim*rim*.76)*flicker;`,
  amber: `
    float stripe = .5+.5*cos(.523599*d);
    float pool = stripe*stripe * (.09+.91*smoothstep(.15,4.9,abs(x)));
    lit = lit * vec3(.38,.28,.21) + vec3(.57,.153,.023) * pool * (.85+.09*sin(t*3.+d));`,
  falls: `
    float ray = .5+.5*sin(1.0472*d+x*.5+.34*sin(t+d));
    lit = lit*vec3(.39,.55,.64) + vec3(.02,.115,.14)*ray*ray*(.5+.5*sin(t*.71+x));`,
  forest: `
    float canopy = sin(1.9*x+.67*d+sin(1.42*d+t*.48))+sin(d*2.3-.61*x+t*.37);
    lit *= mix(vec3(.4,.51,.49),vec3(1.1,1.04,.93),smoothstep(.2,1.3,canopy));`,
  arch: `
    float shaft = 1.-smoothstep(.55,.95,cos(d*.523599+x*.23));
    lit *= mix(vec3(.46,.45,.51),vec3(1.06,1.02,.92),shaft);`,
  timber: `
    float board = (d + .044*x) * 3.8;
    float seam = abs(fract(board+.5)-.5);
    float detail = 1.-smoothstep(.15,.83,fwidth(board));
    float warm = .91+.09*sin(24.81*floor(board));
    float grain = cos(114.*d+.85*sin(5.*x+7.*d));
    lit *= vec3(1.47,1.04,.68) * mix(1., warm*(.61+.39*smoothstep(.018,.083,seam))+.037*grain,detail);`,
  sand: `
    float fault = sin(d*1.14+.52*sin(5.*x)+.18*cos(15.*x+d)+.073*sin(x*39.));
    float split = 1.-smoothstep(.012,.036+fwidth(d),abs(fault));
    float drift = sin(1.5*d+1.83*x-t*1.6+.6*cos(d*.41-x*.5));
    float dust = (.31+.25*drift) * smoothstep(.5,3.8,abs(x)+.9*sin(d*.38-t));
    lit *= 1. - .43*split*(1.-smoothstep(.025,.19,fwidth(d)));
    lit = mix(lit,lit*vec3(2.42,1.64,.85),dust);`,
  deck: `
    float wire = abs(fract((d+x*.52)/6.+.5)-.5);
    lit *= .73+.27*smoothstep(.007,.032,wire);`,
  frost: `
    float rim = smoothstep(.32,4.35,abs(x));
    lit = lit * vec3(.85,.96,1.08) + vec3(.035,.12,.17)*rim*(.7+.3*cos(d*1.0472));`,
  rampart: `
    vec2 grid = vec2(x*1.35+mod(floor(d*2.15),2.)*.5,d*2.15);
    vec2 f = abs(fract(grid)-.5);
    float seam = smoothstep(.405,.486,max(f.x,f.y))*(1.-smoothstep(.15,.83,fwidth(grid.y)));
    float tint = .91+.09*cos(dot(floor(grid),vec2(17.,8.12)));
    lit *= vec3(1.34,1.18,.98)*(tint-.27*seam);`,
  frozen: `
    float fold = sin(.084*d + x*.34 + sin(.26*d + t*.14));
    float crack = abs(sin(x*1.8+sin(.94*d)+.18*cos(5.3*d)));
    float edge = 1.-smoothstep(.012,.035+fwidth(x),crack);
    lit=lit*vec3(1.09,1.53,1.86)+vec3(.025,.073,.11)+vec3(.15,.26,.35)*edge*(1.-smoothstep(.015,.13,fwidth(d)));
    lit+=mix(vec3(.021,.34,.23),vec3(.21,.04,.32),fold*.5+.5)*ridePower*smoothstep(-.23,.9,fold)*.58;`,
  stone: `
    float cliff = .5+.5*sin(d*.34+sin(d*.71)+x*.46);
    lit *= mix(vec3(.6,.56,.58),vec3(1.06,.99,.9),cliff);`,
}

type Effect = keyof typeof effects
const lightByTheme: Record<(typeof journeys)[keyof typeof journeys], Effect> = {
  reef: 'reef',
  lava: 'lava',
  temple: 'amber',
  fortress: 'amber',
  fir: 'forest',
  bamboo: 'forest',
  ice: 'frost',
  suspension: 'timber',
  coast: 'deck',
  balcony: 'stone',
  redrock: 'stone',
  sun: 'arch',
  abbey: 'arch',
}

// Paint is an independent strip above the road. Dim it under roofs too.
const shade: Record<Effect, number> = {
  reef: 0.33,
  lava: 0.23,
  amber: 0.36,
  falls: 0.6,
  forest: 0.77,
  arch: 0.81,
  deck: 0.97,
  timber: 0.86,
  sand: 0.94,
  frost: 1,
  stone: 0.84,
  frozen:.73,
  rampart:.61,
}

const special: Partial<Record<NonNullable<LivingSite['monument']>, [Effect, number]>> = {
  cenote: ['reef', 78],
  lake: ['frozen', 104],
  ferry: ['timber', 104],
  wall: ['rampart', 110],
  falls: ['falls', 48],
  eruption: ['lava', 78],
}

export function shadePassages(
  sites: LivingSite[],
  ranges: ReturnType<typeof networkRoads>,
  base: StripBuf,
  paint: StripBuf,
) {
  const regions = new Map<string, LivingSite[]>()
  for (const p of sites) {
    // Dry washes use the same road-local coordinates as the long spans.
    if (!p.passage && !(p.monument && special[p.monument]) && !(p.detail && ['utah', 'jordan', 'outback', 'egypt', 'cappadocia'].includes(p.region))) continue
    const list = regions.get(p.road)
    if (list) list.push(p)
    else regions.set(p.road, [p])
  }
  if (!regions.size) return
  const data = new Uint8Array(base.p.length)
  const kinds: Effect[] = []
  for (const [id, list] of regions) {
    const range = ranges.get(id)
    if (!range) continue
    for (const p of list) {
      const theme = journeys[p.region]
      const feature = p.monument && special[p.monument]
      const kind = feature ? feature[0] : p.detail ? 'sand' : lightByTheme[theme]
      if (!kinds.includes(kind)) kinds.push(kind)
      const code = kinds.indexOf(kind) + 1
      const half = feature ? feature[1] : p.detail ? 38 : theme === 'fortress' ? 12 : theme === 'suspension' ? 60 : 42
      for (let i = range.first * 3; i < range.end * 3; i += 3) {
        const d = base.r[i + 1] - p.s
        if (Math.abs(d) > half + 16) continue
        data[i] = Math.round(255 * Math.min(1, Math.max(0, (half + 3 - Math.abs(d)) / 8)))
        data[i + 1] = Math.round(d + 128)
        data[i + 2] = code
      }
      if (shade[kind] === 1) continue
      for (let i = range.paintFirst * 3; i < range.paintEnd * 3; i += 3) {
        const d = Math.abs(paint.r[i + 1] - p.s)
        if (d >= half + 3) continue
        const k = 1 - (1 - shade[kind]) * Math.min(1, (half + 3 - d) / 8)
        paint.c[i] *= k
        paint.c[i + 1] *= k
        paint.c[i + 2] *= k
      }
    }
  }
  if (!kinds.length) return
  const body =
    kinds.length === 1
      ? effects[kinds[0]]
      : kinds.map((kind, i) => `if (vPassage.z < ${i + 1}.5) { ${effects[kind]} }`).join(' else ')
  const glsl = `
    if (vPassage.x > 0.) {
      float d = vPassage.y - 128.;
      float x = vRoadUv.x;
      float t = passageTime;
      vec3 lit = outgoingLight;
      ${body}
      outgoingLight = mix(outgoingLight, lit, smoothstep(0.,255.,vPassage.x));
    }`
  return {
    attribute: new BufferAttribute(data, 3),
    effect: { key: kinds.join('-'), glsl },
  }
}
