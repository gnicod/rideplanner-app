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
    // Send commands before a deliberately skipped refresh. The HD 620
    // showed fewer long gaps at 1.12 MP, but more at 1.44 MP. Leave
    // larger canvases on the normal submission path. No GPU wait.
    submit(limited: boolean) {
      if (!limited || !resolution.integrated) return
      const canvas = renderer.domElement
      if (canvas.width * canvas.height <= 1_120_000) renderer.getContext().flush()
    },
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

// The two axis choices straddle FXAA's edge searches. Select the step
// and distances directly, retaining the exact sample positions and tie
// rule. Leave both blocks alone if the upstream shader changes either.
function edgeAxis(source: string) {
  const turn = source.indexOf('if (e.isHorizontal) {')
  const limit = source.indexOf('float edgeLuminance =', turn)
  const span = source.indexOf('if ( e.isHorizontal ) {', limit)
  const end = source.indexOf('float shortestDistance;', span)
  if (turn < 0 || limit <= turn || span <= limit || end <= span) return source
  const step = source.slice(turn, limit).replace(/\s+/g, '')
  const distance = source.slice(span, end).replace(/\s+/g, '')
  if (
    step !== 'if(e.isHorizontal){uvEdge.y+=e.pixelStep*0.5;edgeStep=vec2(texSize.x,0.0);}' +
      'else{uvEdge.x+=e.pixelStep*0.5;edgeStep=vec2(0.0,texSize.y);}' ||
    distance !== 'if(e.isHorizontal){pDistance=puv.x-uv.x;nDistance=uv.x-nuv.x;}' +
      'else{pDistance=puv.y-uv.y;nDistance=uv.y-nuv.y;}'
  ) return source
  return source.slice(0, turn) + `
    uvEdge += e.isHorizontal ? vec2(0., e.pixelStep * .5) : vec2(e.pixelStep * .5, 0.);
    edgeStep = e.isHorizontal ? vec2(texSize.x, 0.) : vec2(0., texSize.y);
  ` + source.slice(limit, span) + `
    pDistance = e.isHorizontal ? puv.x - uv.x : puv.y - uv.y;
    nDistance = e.isHorizontal ? uv.x - nuv.x : uv.y - nuv.y;
  ` + source.slice(end)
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
  return edgeAxis(source.slice(0, start) + source.slice(end))
    .replace(blend, taps.replace(/\bl\./g, 'luminance.') + blend)
    .replace(sample, 'return textureLod( tex2D, uv, 0.0 );')
}

// The half-resolution crease pass visits four opposite pairs on Ultra.
// Give the driver a loop with a known trip count, but keep the live tap
// uniform in the angle and normalization math. A literal there can change
// the rounding of a depth lookup. Epic retains its two radii in the same
// program, even after a quality switch.
export function creaseLoop(source: string) {
  const start = 'for (int i = 0; i < 8; i++) {'
  const stop = 'if (i >= aoTaps) break;'
  const from = source.indexOf(start)
  const to = source.indexOf('\n  }', from)
  if (from < 0 || to < 0 || source.includes('if (aoTaps == 4)')) return source
  const loop = source.slice(from, to + 4)
  const body = loop.slice(start.length).trimStart()
  if (!body.startsWith(stop) || !body.includes('occ += smoothstep(') || body.includes('{')) return source
  const four = loop.replace('i < 8', 'i < 4').replace(stop, '')
  return source.replace(loop, 'if (aoTaps == 4) {\n' + four + '\n} else {\n' + loop + '\n}')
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
  const ground = 'float rideLuma = dot(col, LUMA);'
  const finish = 'col = clamp(mix(ground, air, sky), 0.0, 1.0);'
  const sky = 'vec3 air = col * mix('
  // Only modify the known ride shader. In particular, Alpine Light
  // also needs the sun direction for nearby highlights.
  const newer = 'float distant = smoothstep(140.0, 2800.0, dist);'
  const older = 'float distant = 1.0 - exp(-max(dist - 90.0, 0.0) / 1350.0);'
  const curve = source.includes(newer) ? newer : older
  if (source.includes('#define ALPINE_LIGHT')) return source
  let offset = 0
  for (const token of [
    'float sky = step(0.99999, rawD);',
    view, height, 'max(dist - 900.0, 0.0)', scatter,
    'if (deck.x > 0.0)', 'if (cap.x > 0.0)', rays,
    ground, curve, tint, sky, finish,
  ]) {
    const index = source.indexOf(token, offset)
    if (index < 0) return source
    offset = index + token.length
  }
  return source
    .replace(view, `
      vec3 wdir = vec3(0.);
      float wy = 0., sw = 0.;
      if ((dist > 90. && sky < .5) || cap.x > 0. || deck.x > 0.) {
        ${view.replace('vec3 ', '')}`)
    .replace(height, height.replace('float ', ''))
    .replace(scatter, scatter.replace('float ', ''))
    .replace(rays, '}\n  ' + rays)
    // sky comes from step(), so the other half of the mix is unused.
    .replace(ground, 'if (sky < .5) {\n    ' + ground)
    .replace(tint, 'if (dist > 90.) {\n    ' + tint)
    .replace(sky, '}\n    col = clamp(ground, 0., 1.);\n  } else {\n    ' + sky)
    .replace(finish, 'col = clamp(air, 0., 1.);\n  }')
}

// Only the shared water material writes the reflection mask on authored
// stages. Keep the full reflection program available on the very first
// frame with a sea, river or lake. Culling happens before onBeforeRender.
export class StageWater {
  drawn = false

  track(material: THREE.ShaderMaterial) {
    const before = material.onBeforeRender
    material.onBeforeRender = (...args) => {
      this.drawn = true
      before.apply(material, args)
    }
  }
}

const withoutReflections = 'const float ssr = 0.0;'

// The combine pass sanitizes the centre, four clarity samples and both
// bloom levels. Test all channels together before selecting the fallback.
// With the sign bit stripped, every non-finite float sorts above all
// finite magnitudes, including negative infinity and signed NaNs.
const scalarChecks = `bool badf(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
bool badv(vec3 c){ return badf(c.r) || badf(c.g) || badf(c.b); }
vec3 sane(vec3 c, vec3 fallback, float cap){
  if (badv(c) || !(c.r <= 1e30) || !(c.g <= 1e30) || !(c.b <= 1e30)) return fallback;
  return min(max(c, vec3(0.0)), vec3(cap));
}`

const parallelChecks = `bool badf(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
bool badv(vec3 c){
  uvec3 magnitude = floatBitsToUint(c) & uvec3(0x7fffffffu);
  return max(max(magnitude.r, magnitude.g), magnitude.b) >= 0x7f800000u;
}
vec3 sane(vec3 c, vec3 fallback, float cap){
  bool invalid = badv(c) || !all(lessThanEqual(c, vec3(1e30)));
  return mix(min(max(c, vec3(0.0)), vec3(cap)), fallback, bvec3(invalid));
}`

// On a full ride the grade reads two bloom levels and five clarity
// samples. For non-negative floats the unsigned bit pattern increases
// with the value. A single maximum below or equal to 64 (0x42800000)
// therefore proves that every channel is finite and already in range.
// A sign bit, NaN, infinity or hot highlight takes the original path.
// Keep every texture read outside the new branches for valid derivatives.
const bloomSamples = `  vec3 bl = sane(texture2D(tBloom, vUv).rgb, vec3(0.0), 64.0);
  if (useWide > 0.5) bl = bl * 0.6 + sane(texture2D(tBloomWide, vUv).rgb, vec3(0.0), 64.0) * 0.6;`
const claritySamples = `        vec3 clAvg = (sane(texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb, hazeColor, 64.0)
                    + sane(texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb, hazeColor, 64.0)
                    + sane(texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb, hazeColor, 64.0)
                    + sane(texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb, hazeColor, 64.0)) * 0.25;
        float clAvgL = dot(clAvg, LUMA);
        float clCenL = dot(sane(col4.rgb, hazeColor, 64.0), LUMA);`

const checkedBloom = `  vec3 narrow = texture2D(tBloom, vUv).rgb;
  vec3 wide = texture2D(tBloomWide, vUv).rgb;
  uvec3 bright = max(floatBitsToUint(narrow), floatBitsToUint(wide));
  vec3 bl;
  if (max(max(bright.x, bright.y), bright.z) <= 0x42800000u) {
    bl = narrow * 0.6 + wide * 0.6;
  } else {
    bl = sane(narrow, vec3(0.0), 64.0) * 0.6 + sane(wide, vec3(0.0), 64.0) * 0.6;
  }`

export function groupGradeSamples(source: string) {
  if (!source.includes(bloomSamples) || !source.includes(claritySamples) ||
      !source.includes('const float useWide = 1.0;')) return source
  // The full reflection path can overlap the independent glow samples
  // with the search for a water hit. Keep the shorter dry path unchanged.
  // Both still add the glow after ambient occlusion, haze and sun rays.
  const centre = 'vec4 col4 = texture2D(tColor, cuv);'
  const main = source.indexOf('void main(){')
  const at = source.indexOf(centre)
  const reflect = source.indexOf('if (ssr > 0.5 && col4.a < 0.995 && rawD < 0.99999) {')
  const early = source.includes('uniform float ssr;') &&
    main >= 0 && at > main && reflect > at && source.indexOf(bloomSamples) > reflect
  const next = early
    ? source.replace(bloomSamples, '').replace(centre, centre + '\n' + checkedBloom)
    : source.replace(bloomSamples, checkedBloom)
  return next.replace(claritySamples, `        vec3 leftTap = texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb;
        vec3 rightTap = texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb;
        vec3 downTap = texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb;
        vec3 upTap = texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb;
        uvec3 hi = max(floatBitsToUint(col4.rgb),
            max(max(floatBitsToUint(leftTap), floatBitsToUint(rightTap)),
                max(floatBitsToUint(downTap), floatBitsToUint(upTap))));
        vec3 centre = col4.rgb;
        vec3 clAvg;
        if (max(max(hi.x, hi.y), hi.z) <= 0x42800000u) {
          clAvg = (leftTap + rightTap + downTap + upTap) * 0.25;
        } else {
          centre = sane(centre, hazeColor, 64.0);
          clAvg = (sane(leftTap, hazeColor, 64.0) + sane(rightTap, hazeColor, 64.0)
                 + sane(downTap, hazeColor, 64.0) + sane(upTap, hazeColor, 64.0)) * 0.25;
        }
        float clAvgL = dot(clAvg, LUMA);
        float clCenL = dot(centre, LUMA);`)
}

// These smoothsteps never overlap. In the midtones both weights
// are zero, so neither tint needs normalising. Match the entire block
// to leave blends with different cutoffs or ordering alone.
const splitTone = `vec3 st = shadowTint / max(dot(shadowTint, LUMA), 0.01);
  vec3 ht = highlightTint / max(dot(highlightTint, LUMA), 0.01);
  col = mix(col, l * st, (1.0 - smoothstep(0.02, 0.32, l)) * 0.12);
  col = mix(col, l * ht, smoothstep(0.5, 1.0, l) * 0.12);`

const activeTint = `if (l < 0.32) {
    vec3 st = shadowTint / max(dot(shadowTint, LUMA), 0.01);
    col = mix(col, l * st, (1.0 - smoothstep(0.02, 0.32, l)) * 0.12);
  } else if (l > 0.5) {
    vec3 ht = highlightTint / max(dot(highlightTint, LUMA), 0.01);
    col = mix(col, l * ht, smoothstep(0.5, 1.0, l) * 0.12);
  }`

// The common combine shader contains eight art styles. The selected style
// is stable for a ride. A literal lets the driver discard unreachable
// branches (including their texture reads) on both desktop and mobile.
// Use the actual uniform value, so changing themes remains supported.
export function specializeGrade(material: THREE.ShaderMaterial, water?: StageWater) {
  const declaration = 'uniform float uThemeMode;'
  const original = material.fragmentShader
  if (!original.includes(declaration) || !material.uniforms.uThemeMode) return
  let last = NaN
  let full = false,
    cold = false,
    dry = false
  const uniforms = material.uniforms
  const refresh = (waterDrawn = water?.drawn) => {
    const mode = uniforms.uThemeMode.value
    // Light and Full have different AO and bloom inputs. Extreme heat
    // can vary continuously on Epic. Only specialise the zero case.
    const all = uniforms.useAO?.value === 1 && uniforms.useWide?.value === 1
    const noHeat = uniforms.heat?.value === 0
    const noMirror = mode === 6 && all && waterDrawn === false
    if (mode === last && full === all && cold === noHeat && dry === noMirror) return
    dry = noMirror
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
    if (dry) next = next.replace('uniform float ssr;', withoutReflections)
    if (mode === 6) {
      const ride = separateDistantAir(next)
      if (ride !== next) {
        next = ride.replace(scalarChecks, parallelChecks).replace(splitTone, activeTint)
        if (all) next = groupGradeSamples(next)
      }
    }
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
  water?: StageWater,
  covered?: WeakSet<THREE.WebGLRenderTarget>,
) {
  const target = renderer.getRenderTarget()
  const render = renderer.render
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile')
  const seen = new Set<THREE.Material>()
  let refresh: ReturnType<typeof specializeGrade>
  try {
    renderer.render = (pass, lens) => {
      if (pass === scene) return
      const material = (pass.children[0] as THREE.Mesh | undefined)?.material
      if (!(material instanceof THREE.ShaderMaterial)) return
      const buffer = renderer.getRenderTarget()
      // The same blur quad visits several private targets. Identify each
      // before deduplicating the shader warmup. The scene and presentation
      // canvas still need their own clear, including during loading.
      if (covered && buffer && buffer !== target && !buffer.depthTexture && !buffer.depthBuffer &&
          !buffer.stencilBuffer && !material.depthTest && !material.depthWrite && material.colorWrite &&
          !material.transparent && !material.alphaTest && !material.fragmentShader.includes('discard') &&
          material.vertexShader.includes('gl_Position = vec4(position.xy, 0.0, 1.0);')) {
        const quad = pass.children[0] as THREE.Mesh
        const geometry = quad.geometry
        if (geometry instanceof THREE.PlaneGeometry && geometry.parameters.width === 2 &&
            geometry.parameters.height === 2 && !quad.frustumCulled) covered.add(buffer)
      }
      if (seen.has(material)) return
      seen.add(material)
      // The AO resolve reads only red. Keep the same half-float precision
      // and bilinear sampling. The full-screen colour pass needs no depth.
      if (buffer && buffer !== target && !buffer.depthTexture) {
        if (material.uniforms.aoTaps && buffer.texture.type === THREE.HalfFloatType)
          buffer.texture.format = THREE.RedFormat
        if (material.uniforms.uThemeMode) buffer.depthBuffer = false
      }
      // God rays store a scalar mask. The pass may be dormant at noon,
      // but its target is already bound to the combine shader. Prepare
      // it here so a turn towards the sun needs no depth or spare channels.
      const rays = material.uniforms.tRays?.value
      if (rays instanceof THREE.Texture && rays.type === THREE.UnsignedByteType &&
          rays.format === THREE.RGBAFormat && rays.renderTarget instanceof THREE.WebGLRenderTarget &&
          rays.renderTarget !== target && !rays.renderTarget.depthTexture && !rays.renderTarget.stencilBuffer &&
          material.fragmentShader.includes('texture2D(tRays, vUv).r') &&
          material.fragmentShader.match(/\btRays\b/g)?.length === 2) {
        rays.format = THREE.RedFormat
        rays.renderTarget.depthBuffer = false
      }
      if (material.uniforms.aoTaps) material.fragmentShader = creaseLoop(material.fragmentShader)
      if (material.uniforms.tDiffuse && material.uniforms.resolution)
        material.fragmentShader = deferDiagonals(material.fragmentShader)
      refresh ??= specializeGrade(material, water)
      // Three queues the link here. Uniform discovery and error reporting
      // still run on first use, after terrain generation has overlapped it.
      if (parallel) {
        renderer.compile(pass, lens)
        // Warm both variants on the same material so rounding a bend
        // towards the first river never has to link a new shader.
        if (water && refresh && material.fragmentShader.includes(withoutReflections)) {
          refresh(true)
          try {
            renderer.compile(pass, lens)
          } finally {
            refresh()
          }
        }
      }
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
