import * as THREE from 'three'

/**
 * Gold V4 post pipeline: HDR scene target -> 4-mip soft-knee bloom (Karis-weighted prefilter,
 * box downsample, tent upsample with additive blend) -> exposure -> real AgX (Rec.2020 inset/outset,
 * log2 encode, 6th-order sigmoid) with a gentle "punchy" look -> vignette -> sRGB OETF.
 * Five tiny passes at 1/2..1/16 res keep it under ~1 ms on Intel HD 620.
 */

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const PREFILTER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 soft(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  rq = rq * rq / (4.0 * uKnee + 1e-4);
  float w = max(rq, br - uThreshold) / max(br, 1e-4);
  return c * w;
}
void main() {
  vec3 a = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  // Karis average kills single-pixel fireflies (sun glints on water)
  float wa = 1.0 / (1.0 + luma(a));
  float wb = 1.0 / (1.0 + luma(b));
  float wc = 1.0 / (1.0 + luma(c));
  float wd = 1.0 / (1.0 + luma(d));
  vec3 avg = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  gl_FragColor = vec4(soft(min(avg, vec3(24.0))), 1.0);
}
`

const DOWN_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2( 1.0, -1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2(-1.0,  1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  gl_FragColor = vec4(s * 0.25, 1.0);
}
`

const UP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += (texture2D(tSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2( 1.0, 0.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2(0.0,  1.0)).rgb) * 2.0;
  s += texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2( 1.0, -1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2(-1.0,  1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  gl_FragColor = vec4(s / 16.0 * uWeight, 1.0);
}
`

const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uExposure;
uniform float uSaturation;
uniform float uContrast;
uniform float uVignette;
varying vec2 vUv;

const mat3 LIN_SRGB_TO_REC2020 = mat3(
  vec3(0.6274, 0.0691, 0.0164),
  vec3(0.3293, 0.9195, 0.0880),
  vec3(0.0433, 0.0113, 0.8956)
);
const mat3 REC2020_TO_LIN_SRGB = mat3(
  vec3(1.6605, -0.1246, -0.0182),
  vec3(-0.5876, 1.1329, -0.1006),
  vec3(-0.0728, -0.0083, 1.1187)
);
const mat3 AGX_INSET = mat3(
  vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
  vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
  vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859)
);
const mat3 AGX_OUTSET = mat3(
  vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
  vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
  vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
);

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agx(vec3 c) {
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  c = LIN_SRGB_TO_REC2020 * c;
  c = AGX_INSET * c;
  c = max(c, vec3(1e-10));
  c = clamp((log2(c) - minEv) / (maxEv - minEv), 0.0, 1.0);
  c = agxContrast(c);
  c = AGX_OUTSET * c;
  c = pow(max(vec3(0.0), c), vec3(2.2));
  c = REC2020_TO_LIN_SRGB * c;
  return clamp(c, 0.0, 1.0);
}

vec3 srgbOetf(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  col += texture2D(tBloom, vUv).rgb * uBloom;
  col = agx(col * uExposure);
  // Punchy look: AgX is neutral by design, painted worlds want a little more colour & bite
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(vec3(0.0), mix(vec3(l), col, uSaturation));
  col = clamp((col - 0.18) * uContrast + 0.18, 0.0, 1.0);
  // Gentle optical vignette
  vec2 q = vUv - 0.5;
  col *= 1.0 - uVignette * smoothstep(0.18, 0.75, dot(q, q) * 2.2);
  vec3 display = srgbOetf(col);
  display *= mix(vec3(0.93, 0.97, 1.075), vec3(1.055, 1.018, 0.965), smoothstep(0.28, 0.82, dot(display, vec3(0.2126, 0.7152, 0.0722))));
  gl_FragColor = vec4(clamp(display, 0.0, 1.0), 1.0);
}
`

interface Mip {
  rt: THREE.WebGLRenderTarget
  w: number
  h: number
}

export class GoldPostPipeline {
  private rt: THREE.WebGLRenderTarget
  private mips: Mip[] = []
  private readonly quadScene = new THREE.Scene()
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly quad: THREE.Mesh
  private readonly prefilterMat: THREE.ShaderMaterial
  private readonly downMat: THREE.ShaderMaterial
  private readonly upMat: THREE.ShaderMaterial
  private readonly compositeMat: THREE.ShaderMaterial
  private bloomOn = true
  private w = 2
  private h = 2

  constructor(w: number, h: number) {
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }
    this.rt = new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    })
    for (let i = 0; i < 4; i++) this.mips.push({ rt: new THREE.WebGLRenderTarget(2, 2, opts), w: 2, h: 2 })

    const base = { depthTest: false, depthWrite: false, vertexShader: QUAD_VERT }
    this.prefilterMat = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: PREFILTER_FRAG,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.55 }, uKnee: { value: 0.65 } },
    })
    this.downMat = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: DOWN_FRAG,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
    })
    this.upMat = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: UP_FRAG,
      blending: THREE.AdditiveBlending,
      transparent: true,
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } },
    })
    this.compositeMat = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: this.rt.texture },
        tBloom: { value: null },
        uBloom: { value: 0.22 },
        uExposure: { value: 1.0 },
        uSaturation: { value: 1.32 },
        uContrast: { value: 1.16 },
        uVignette: { value: 0.24 },
      },
    })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat)
    this.quad.frustumCulled = false
    this.quadScene.add(this.quad)
    this.resize(w, h)
  }

  setBloomEnabled(enabled: boolean): void {
    this.bloomOn = enabled
  }

  setExposure(e: number): void {
    this.compositeMat.uniforms.uExposure.value = e
  }

  resize(w: number, h: number): void {
    this.w = Math.max(2, w)
    this.h = Math.max(2, h)
    this.rt.setSize(this.w, this.h)
    let mw = this.w
    let mh = this.h
    for (const m of this.mips) {
      mw = Math.max(2, Math.floor(mw / 2))
      mh = Math.max(2, Math.floor(mh / 2))
      m.w = mw
      m.h = mh
      m.rt.setSize(mw, mh)
    }
  }

  private pass(renderer: THREE.WebGLRenderer, mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear: boolean): void {
    this.quad.material = mat
    renderer.setRenderTarget(target)
    if (clear) renderer.clear()
    renderer.render(this.quadScene, this.quadCam)
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    // Count the world's draw calls & triangles, not the post quads (stats HUD & quality governor)
    const prevAutoReset = renderer.info.autoReset
    renderer.info.autoReset = false
    renderer.info.reset()

    renderer.setRenderTarget(this.rt)
    renderer.clear()
    renderer.render(scene, camera)
    const calls = renderer.info.render.calls
    const triangles = renderer.info.render.triangles

    renderer.autoClear = false
    if (this.bloomOn) {
      const m = this.mips
      this.prefilterMat.uniforms.tSrc.value = this.rt.texture
      this.prefilterMat.uniforms.uTexel.value.set(0.5 / this.w, 0.5 / this.h)
      this.pass(renderer, this.prefilterMat, m[0].rt, true)
      for (let i = 1; i < m.length; i++) {
        this.downMat.uniforms.tSrc.value = m[i - 1].rt.texture
        this.downMat.uniforms.uTexel.value.set(0.5 / m[i - 1].w, 0.5 / m[i - 1].h)
        this.pass(renderer, this.downMat, m[i].rt, true)
      }
      for (let i = m.length - 1; i > 0; i--) {
        this.upMat.uniforms.tSrc.value = m[i].rt.texture
        this.upMat.uniforms.uTexel.value.set(1 / m[i].w, 1 / m[i].h)
        this.upMat.uniforms.uWeight.value = 0.85
        this.pass(renderer, this.upMat, m[i - 1].rt, false)
      }
      this.compositeMat.uniforms.tBloom.value = m[0].rt.texture
      this.compositeMat.uniforms.uBloom.value = 0.22
    } else {
      this.compositeMat.uniforms.tBloom.value = this.rt.texture
      this.compositeMat.uniforms.uBloom.value = 0
    }
    this.pass(renderer, this.compositeMat, prevTarget, true)

    renderer.autoClear = prevAutoClear
    renderer.info.render.calls = calls
    renderer.info.render.triangles = triangles
    renderer.info.autoReset = prevAutoReset
  }

  dispose(): void {
    this.rt.dispose()
    for (const m of this.mips) m.rt.dispose()
    this.prefilterMat.dispose()
    this.downMat.dispose()
    this.upMat.dispose()
    this.compositeMat.dispose()
    this.quad.geometry.dispose()
  }
}
