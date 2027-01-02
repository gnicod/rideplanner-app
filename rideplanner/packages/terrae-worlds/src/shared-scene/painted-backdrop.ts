import * as THREE from 'three'
import { FRONT_GLSL, RANGE_WEATHER } from '@terrae/engine/scene-kit'

// Painted flats for the far horizon (the concept frames' background ranges, islands and capes): silhouette layers on
// rings a long way out that follow the camera, so they always sit on the horizon like a painted backdrop. Each layer is
// faceted, catches the sun on its ridges, keeps a snow line if it has one and fades into the horizon colour by depth and
// toward its foot. Unlit and unfogged: the layer's own `haze` is its aerial perspective. One draw call per backdrop.

/** Azimuth: radians around the vertical, 0 along +x (the scenic courses run eastbound), +π/2 toward +z (the road's right) */
export interface BackdropLayer {
  /** Ring radius in metres */
  r: number
  /** Colour of the lit faces (the shaded ones are a cool step darker) */
  colour: string
  /** 0 = crisp, 1 = all horizon colour */
  haze: number
  /** Height of the silhouette above the backdrop's base, metres, at azimuth a */
  height: (a: number) => number
  /** Snow above this height (metres over the base) */
  snow?: number
  /** Only between these azimuths (islands, a cape): [from, to], radians */
  arc?: [number, number]
  /** Bottom of the layer under the base, metres (default 600) */
  foot?: number
  /** Optional eroded slopes with snow gullies or sandstone bedding. */
  relief?: 'granite' | 'sandstone' | 'alpine' | 'volcano'
}

/** A smooth 1-D noise over the azimuth, 0..1, periodic over the whole turn */
export function ringNoise(a: number, freq: number, seed: number): number {
  const n = Math.max(1, Math.round(freq))
  const x = ((a / (Math.PI * 2)) % 1 + 1) % 1 * n
  const i = Math.floor(x)
  const f = x - i
  const h = (k: number) => {
    const v = Math.sin(((k % n) + seed * 13.17) * 127.1 + seed * 311.7) * 43758.5453
    return v - Math.floor(v)
  }
  const t = f * f * (3 - 2 * f)
  return h(i) * (1 - t) + h(i + 1) * t
}

/** Ridged mountains: sharp crests, octaves of ringNoise */
export function ridges(a: number, base: number, amp: number, freq: number, seed: number): number {
  let h = 0
  let k = 1
  let w = 0
  for (let o = 0; o < 4; o++) {
    const n = ringNoise(a, freq * 2 ** o, seed + o * 7)
    h += (1 - Math.abs(2 * n - 1)) * k
    w += k
    k *= 0.5
  }
  return base + amp * Math.pow(h / w, 1.6)
}

/** Rolling hills: soft octaves */
export function hills(a: number, base: number, amp: number, freq: number, seed: number): number {
  return base + amp * (ringNoise(a, freq, seed) * 0.65 + ringNoise(a, freq * 2.3, seed + 3) * 0.35)
}

/** A peak centred on azimuth a0, half-width w (radians), height h, with a broad base */
export function peak(a: number, a0: number, w: number, h: number, shape = 1.25): number {
  let d = Math.abs(((a - a0 + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI)
  d /= w
  return d >= 1 ? 0 : h * Math.pow(1 - d, shape)
}

const VERT = FRONT_GLSL + `
attribute vec3 color;
attribute float fade;
varying vec3 vC;
varying float vFade;
void main() {
  // Broad washes in local coordinates. Vertices stay fixed relative to
  // the ridges as the backdrop follows the rider across the ground.
  vec2 brush = abs(fract(position.xz * vec2(.0031, .0057) + position.y * .0014) - .5);
  vC = color * (.87 + .26 * (brush.x + brush.y));
  float basin = 1. - smoothstep(60., 1460., position.y);
  float rain = rangeState.z * rainBank(position.xz + cameraPosition.xz);
  vFade = fade + (1. - fade) * min(.94, .46 * rangeState.x + .37 * rangeState.y * basin + .57 * rain);
  vC *= mix(vec3(.13,.21,.36),vec3(1.),rangeState.w) * (1. - .28 * rain);
  vC *= mix(vec3(1.),vec3(1.21,.95,.84),rangeState.y * (1. - basin));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`
const FRAG = `
uniform vec3 horizon;
varying vec3 vC;
varying float vFade;
void main() {
  vec3 air = mix(horizon * vec3(.75,.85,1.06), horizon, smoothstep(.2,.87,vFade));
  gl_FragColor = vec4(mix(vC, air, clamp(vFade, 0., 1.)), 1.);
  #include <colorspace_fragment>
}`

/**
 * The backdrop: a group whose mesh follows the camera across the ground (its height stays at `baseY`). Add it to the
 * world; `horizon` takes the scene's fog colour every frame, so the flats sit in whatever light the ride has.
 */
export function paintedBackdrop(layers: BackdropLayer[], baseY: number, sunAz = -0.8): THREE.Group {
  const ends: number[] = []
  const pos: number[] = []
  const col: number[] = []
  const fade: number[] = []
  const sun = new THREE.Vector3(Math.cos(sunAz), 0.55, Math.sin(sunAz)).normalize()
  const c = new THREE.Color()
  const snow = new THREE.Color('#f4f6fb')
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const n = new THREE.Vector3()
  for (const L of layers) {
    const [a0, a1] = L.arc ?? [-Math.PI, Math.PI]
    // Spend the same 3,600 triangles per Alpine layer on five rows of
    // fluted spurs instead of a crest and a single flat mid-slope.
    const volcano = L.relief === 'volcano'
    const alpine = L.relief === 'alpine'
    const graniteFace = alpine || L.relief === 'granite'
    const steps = Math.max(8, Math.round(((a1 - a0) / (Math.PI * 2)) * (alpine || volcano ? 360 : 900)))
    const foot = -(L.foot ?? 600)
    const rows: THREE.Vector3[][] = []
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps
      // Two scales of arêtes and a wider notch per cirque. Never
      // displace real DEM vertices or the authored glacier mesh.
      const crag = graniteFace ? ringNoise(a, 91, 23) - .5 : 0
      const saddle = graniteFace ? Math.max(0, .35 - ringNoise(a, 27, 11)) : 0
      const h = Math.max(0, L.height(a) * (1 + crag * .19 - saddle * .31 + (graniteFace ? .078 : .044) * (ringNoise(a, 312, 68) - .5)))
      if (volcano) {
        // Radiating gullies fan out from the summit. Short tiers keep the
        // snowy ridges from stretching to the foothills.
        const row = []
        const flute = ringNoise(a, 126, 11) - .5
        for (const t of [0, .16, .33, .54, .79, 1]) {
          const y = t === 1 ? foot : h * (1 - t)
          const r = L.r - h * t * (1.15 + .21 * flute)
          const az = a + t * .16 * Math.sin(a - .19)
          row.push(new THREE.Vector3(Math.cos(az) * r, y, Math.sin(az) * r))
        }
        rows.push(row)
        continue
      }
      if (L.relief) {
        // Follow each spur from its summit to the valley floor. Offset the
        // folds across the slope to break up vertical seams at low sun.
        const row = []
        const tiers = alpine ? 5 : graniteFace ? 8 : 10
        for (let j = 0; j <= tiers; j++) {
          const t = j / tiers
          const spur = ringNoise(a - t * .043, 83, 13) - .5
          const tooth = ringNoise(a, 327, j) - .5
          const drift = a + t * .098 * Math.sin(a * 6 + .75) + tooth * .004
          const spread = graniteFace ? t * (.74 + .53 * spur + .22 * crag * (1 - t)) : t ** 3 * .88 + (j % 3) * .028
          const r = L.r - h * (spread + tooth * .057)
          const ridge = graniteFace ? h + (L.r * .2 - h) * .7 * t : h
          const y = j === tiers ? foot : ridge * (1 - t + .08 * tooth + .08 * spur)
          row.push(new THREE.Vector3(Math.cos(drift) * r, y, Math.sin(drift) * r))
        }
        rows.push(row)
        continue
      }
      // Three rows: the crest, a facet line two thirds down (kinked sideways for the low-poly ridges), the foot
      const jit = ringNoise(a, 260, 9) - 0.5
      const mid = h * (0.55 + 0.25 * ringNoise(a, 120, 4))
      const r = L.r
      rows.push([
        new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r),
        new THREE.Vector3(Math.cos(a + jit * 0.004) * (r - h * 0.35), mid, Math.sin(a + jit * 0.004) * (r - h * 0.35)),
        new THREE.Vector3(Math.cos(a) * (r - h * 0.9), foot, Math.sin(a) * (r - h * 0.9)),
      ])
    }
    const lit = new THREE.Color(L.colour)
    const shade = lit.clone().multiplyScalar(0.46).lerp(new THREE.Color('#374c9b'), 0.26)
    const limestone = new THREE.Color('#f5be8d')
    const ice = new THREE.Color('#6d95d5')
    const cap = new THREE.Color()
    const granite = new THREE.Color('#223666')
    const tri = (p: THREE.Vector3, q: THREE.Vector3, w: THREE.Vector3) => {
      v[0].copy(p)
      v[1].copy(q)
      v[2].copy(w)
      n.subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).normalize()
      // Faces turned to the camera (inward) are the ones seen: light by the sun across them
      const k = Math.max(0, -n.dot(sun))
      const top = Math.max(p.y, q.y, w.y)
      const crest = Math.max(0, Math.abs(n.y))
      const face = Math.max(0, .32 - .7 * n.dot(sun))
      const angle = L.relief ? Math.atan2(p.z, p.x) : 0
      const snowLine = !graniteFace || L.snow === undefined ? Infinity : L.snow * (1.29 - .52 * crest + .16 * (ringNoise(angle, 77, 3) - .5))
      for (const x of v) {
        c.copy(shade).lerp(lit, Math.min(1, 0.25 + k * 1.1))
        if (volcano && L.snow) {
          const az = Math.atan2(x.z, x.x)
          const snowline = L.snow * (1 + .24 * (ringNoise(az, 79, 31) - .5))
          cap.copy(ice).lerp(snow, .55 + .45 * k)
          c.lerp(cap, THREE.MathUtils.smoothstep(x.y / snowline, .88, 1.05))
        } else if (graniteFace) {
          c.copy(granite).lerp(lit, Math.min(1, .07 + face * 1.36))
          const seam = .5 + .5 * Math.cos(x.y * .022 + 4 * Math.sin(angle * 13) + 1.8 * crest)
          c.multiplyScalar(.83 + seam * .22 + face * .09)
          if (top > snowLine) {
            cap.copy(ice).lerp(snow, Math.min(1, face + .11))
            // Narrow tongues of ice extend down sheltered cirques.
            const ravine = Math.max(0, 1 - 4.7 * Math.abs(ringNoise(angle + x.y * .000021, 37, 31) - .36))
            const bank = x.y / Math.max(1, snowLine) + .21 * ravine * (1 - Math.min(face, 1))
            c.lerp(cap, THREE.MathUtils.smoothstep(bank, .85, 1.03))
            if (bank > .91) c.lerp(ice, .27 * ravine)
          }
        } else if (L.relief === 'sandstone') {
          const seam = x.y + 105 * Math.sin(angle * 6)
          if (seam > 690 && seam < 880 || seam > 1330 && seam < 1410) c.lerp(limestone, .82)
          c.multiplyScalar(.71 + .49 * face)
        } else if (L.snow !== undefined && top > L.snow && x.y > L.snow * 0.92) c.copy(snow).multiplyScalar(0.86 + 0.14 * k)
        pos.push(x.x, x.y, x.z)
        col.push(c.r, c.g, c.b)
        // Fade continuously down a spur. Using a different local peak
        // per triangle would reset the mist at every row of the mesh.
        const ridgeHeight = graniteFace || volcano ? L.r * .15 : top
        const low = 1 - Math.min(1, Math.max(0, x.y) / Math.max(60, ridgeHeight))
        fade.push(.57 * L.haze + (1 - .57 * L.haze) * .69 * low * low)
      }
    }
    // Roughly eight degrees of arc, even on a partial ring.
    const span = Math.max(1, Math.round(steps * (Math.PI * 2 / 45) / (a1 - a0)))
    for (let i = 0; i < steps; i++) {
      const A = rows[i]
      const B = rows[i + 1]
      for (let j = 1; j < A.length; j++) {
        tri(A[j - 1], B[j - 1], B[j])
        tri(A[j - 1], B[j], A[j])
      }
      if ((i + 1) % span === 0 || i + 1 === steps) ends.push(fade.length)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1))
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...RANGE_WEATHER, horizon: { value: new THREE.Color('#a9cdf2') } }, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(geo, mat)
  const clip = clipHorizon(geo, ends)
  // Opaque hills, buildings and trees can hide most of the painted
  // layers. Let them write depth first, before the sky at .25.
  mesh.renderOrder = .21
  mesh.frustumCulled = false
  mesh.name = 'painted backdrop'
  mesh.userData.hide = 'backdrop'
  mesh.onBeforeRender = (_r, scene, camera) => {
    mesh.position.set(camera.position.x, baseY, camera.position.z)
    mesh.updateMatrixWorld()
    clip(camera, mesh.matrixWorld)
    const fog = scene.fog as THREE.Fog | null
    if (fog) mat.uniforms.horizon.value.copy(fog.color)
  }
  const group = new THREE.Group()
  group.add(mesh)
  return group
}

// The horizon follows the camera, so its world bounds change even on a
// straight road. Test short spans in *model* space, including every lower
// row of each folded spur. Keep the original triangle order across layers
// and the seam of the ring. A camera cut only changes the index list.
function clipHorizon(geometry: THREE.BufferGeometry, ends: number[]) {
  const position = geometry.getAttribute('position')
  const ArrayType = position.count < 65536 ? Uint16Array : Uint32Array
  const source = new ArrayType(position.count)
  const index = new THREE.BufferAttribute(new ArrayType(position.count), 1).setUsage(THREE.DynamicDrawUsage)
  index.onUpload(() => index.clearUpdateRanges())
  geometry.setIndex(index)
  const vertex = new THREE.Vector3()
  let start = 0
  const sections = ends.map(end => {
    const bounds = new THREE.Box3()
    for (let i = start; i < end; i++) {
      source[i] = i
      bounds.expandByPoint(vertex.fromBufferAttribute(position, i))
    }
    const indices = source.subarray(start, end)
    start = end
    return { bounds, indices, offset: -1 }
  })
  const matrix = new THREE.Matrix4()
  const view = new THREE.Frustum()
  return (camera: THREE.Camera, world: THREE.Matrix4) => {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(world)
    view.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth)
    let offset = 0, first = index.count, end = 0
    for (const section of sections) {
      if (!view.intersectsBox(section.bounds)) {
        section.offset = -1
        continue
      }
      if (section.offset !== offset) {
        index.array.set(section.indices, offset)
        section.offset = offset
        first = Math.min(first, offset)
        end = offset + section.indices.length
      }
      offset += section.indices.length
    }
    if (end > first) {
      index.addUpdateRange(first, end - first)
      index.needsUpdate = true
    }
    geometry.setDrawRange(0, offset)
  }
}
