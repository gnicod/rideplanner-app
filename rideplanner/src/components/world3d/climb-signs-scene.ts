// The climbs' cyclist landmarks in the world (lib/world3d/climb-signs.ts, realism roadmap K2/K3):
// col and summit signs in the country's style, French cyclist bornes every km up the climbs, and
// the hairpin panels. Two draws for the whole route: the posts and panels (vertex colours) and
// their faces (one text atlas, half size on phones).
import * as THREE from 'three'
import { RoadClearance } from '@terrae/engine/landscape'
import { trackAt, tangentAt, type Track } from '@terrae/engine/routes'
import { climbFacts } from '../../lib/world3d/hairpins'
import { bornesFor, climbCategory, colSignLines, hairpinLines, signKit, type ClimbMark, type SignKit, type SignPoint } from '../../../packages/terrae-cycling/riding'

type Toon = (o: THREE.MeshLambertMaterialParameters, rim?: boolean) => THREE.MeshLambertMaterial

/** One set per ride. Streamed cells can change sign positions or wording
 * without changing the shader. Keep the two programs alive across atlases. */
export class ClimbSignResources {
  private posts?: THREE.MeshLambertMaterial
  private faces?: THREE.MeshLambertMaterial
  private readonly fonts = new Map<string, string>()

  material(toon: Toon, atlas?: THREE.Texture) {
    if (!atlas) return this.posts ??= toon({ vertexColors: true })
    this.faces ??= toon({ map: atlas })
    this.faces.map = atlas
    return this.faces
  }

  release(atlas: THREE.Texture) {
    if (this.faces?.map === atlas) this.faces.map = null
  }

  fitText(g: CanvasRenderingContext2D, text: string, maxW: number, px: number, weight = 'bold') {
    const key = `${weight}/${maxW}/${px}/${text}`
    const cached = this.fonts.get(key)
    if (cached) {
      g.font = cached
      return
    }
    let s = px
    g.font = `${weight} ${s}px "Helvetica Neue", Arial, sans-serif`
    while (s > 10 && g.measureText(text).width > maxW) {
      s -= 2
      g.font = `${weight} ${s}px "Helvetica Neue", Arial, sans-serif`
    }
    if (this.fonts.size >= 256) this.fonts.clear()
    this.fonts.set(key, g.font)
  }

  dispose() {
    this.posts?.dispose()
    this.faces?.dispose()
    this.posts = this.faces = undefined
    this.fonts.clear()
  }
}

export interface ClimbSignsInput {
  resources?: ClimbSignResources
  scene: THREE.Object3D
  toon: Toon
  track: Track
  groundY: (x: number, z: number) => number
  /** Country (ISO alpha-2) at a point, null when unknown */
  countryAt: (x: number, z: number) => string | null
  /** 1 = signs on the right of travel, -1 on the left (left-hand traffic) */
  side: 1 | -1
  /** Phones (Low, Medium): a half-size atlas */
  lean?: boolean
}

/** The text atlas is 8 cells wide, as tall as the signs need (a power of two); cells are 256 px, 128 on phones */
const COLS = 8
const MAX_ROWS = 8
/** Our road's half width and where the signs stand from its centre */
const HALF = 3.0
const SIGN_OFF = HALF + 2.3

/** Col sign colours by the roadmap's country table: FR and IT brown, CH white, ES blue */
const STYLE: Record<SignKit['style'], { panel: string; text: string; border: string; band: string }> = {
  fr: { panel: '#6b4a2e', text: '#ffffff', border: '#ffffff', band: '#f2c230' },
  ch: { panel: '#f6f4ee', text: '#1d1d1b', border: '#1d1d1b', band: '#f2c230' },
  it: { panel: '#6b3f26', text: '#ffffff', border: '#ffffff', band: '#f2c230' },
  es: { panel: '#2a5aa6', text: '#ffffff', border: '#ffffff', band: '#f2c230' },
  generic: { panel: '#f6f4ee', text: '#1d1d1b', border: '#1d1d1b', band: '#f2c230' },
}

/** The text atlas: cells allocated in order, w cells wide on one row */
class Atlas {
  readonly canvas: HTMLCanvasElement
  readonly g: CanvasRenderingContext2D
  readonly cell: number
  private next = 0
  private readonly rows: number
  constructor(cells: number, cell: number) {
    this.cell = cell
    const rows = Math.min(MAX_ROWS, Math.max(1, Math.ceil(cells / COLS)))
    this.rows = 2 ** Math.ceil(Math.log2(rows))
    this.canvas = document.createElement('canvas')
    this.canvas.width = COLS * cell
    this.canvas.height = this.rows * cell
    this.g = this.canvas.getContext('2d')!
    // Draw in 256 px cell units whatever the real cell size
    this.g.scale(cell / 256, cell / 256)
  }
  /** A run of w cells on one row (null when full): its rect in 256-px cell units and its UVs */
  take(w: number): { x: number; y: number; pw: number; ph: number; uv: [number, number, number, number] } | null {
    let c = this.next
    if ((c % COLS) + w > COLS) c = Math.ceil(c / COLS) * COLS
    const row = Math.floor(c / COLS)
    if (row >= this.rows) return null
    this.next = c + w
    const W = COLS * 256
    const H = this.rows * 256
    const x = (c % COLS) * 256
    const y = row * 256
    const pw = w * 256
    // three's canvas textures flip Y: v from the bottom
    return { x, y, pw, ph: 256, uv: [x / W, 1 - (y + 256) / H, (x + pw) / W, 1 - y / H] }
  }
}

export function signFrame({ track, groundY, side }: Pick<ClimbSignsInput, 'track' | 'groundY' | 'side'>,
  clearance: RoadClearance, s: number, off: number, width: number, height: number) {
  const c = trackAt(track, s)
  const [tx, tz] = tangentAt(track, s)
  const R = new THREE.Vector3(-tz, 0, tx)
  const N = new THREE.Vector3(-tx, 0, -tz)
  // The inside of a hairpin can sit on another arm of the climb.
  // Keep the exact km and try both verges before omitting the whole sign.
  for (const dir of [side, -side]) for (const distance of [off, off + 1.4, off - .8, off + 2.8]) {
    const x = c.x + R.x * distance * dir
    const z = c.z + R.z * distance * dir
    const y = Math.min(groundY(x, z), c.y + .3)
    if (!Number.isFinite(y) || y < c.y - 2) continue
    if (!clearance.hitRect(x, z, R.x, R.z, width / 2 + .05, .14, y - .4, y + height, 0, true))
      return { o: new THREE.Vector3(x, y, z), R, N }
  }
}

export function buildClimbSigns(input: ClimbSignsInput, marks: ClimbMark[], points: SignPoint[], hairpins: Array<{ s: number; n: number }>): { group: THREE.Group; where: string[]; clearance: RoadClearance; dispose(): void } {
  const { track } = input
  const resources = input.resources ?? new ClimbSignResources()
  const clearance = new RoadClearance(track)
  const group = new THREE.Group()
  group.name = 'climb signs'
  const where: string[] = []
  // Cells the signs need: a col sign 2, a borne 1, a word 2 (once per climb)
  const need = points.length * 2 + hairpins.length + marks.reduce((n, m) => n + (climbCategory(m) ? Math.floor((m.endS - m.startS) / 1000) : 0), 0)
  const atlas = new Atlas(need, input.lean ? 128 : 256)
  const g = atlas.g
  const body = { p: [] as number[], c: [] as number[] }
  const face = { p: [] as number[], uv: [] as number[] }
  const col = new THREE.Color()
  const quad = (arr: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
  const quadUv = (arr: number[], uv: [number, number, number, number]) => arr.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[1], uv[2], uv[3], uv[0], uv[3])
  /** A box in a frame (origin o, right R, up y, toward-the-rider N), colour hex */
  const box = (o: THREE.Vector3, R: THREE.Vector3, N: THREE.Vector3, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: string) => {
    col.set(hex)
    const P = (x: number, y: number, z: number) => o.clone().addScaledVector(R, x).add(new THREE.Vector3(0, y, 0)).addScaledVector(N, z)
    const faces: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
      [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)],
      [P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0)],
      [P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)],
      [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)],
      [P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)],
    ]
    for (const f of faces) {
      quad(body.p, ...f)
      for (let k = 0; k < 6; k++) body.c.push(col.r, col.g, col.b)
    }
  }
  const altAt = (s: number) => trackAt(track, s).y + track.baseAlt

  const kitAt = (sAt: number) => {
    const c = trackAt(track, sAt)
    return signKit(input.countryAt(c.x, c.z))
  }
  /** A panel on posts with two lines of text, its face toward the rider coming up */
  const panelSign = (sAt: number, l1: string, l2: string, W: number, H: number, y0: number, colours: { panel: string; text: string; border: string }, posts: 1 | 2, cells: 1 | 2) => {
    const cell = atlas.take(cells)
    if (!cell) return false
    g.fillStyle = colours.panel
    g.fillRect(cell.x, cell.y, cell.pw, cell.ph)
    g.strokeStyle = colours.border
    g.lineWidth = 10
    g.strokeRect(cell.x + 14, cell.y + 14, cell.pw - 28, cell.ph - 28)
    g.fillStyle = colours.text
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    resources.fitText(g, l1, cell.pw - 70, cells === 2 ? 64 : 110)
    g.fillText(l1, cell.x + cell.pw / 2, cell.y + cell.ph * (l2 ? 0.42 : 0.5))
    if (l2) {
      resources.fitText(g, l2, cell.pw - 90, cells === 2 ? 52 : 46, '600')
      g.fillText(l2, cell.x + cell.pw / 2, cell.y + cell.ph * 0.74)
    }
    const f = signFrame(input, clearance, sAt, SIGN_OFF + (posts === 2 ? 0.6 : 0), W, y0 + H)
    if (!f) return false
    const xs = posts === 2 ? [-W * 0.38, W * 0.38] : [0]
    for (const px of xs) box(f.o, f.R, f.N, px - 0.04, px + 0.04, -0.4, y0 + H - 0.1, -0.08, 0.0, '#8a8d90')
    box(f.o, f.R, f.N, -W / 2, W / 2, y0, y0 + H, 0, 0.05, colours.panel)
    const P = (x: number, y: number) => f.o.clone().addScaledVector(f.R, x).add(new THREE.Vector3(0, y, 0)).addScaledVector(f.N, 0.052)
    quad(face.p, P(-W / 2, y0), P(W / 2, y0), P(W / 2, y0 + H), P(-W / 2, y0 + H))
    quadUv(face.uv, cell.uv)
    return true
  }
  // Col and summit signs
  for (const p of points) {
    const kit = kitAt(p.s)
    const [l1, l2] = colSignLines(p.name ? p : { name: kit.summit, ele: p.ele }, kit)
    if (panelSign(p.s, l1, l2, 2.2, 1.1, 1.55, STYLE[kit.style], 2, 2)) where.push(`${p.kind} sign "${l1}${l2 ? ' · ' + l2 : ''}" at km ${(p.s / 1000).toFixed(2)}`)
  }
  // Hairpin panels: a white rectangle on a post, number and altitude only
  for (const h of hairpins) {
    const kit = kitAt(h.s)
    const [l1, l2] = hairpinLines(h.n, altAt(h.s), kit)
    if (panelSign(h.s, l1, l2, 0.7, 0.7, 1.3, { panel: '#f7f6f2', text: '#1d1d1b', border: '#1d1d1b' }, 1, 1)) where.push(`hairpin ${h.n} at km ${(h.s / 1000).toFixed(2)}`)
  }
  // The cyclist bornes up French climbs: facts only (km to the top, the next km's %, altitude)
  for (const m of marks) {
    if (!climbCategory(m)) continue
    const kit = kitAt(m.endS)
    if (!kit.bornes) continue
    for (const b0 of bornesFor(m, altAt)) {
      // The next km's gradient as hairpins.ts climbFacts reads it (the same figure as the climb card)
      const b = { ...b0, nextGrad: climbFacts(track, b0.s, m.endS).nextKmPct }
      const cell = atlas.take(1)
      if (!cell) break
      const CELL = 256
      const cx = cell.x + CELL / 2
      g.fillStyle = '#f7f6f2'
      g.fillRect(cell.x, cell.y, CELL, CELL)
      g.fillStyle = '#f2c230'
      g.fillRect(cell.x, cell.y, CELL, 40)
      g.fillStyle = '#1d1d1b'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      resources.fitText(g, `${kit.summit} ${b.kmToTop} ${kit.km}`, CELL - 24, 34, '600')
      g.fillText(`${kit.summit} ${b.kmToTop} ${kit.km}`, cx, cell.y + 82)
      g.font = 'bold 82px "Helvetica Neue", Arial, sans-serif'
      g.fillText(`${b.nextGrad.toFixed(1).replace('.', ',')} %`, cx, cell.y + 150)
      resources.fitText(g, `${kit.alt} ${b.alt} m`, CELL - 24, 32, '600')
      g.fillText(`${kit.alt} ${b.alt} m`, cx, cell.y + 216)
      const f = signFrame(input, clearance, b.s, SIGN_OFF, .6, 1.55)
      if (!f) continue
      box(f.o, f.R, f.N, -0.06, 0.06, -0.3, 0.95, -0.12, -0.02, '#e9e7e1')
      box(f.o, f.R, f.N, -0.3, 0.3, 0.95, 1.55, -0.04, 0.0, '#f7f6f2')
      const P = (x: number, y: number) => f.o.clone().addScaledVector(f.R, x).add(new THREE.Vector3(0, y, 0)).addScaledVector(f.N, 0.002)
      quad(face.p, P(-0.3, 0.95), P(0.3, 0.95), P(0.3, 1.55), P(-0.3, 1.55))
      quadUv(face.uv, cell.uv)
      where.push(`borne ${b.kmToTop} km ${b.nextGrad}% at km ${(b.s / 1000).toFixed(2)}`)
    }
  }
  const tex = new THREE.CanvasTexture(atlas.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const disposables: Array<{ dispose(): void }> = [tex]
  const mesh = (p: number[], extra: Record<string, THREE.BufferAttribute>, mat: THREE.Material, name: string) => {
    if (!p.length) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    for (const [k, v] of Object.entries(extra)) geo.setAttribute(k, v)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const me = new THREE.Mesh(geo, mat)
    me.name = name
    // Col signs, hairpin panels and bornes stand at the road's edge by design
    me.userData.edge = true
    me.userData.caster = name === 'climb sign posts'
    group.add(me)
    disposables.push(geo)
  }
  mesh(body.p, { color: new THREE.Float32BufferAttribute(body.c, 3) }, resources.material(input.toon), 'climb sign posts')
  mesh(face.p, { uv: new THREE.Float32BufferAttribute(face.uv, 2) }, resources.material(input.toon, tex), 'climb sign faces')
  group.userData.signs = where
  input.scene.add(group)
  return {
    group,
    clearance,
    where,
    dispose: () => {
      group.removeFromParent()
      resources.release(tex)
      if (!input.resources) resources.dispose()
      for (const d of disposables) d.dispose()
    },
  }
}
