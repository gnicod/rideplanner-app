import * as THREE from 'three'
import { RideResolution, type PostPipeline } from '@terrae/engine/scene'

// Changing canvas.width or height forces the browser to replace its swap
// buffers. On a busy climb this can stall the main thread for several frames.
// For a themed ride, the existing last pass can present to a fixed canvas.
// The scene and every intermediate target still follow the governor.
export function rideDisplay(gpu: string, renderer: THREE.WebGLRenderer) {
  const resolution = new RideResolution(gpu)
  // Never stepped. Use the same device ceiling at the unscaled viewport.
  const presentation = new RideResolution(gpu)
  let width = 0, height = 0
  let sceneHeight = 0
  return {
    resolution,
    get sceneHeight() { return sceneHeight },
    resize(w: number, h: number, cap: number, auto: boolean, themed: boolean, post: PostPipeline) {
      const ratio = resolution.ratio(w, h, cap, auto)
      const output = auto && themed && post.sceneTarget() ? presentation.ratio(w, h, cap, true) : ratio
      if (w !== width || h !== height || output !== renderer.getPixelRatio()) {
        renderer.setDrawingBufferSize(w, h, output)
        width = w
        height = h
      }
      // Preserve the pixel thresholds used for scenery at each scale.
      sceneHeight = Math.floor(h * ratio)
      post.setSize(w, h, ratio)
    },
  }
}

// Three's FXAA can reject a flat pixel using only the centre and the
// four axial neighbours. Move the diagonal reads past this test only
// when the shader still has that exact dependency. The ride colour
// buffer has no mip chain, so use level zero inside divergent branches.
export function deferDiagonals(source: string) {
  const sample = 'return texture( tex2D, uv );'
  const blend = 'float pixelBlend = DeterminePixelBlendFactor( luminance );'
  const start = source.indexOf('l.ne = SampleLuminance(')
  const end = source.indexOf('l.highest = ', start)
  const helper = source.indexOf('float DeterminePixelBlendFactor(', end)
  const skip = source.indexOf('if ( ShouldSkipPixel( luminance ) )', helper)
  if (start < 0 || end <= start || helper <= end || skip <= helper || source.indexOf(blend) <= skip ||
      !source.includes(sample)) return source

  const taps = source.slice(start, end)
  const lines = taps.trim().split('\n')
  if (lines.length !== 4 || !['ne', 'nw', 'se', 'sw'].every((key, i) =>
    lines[i].trim().startsWith(`l.${key} = SampleLuminance( tex2D, texSize, uv,`))) return source
  if (/\bl\.(ne|nw|se|sw)\b/.test(source.slice(end, helper))) return source
  return (source.slice(0, start) + source.slice(end))
    .replace(blend, taps.replace(/\bl\./g, 'luminance.') + blend)
    .replace(sample, 'return textureLod( tex2D, uv, 0.0 );')
}

// The two ride grades start their distant tint at 90 m and 140 m.
// Distance haze starts at 900 m. At street level in clear air both
// blends are identities. Keep the full path through cloud and valley
// fog, even when the camera is inside a bank at point-blank range.
function separateDistantAir(source: string) {
  const view = 'vec3 wdir = normalize(mat3(camWorld) * vpos);'
  const height = 'float wy = camWorld[3].y + wdir.y * dist;'
  const scatter = 'float sw = pow(max(dot(wdir, sunDirW), 0.0), 5.0);'
  const rays = 'if (rayAmt > 0.0) {'
  const tint = 'float daySun = smoothstep(0.08, 0.35, dot(sunColor, LUMA));'
  const sky = 'vec3 air = col * mix('
  // Only modify the known ride shader. In particular, Alpine Light
  // also needs the sun direction for nearby highlights.
  const newer = 'float distant = smoothstep(140.0, 2800.0, dist);'
  const older = 'float distant = 1.0 - exp(-max(dist - 90.0, 0.0) / 1350.0);'
  const curve = source.includes(newer) ? newer : older
  if (source.includes('#define ALPINE_LIGHT')) return source
  let offset = 0
  for (const token of [view, height, 'max(dist - 900.0, 0.0)', scatter, 'if (deck.x > 0.0)', 'if (cap.x > 0.0)', rays, curve, tint, sky]) {
    const index = source.indexOf(token, offset)
    if (index < 0) return source
    offset = index + token.length
  }
  return source
    .replace(view, `
      vec3 wdir = vec3(0.);
      float wy = 0., sw = 0.;
      if (dist > 90. || cap.x > 0. || deck.x > 0. || sky > .5) {
        ${view.replace('vec3 ', '')}`)
    .replace(height, height.replace('float ', ''))
    .replace(scatter, scatter.replace('float ', ''))
    .replace(rays, '}\n  ' + rays)
    .replace(tint, 'if (dist > 90.) {\n    ' + tint)
    .replace(sky, '}\n    ' + sky)
}

// The common combine shader contains eight art styles. The selected style
// is stable for a ride. A literal lets the driver discard unreachable
// branches (including their texture reads) on both desktop and mobile.
// Use the actual uniform value, so changing themes remains supported.
export function specializeGrade(material: THREE.ShaderMaterial) {
  const declaration = 'uniform float uThemeMode;'
  const original = material.fragmentShader
  if (!original.includes(declaration) || !material.uniforms.uThemeMode) return
  let last = NaN
  let full = false,
    cold = false
  const uniforms = material.uniforms
  const refresh = () => {
    const mode = uniforms.uThemeMode.value
    // Light and Full have different AO and bloom inputs. Extreme heat
    // can vary continuously on Epic. Only specialise the zero case.
    const all = uniforms.useAO?.value === 1 && uniforms.useWide?.value === 1
    const noHeat = uniforms.heat?.value === 0
    if (mode === last && full === all && cold === noHeat) return
    last = mode
    full = all
    cold = noHeat
    let next = Number.isSafeInteger(mode)
      ? original.replace(declaration, 'const float uThemeMode = ' + mode + '.0;')
      : original
    if (all)
      next = next
        .replace('uniform float useAO;', 'const float useAO = 1.0;')
        .replace('uniform float useWide;', 'const float useWide = 1.0;')
    if (noHeat) next = next.replace('uniform float heat;', 'const float heat = 0.0;')
    if (mode === 6) next = separateDistantAir(next)
    if (material.fragmentShader !== next) {
      material.fragmentShader = next
      material.needsUpdate = true
    }
  }
  // The governor can switch effects between two renders. Three asks
  // for the program immediately after the material's draw callback.
  const before = material.onBeforeRender
  material.onBeforeRender = function (...args) {
    before.apply(this, args)
    refresh()
  }
  refresh()
  return refresh
}

// Queue the actual post shaders while the CPU is building the course.
// Rehearse the public pipeline once at its initial 2x2 size, with a zero
// time step. No scene draw, readback or wait for the GPU. Restore the
// renderer synchronously before control returns to the ride.
export function prepareRidePost(
  renderer: THREE.WebGLRenderer,
  post: PostPipeline,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  sun: THREE.Vector3,
) {
  const target = renderer.getRenderTarget()
  const render = renderer.render
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile')
  const seen = new Set<THREE.Material>()
  let refresh: (() => void) | undefined
  try {
    renderer.render = (pass, lens) => {
      if (pass === scene) return
      const material = (pass.children[0] as THREE.Mesh | undefined)?.material
      if (!(material instanceof THREE.ShaderMaterial) || seen.has(material)) return
      seen.add(material)
      const buffer = renderer.getRenderTarget()
      // The AO resolve reads only red. Keep the same half-float precision
      // and bilinear sampling. The full-screen colour pass needs no depth.
      if (buffer && buffer !== target && !buffer.depthTexture) {
        if (material.uniforms.aoTaps && buffer.texture.type === THREE.HalfFloatType)
          buffer.texture.format = THREE.RedFormat
        if (material.uniforms.uThemeMode) buffer.depthBuffer = false
      }
      if (material.uniforms.tDiffuse && material.uniforms.resolution)
        material.fragmentShader = deferDiagonals(material.fragmentShader)
      refresh ??= specializeGrade(material)
      // Three queues the link here. Uniform discovery and error reporting
      // still run on first use, after terrain generation has overlapped it.
      if (parallel) renderer.compile(pass, lens)
    }
    post.render(scene, camera, sun, 0, 0)
    if (parallel && seen.size) renderer.getContext().flush()
  } finally {
    renderer.render = render
    renderer.setRenderTarget(target)
  }
  return refresh
}

// A single long gap (shader link, tab switch) should not downgrade
// effects before resolution has measured the same pressure. Continue to
// adapt if even the following frame takes more than a quarter second.
export function pacingSample(ms: number, integrated: boolean, lastDrawStalled: boolean) {
  if (!(ms > 0) || !Number.isFinite(ms) || (ms >= 250 && !lastDrawStalled)) return 0
  return Math.max(1, Math.min(integrated ? 66 : 100, ms))
}
