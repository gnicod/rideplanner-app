import type { Landmark } from './landmark-models'
export type Motif =
  | 'orchard'
  | 'pasture'
  | 'stone'
  | 'lavender'
  | 'vineyard'
  | 'pines'
  | 'fishing'
  | 'market'
  | 'terrace'
  | 'chalet'
  | 'boulevard'
  | 'cypress'
export interface TourSite {
  fraction: number
  motif: Motif
  flags: readonly string[]
}
export const tourSites: Record<Extract<Landmark, `gt-${string}`>, TourSite> = {
  'gt-miramare': { fraction: 0.019, motif: 'fishing', flags: ['#c62a36', '#fff5db', '#247c99'] },
  'gt-koper': { fraction: 0.936, motif: 'fishing', flags: ['#fff7e2', '#2850a9', '#d43237'] },
  'gt-canova': { fraction: 0.971, motif: 'cypress', flags: ['#b32836', '#eebc44', '#fff2dc'] },
  'gt-misano': { fraction: 0.985, motif: 'boulevard', flags: ['#ec322c', '#fff8eb', '#1d2434'] },
  'gt-sibillini': { fraction: 0.987, motif: 'pasture', flags: ['#e64340', '#fff8e6', '#30759f'] },
  'gt-lanciano': { fraction: 0.973, motif: 'stone', flags: ['#2b9458', '#fff8e6', '#3079a7'] },
  'gt-campo': { fraction: 0.896, motif: 'stone', flags: ['#35784a', '#fff9e7', '#3780bb'] },
  'gt-napoli': { fraction: 0.736, motif: 'terrace', flags: ['#29a4db', '#fff8df', '#e9aa2c'] },
  'gt-livata': { fraction: 0.947, motif: 'chalet', flags: ['#286746', '#f4db89', '#9d3837'] },
  'gt-norcia': { fraction: 0.869, motif: 'pasture', flags: ['#4d8548', '#fff9dc', '#b73034'] },
  'gt-mugello': { fraction: 0.962, motif: 'cypress', flags: ['#558b38', '#e8c242', '#b72c2f'] },
  'gt-due-santi': { fraction: 0.973, motif: 'pines', flags: ['#982e35', '#e9cb61', '#38724b'] },
  'gt-reggio': { fraction: 0.908, motif: 'market', flags: ['#188850', '#fff9ef', '#d6383f'] },
  'gt-bobbio': { fraction: 0.916, motif: 'pasture', flags: ['#2c9564', '#fff6dc', '#b63330'] },
  'gt-milano': { fraction: 0.955, motif: 'boulevard', flags: ['#bf322e', '#fff9ed', '#bf322e'] },
  'gt-aprica': { fraction: 0.934, motif: 'chalet', flags: ['#287955', '#fcf4dc', '#d93639'] },
  'gt-veneto': { fraction: 0.792, motif: 'vineyard', flags: ['#ac2937', '#f2bd45', '#598044'] },
  'gt-campiglio': { fraction: 0.946, motif: 'chalet', flags: ['#922e35', '#fff5db', '#326947'] },
  'gt-sacile': { fraction: 0.961, motif: 'market', flags: ['#286f9e', '#e7b63e', '#fff4de'] },
  'gt-zoncolan': { fraction: 0.978, motif: 'pines', flags: ['#247bbc', '#ffd153', '#227349'] },
  'gt-colosseo': { fraction: 0.96, motif: 'boulevard', flags: ['#962939', '#e7a92a', '#fff0cd'] },
  'gt-carlisle': { fraction: 0.989, motif: 'pasture', flags: ['#1764b5', '#fffbf2', '#c84035'] },
  'gt-mersey': { fraction: 0.963, motif: 'stone', flags: ['#ba2836', '#fff5dd', '#205a82'] },
  'gt-cardiff': { fraction: 0.969, motif: 'terrace', flags: ['#d32339', '#fffff2', '#168545'] },
  'gt-cherbourg': { fraction: 0.136, motif: 'fishing', flags: ['#cc302f', '#f8c444', '#fff1cf'] },
  'gt-plumelec': { fraction: 0.928, motif: 'stone', flags: ['#252835', '#fffaf1', '#252835'] },
  'gt-angers': { fraction: 0.982, motif: 'orchard', flags: ['#263f76', '#f2c054', '#db4436'] },
  'gt-chambord': { fraction: 0.984, motif: 'pines', flags: ['#234f83', '#fff6dd', '#eeb846'] },
  'gt-forge': { fraction: 0.924, motif: 'terrace', flags: ['#9f3037', '#e4ba4e', '#204f8f'] },
  'gt-colombier': { fraction: 0.982, motif: 'pines', flags: ['#1c59a0', '#f7f5e4', '#de403e'] },
  'gt-sallanches': { fraction: 0.975, motif: 'chalet', flags: ['#d73237', '#fffff4', '#d73237'] },
  'gt-saisies': { fraction: 0.956, motif: 'chalet', flags: ['#2255a0', '#fffff4', '#dd3238'] },
  'gt-valence': { fraction: 0.922, motif: 'orchard', flags: ['#567239', '#f6efcd', '#e29e39'] },
  'gt-peyrou': { fraction: 0.841, motif: 'cypress', flags: ['#c73135', '#ffc438', '#c73135'] },
  'gt-mende': { fraction: 0.917, motif: 'pasture', flags: ['#f2af31', '#c53532', '#fff5da'] },
  'gt-albi': { fraction: 0.905, motif: 'market', flags: ['#b54230', '#f0c067', '#94322d'] },
  'gt-capitole': { fraction: 0.986, motif: 'boulevard', flags: ['#ba212c', '#f8bb31', '#ba212c'] },
  'gt-pau': { fraction: 0.897, motif: 'pasture', flags: ['#fed149', '#b72831', '#fed149'] },
  'gt-portet': { fraction: 0.986, motif: 'stone', flags: ['#bf3136', '#fffff3', '#247453'] },
  'gt-laruns': { fraction: 0.936, motif: 'market', flags: ['#bb362a', '#f8ca42', '#337055'] },
  'gt-libourne': { fraction: 0.738, motif: 'vineyard', flags: ['#862844', '#f6dda5', '#4c743a'] },
  'gt-sacre-coeur': { fraction: 0.5833333333333334, motif: 'boulevard', flags: ['#234a94', '#fffff2', '#cd3539'] },
}
