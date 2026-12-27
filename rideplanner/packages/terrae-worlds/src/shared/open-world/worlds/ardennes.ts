import { expedition } from './expeditions'
import { addDiscovery } from './discovery'

// A compact, fictional network inspired by the Ourthe valley. The three
// northbound roads leave the low meadows for separate wooded ridges.
const hill = (n: number) => Math.exp(-n * n)
export const ARDENNES = expedition({
  id: 'ardennes', title: 'Ardennes', name: 'Ardennes · Vallée de l’Ourthe',
  lat: 50.48, lng: 5.58, lanes: true,
  palette: ['#9bb956', '#73994a', '#518445', '#356a45', '#365851', '#697871'],
  terrain(x, z) {
    const valley = 1850 + 300 * Math.sin(x / 750)
    const rise = valley - z
    const folds = 17 * Math.sin(x / 530 + z / 600) + 10 * Math.cos(x / 340 - z / 300)
    const ridge = 126 * hill((rise - 2220) / 1510) + 175 * hill((rise - 5300) / 1720)
    return 125 + folds + ridge + 46 * hill((x + 80) / 880) * hill((z + 860) / 650)
      + 4 * Math.sin(z / 98 + x / 110)
  },
  south: [[-5150,1350],[-4600,1580],[-3900,2070],[-3180,2000],[-2560,1740],[-1850,1480],[-1300,1530],[-520,1660],[90,1540],[910,1870],[1520,1910],[2410,1670],[3180,1510],[3710,1750],[4410,1690]],
  east: [[5020,1410],[5430,730],[5110,240],[4650,-180],[5060,-850],[5400,-1870],[4920,-2580]],
  north: [[4380,-3320],[3590,-3140],[2790,-3510],[2100,-3290],[1290,-3470],[550,-3040],[-180,-3270],[-1120,-3630],[-1850,-3290],[-2770,-3420],[-3680,-3030],[-4280,-3190]],
  west: [[-4990,-2880],[-5480,-2110],[-4910,-1450],[-5260,-800],[-5630,-180],[-5390,670]],
  crossings: [
    ['Côte de la Roche', [[-3180,2000],[-3670,1450],[-3440,840],[-2880,390],[-2960,-90],[-3820,-800],[-3480,-1430],[-2930,-1890],[-3260,-2530],[-2770,-3420]]],
    ['Côte de la Redoute', [[90,1540],[-310,940],[-170,580],[310,310],[430,-130],[-230,-760],[120,-1170],[690,-1590],[230,-2150],[-430,-2480],[-180,-3270]]],
    ['Côte des Forges', [[3180,1510],[2690,1090],[2810,680],[3420,210],[2990,-410],[2360,-790],[3030,-1350],[3620,-1920],[3230,-2460],[2790,-3510]]],
  ],
  villages: ['Comblain', 'Aywaille', 'Sprimont', 'Esneux'],
  circuits: ['Boucle de l’Ourthe', 'Vallée de l’Amblève', 'Crêtes de Sprimont', 'Bois de la Roche'],
  places: [
    { kind: 'stone-abbey', x: -1690, z: 1270, scale: 1.2, yaw: 0.3 },
    { kind: 'castello', x: 1130, z: -1710, scale: 1.25, yaw: -0.5 },
  ],
})
addDiscovery(ARDENNES, 'Les vergers de l’Ourthe', [
  [-2880,390],[-2350,190],[-1810,480],[-1210,240],[-670,380],[-170,580],
])
