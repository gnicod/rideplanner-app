import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place } from './tour-roadside'
import { tourSites } from './tour-sites'
import { approachPlan } from './stage-approaches'

// Hand-painted supporters' sheets, in the colours of the local crowd.
// Offsets from the first view are independent of the length of the stage.
type Site = keyof typeof tourSites
const cheers: Record<Site, [string, number, number]> = {
  'gt-miramare': ['VAI TRIESTE!', 1, 21],
  'gt-koper': ['DAJMO KOPER!', -1, 14],
  'gt-canova': ['FORZA VENETO!', 1, 24],
  'gt-misano': ['DAI ROMAGNA!', -1, 13],
  'gt-sibillini': ['DAI DAI DAI!', 1, 18],
  'gt-lanciano': ['VIVA ABRUZZO!', 1, 16],
  'gt-campo': ['FORZA CAMPO!', 1, 22],
  'gt-napoli': ['JAMM’ NAPOLI!', 1, 15],
  'gt-livata': ['SU, SU, SU!', 1, 14],
  'gt-norcia': ['FORZA NORCIA!', 1, 12],
  'gt-mugello': ['VAI MUGELLO!', 1, 17],
  'gt-due-santi': ['FORZA RAGAZZI!', 1, 15],
  'gt-reggio': ['DAI REGGIO!', -1, 16],
  'gt-bobbio': ['SU FINO IN CIMA!', 1, 24],
  'gt-milano': ['VAI MILANO!', 1, 17],
  'gt-aprica': ['VIVA APRICA!', -1, 14],
  'gt-veneto': ['DAI VO’!', 1, 16],
  'gt-campiglio': ['VAI TRENTINO!', 1, 15],
  'gt-sacile': ['FORZA FRIULI!', -1, 19],
  'gt-zoncolan': ['VAI ZONCOLAN!', -1, 17],
  'gt-colosseo': ['DAJE ROMA!', 1, 22],
  'gt-carlisle': ['GO CUMBRIA!', -1, 14],
  'gt-mersey': ['GO LIVERPOOL!', -1, 17],
  'gt-cardiff': ['CYMRU AM BYTH!', 1, 15],
  'gt-cherbourg': ['ALLEZ LA HAGUE !', 1, 23],
  'gt-plumelec': ['BREIZH !', -1, 14],
  'gt-angers': ['ALLEZ ANJOU !', 1, 18],
  'gt-chambord': ['ALLEZ LOIRE !', -1, 19],
  'gt-forge': ['ALLEZ LE CREUSOT !', 1, 17],
  'gt-colombier': ['ALLEZ BUGEY !', -1, 21],
  'gt-sallanches': ['VIVE LA SAVOIE !', 1, 15],
  'gt-saisies': ['LES SAISIES !', 1, 19],
  'gt-valence': ['ALLEZ LA DRÔME !', -1, 16],
  'gt-peyrou': ['ALLEZ MONTPELLIER !', 1, 14],
  'gt-mende': ['VIVE LA LOZÈRE !', -1, 16],
  'gt-albi': ['ALLEZ LE TARN !', 1, 23],
  'gt-capitole': ['ALLEZ TOULOUSE !', 1, 16],
  'gt-pau': ['ALLEZ BÉARN !', 1, 15],
  'gt-portet': ['JUSQU’EN HAUT !', -1, 12],
  'gt-laruns': ['VIVE OSSAU !', 1, 15],
  'gt-libourne': ['ALLEZ GIRONDE !', -1, 21],
  'gt-sacre-coeur': ['ALLEZ PARIS !', -1, 16],
}
export function localSupporters(group: THREE.Group, site: Site, track: Track, sight: number, place: Place) {
  const [shout, sign, offset] = cheers[site]
  const flags = tourSites[site].flags
  const centre = sight - (approachPlan(site)?.previewM ?? (site === 'gt-peyrou' ? 58 : 75)) + offset
  const at = (u: number, d: number) => {
    const s = centre + u
    const a = trackAt(track, s)
    const [tx, tz] = tangentAt(track, s)
    return { x: a.x - sign * tz * d, y: a.y, z: a.z + sign * tx * d, yaw: -Math.atan2(tz, tx) }
  }
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 192
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fffae7'
  ctx.fillRect(0, 0, 1024, 192)
  ctx.font = 'italic 1000 118px sans-serif'
  ctx.textAlign = 'center'
  const ink = flags.find((c) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l < 0.62) ?? '#263448'
  ctx.fillStyle = ink
  ctx.fillText(shout, 512, 137, 862)
  for (const x of [0, 964])
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = flags[i]
      ctx.fillRect(x + 20 * i, 0, 20, 192)
    }
  for (const y of [5, 178]) {
    ctx.fillStyle = ink
    ctx.fillRect(60, y, 904, 9)
  }
  // The fabric is tied at each end and sags between the posts. Sample
  // road height along the full width so it clears the tarmac on climbs.
  const cloth = new THREE.PlaneGeometry(1, 1, 36, 5)
  const pos = cloth.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i)
    const v = pos.getY(i)
    const fold = Math.cos(u * 35 + v) * 0.052 + Math.sin(u * 21 - v) * 0.035
    const a = at(-sign * u * 5.36, 3.98 + fold)
    pos.setXYZ(i, a.x, a.y + 1.04 + v - 0.14 * (1 - 4 * u * u), a.z)
  }
  cloth.computeVertexNormals()
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
  const sheet = new THREE.Mesh(cloth, material)
  group.add(sheet)
  for (const end of [-1, 1]) {
    const a = at(2.71 * end, 4.03)
    place('box', a.x, a.y + 0.71, a.z, 0.088, 1.94, 0.09, '#694631', a.yaw)
  }
  for (let j = 0; j < 11; j++) {
    const a = at(-4.6 + j * 0.94, 4.68 + 0.19 * Math.sin(2.3 * j))
    const size = 0.96 + 0.11 * Math.sin(17 * j + offset)
    place(
      j % 4 === 0 ? 'walker' : 'fan',
      a.x,
      a.y + 0.07,
      a.z,
      size,
      size,
      size,
      j % 5 === 0 ? '#384352' : flags[j % 3],
      a.yaw + (sign < 0 ? Math.PI : 0) + sign * (0.21 + 0.18 * Math.cos(j)),
    )
  }
  return () => {
    cloth.dispose()
    map.dispose()
    material.dispose()
  }
}
