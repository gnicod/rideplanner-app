import { hills, peak, ridges, ringNoise, type BackdropLayer } from './painted-backdrop'

// Angular profiles in the same frame as the roads. The passes reveal a
// second watershed behind the nearer spurs. In Iceland leave the sea open.
function mountains(id: string): BackdropLayer[] {
  const canada = id === 'rockies'
  const ice = id === 'iceland'
  const scale = (a: number) => ice ? 1 - .93 * Math.max(0, Math.sin(a)) : 1
  const summit = (a: number) => canada ? peak(a, .12, .37, 2480) + peak(a, -.18, .18, 1230)
    : ice ? peak(a, -.3, .46, 1470, .6) : peak(a, -.54, .33, 1870)
  return [
    { r: 13900, colour: ice ? '#7487ad' : '#819ac5', haze: .21, snow: ice ? 2490 : 3180, relief: 'granite',
      height: a => scale(a) * (ridges(a, ice ? 1250 : 1740, 2450, 20, 19) + summit(a) * .79 + ridges(a, 0, 260, 119, 27)) },
    { r: 8200, colour: ice ? '#5d6381' : canada ? '#526c91' : '#486582', haze: .16, relief: 'granite',
      height: a => scale(a) * (ridges(a, ice ? 410 : 640, 1130, 18, 41) + ridges(a, 0, 305, 81, 5)) },
    { r: 6800, colour: ice ? '#526257' : '#365c59', haze: .17,
      height: a => scale(a) * hills(a, 125, ice ? 360 : 670, 17, 7) },
  ]
}

function mesa(a: number, seed: number) {
  const shelf = ringNoise(a, 23, seed)
  return ridges(a, 450, 640, 26, seed) + Math.min(1, Math.max(0, (shelf - .33) * 9)) * 595
    + Math.min(1, Math.max(0, (shelf - .67) * 18)) * 540 + 80 * ringNoise(a, 140, seed)
}

export const FRONTIER_RANGES: Partial<Record<string, BackdropLayer[]>> = {
  peru: [
    { r:14500, colour:'#837aa3', haze:.19, snow:3200, relief:'granite', height:a=>ridges(a,1870,2550,27,83)+peak(a,.23,.39,2200) },
    { r:8700, colour:'#965d56', haze:.21, relief:'sandstone', height:a=>ridges(a,640,1640,16,6) },
    { r:6550, colour:'#957644', haze:.16, height:a=>hills(a,245,700,17,49) },
  ],
  bali: [
    { r:12100, colour:'#5d7691', haze:.2, relief:'granite', height:a=>Math.max(0,peak(a,.13,.69,3380,1.26)+peak(a,-.86,.42,2330)-45)+ridges(a,90,335,19,51) },
    { r:8100, colour:'#277367', haze:.21, height:a=>hills(a,170,814,15,37) },
    { r:6430, colour:'#557f36', haze:.21, height:a=>hills(a,65,363,17,42) },
  ],
  patagonia: [
    { r:12600, colour:'#627ba6', haze:.17, snow:2430, relief:'granite',
      height:a=>ridges(a,1860,1770,21,82)+peak(a,.08,.105,2580)+peak(a,-.05,.072,2230)+peak(a,.24,.122,1980) },
    { r:8200, colour:'#5a6986', haze:.19, snow:1590, relief:'granite', height:a=>ridges(a,430,1850,25,34) },
    { r:6800, colour:'#596350', haze:.14, height:a=>hills(a,113,480,13,35) },
  ],
  newzealand: [
    { r:13400, colour:'#728bc2', haze:.18, snow:2300, relief:'granite', height:a=>ridges(a,1650,2270,25,4)+peak(a,.16,.29,1890) },
    { r:8400, colour:'#325570', haze:.21, relief:'granite', height:a=>ridges(a,660,1540,19,6) },
    { r:6800, colour:'#367057', haze:.17, height:a=>hills(a,154,835,14,39) },
  ],
  asturias: [
    { r: 13200, colour: '#b8af9e', haze: .16, relief: 'granite',
      height: a => ridges(a, 1350, 2660, 21, 28) + ridges(a, 0, 710, 108, 6)
        + peak(a, -.04, .28, 1530) + peak(a, -.48, .16, 940) },
    { r: 8900, colour: '#788677', haze: .23, relief: 'granite', height: a => ridges(a, 660, 1660, 15, 11) },
    { r: 6800, colour: '#447457', haze: .22, height: a => hills(a, 250, 770, 22, 38) },
  ],
  china: [
    { r: 14900, colour: '#7995c6', haze: .43, height: a => ridges(a, 1940, 2110, 14, 33) },
    { r: 10600, colour: '#587497', haze: .31, relief: 'granite', height: a => ridges(a, 720, 1820, 19, 9) },
    { r: 6700, colour: '#4c6757', haze: .24, height: a => ridges(a, 430, 1350, 13, 51) },
  ],
  mexico: [
    { r: 14100, colour: '#746695', haze: .18, relief: 'granite',
      height: a => Math.max(ridges(a, 820, 990, 11, 42),
        Math.min(3820, peak(a, .025, .74, 4350, 1.56)) + ridges(a, 0, 190, 43, 3)) },
    { r: 8500, colour: '#426776', haze: .26, height: a => hills(a, 455, 745, 15, 46) },
    { r: 6800, colour: '#7c8646', haze: .17, height: a => hills(a, 142, 480, 17, 7) },
  ],
  norway: mountains('norway'),
  rockies: mountains('rockies'),
  iceland: mountains('iceland'),
  tuscany: [
    { r: 14900, colour: '#7d90ad', haze: .42, height: a => ridges(a, 1250, 1040, 10, 4) },
    { r: 10000, colour: '#6f847e', haze: .32, height: a => hills(a, 465, 806, 17, 7) },
    { r: 6800, colour: '#778446', haze: .23, height: a => hills(a, 232, 391, 12, 31) },
  ],
  utah: [
    { r: 14200, colour: '#ac7586', haze: .36, height: a => mesa(a, 7) * 1.63 },
    { r: 9400, colour: '#d17854', haze: .22, relief: 'sandstone', height: a => mesa(a, 14) },
    { r: 6800, colour: '#ad5b49', haze: .19, height: a => hills(a, 210, 480, 28, 1) },
  ],
}
