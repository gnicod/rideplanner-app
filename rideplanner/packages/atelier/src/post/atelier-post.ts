import * as THREE from 'three'

export class AtelierPostPipeline {
  private readonly renderer: THREE.WebGLRenderer
  private target: THREE.WebGLRenderTarget
  private ldrTarget: THREE.WebGLRenderTarget
  private readonly quadScene = new THREE.Scene()
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly quadMat: THREE.ShaderMaterial
  private readonly quadMesh: THREE.Mesh
  private readonly fxaaScene = new THREE.Scene()
  private readonly fxaaMat: THREE.ShaderMaterial
  private readonly fxaaMesh: THREE.Mesh
  private width = 1
  private height = 1
  private bloomEnabled = true
  private readonly sunProj = new THREE.Vector3()

  constructor(renderer: THREE.WebGLRenderer, compact = false) {
    this.renderer = renderer
    this.target = this.createTarget(2, 2)
    this.ldrTarget = this.createLdrTarget(2, 2)

    this.quadMat = new THREE.ShaderMaterial({
      defines: compact ? { RIDE_COMPACT: 1 } : {},
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexel: { value: new THREE.Vector2(0.5, 0.5) },
        uNear: { value: 0.35 },
        uFar: { value: 110_000 },
        uProjScale: { value: 1.7 },
        uAspect: { value: 1.6 },
        uBloom: { value: 1.0 },
        uDiorama: { value: 0.0 },
        uSunScreen: { value: new THREE.Vector2(0.5, 0.75) },
        uSunFront: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,
      fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform float uProjScale;
uniform float uAspect;
uniform float uBloom;
uniform float uDiorama;
uniform vec2 uSunScreen;
uniform float uSunFront;

varying vec2 vUv;

float linearDepth(float zBuf) {
  float ndc = zBuf * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - ndc * (uFar - uNear));
}

vec3 viewPosAt(vec2 uv, float linZ) {
  vec2 ndc = uv * 2.0 - 1.0;
  float tanHalfY = 1.0 / max(0.2, uProjScale);
  return vec3(ndc.x * linZ * tanHalfY * uAspect, ndc.y * linZ * tanHalfY, -linZ);
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 fxaaSample(sampler2D tex, vec2 uv, vec2 px) {
  vec3 cM = texture2D(tex, uv).rgb;
  vec3 cNW = texture2D(tex, uv + vec2(-1.0, -1.0) * px).rgb;
  vec3 cNE = texture2D(tex, uv + vec2(1.0, -1.0) * px).rgb;
  vec3 cSW = texture2D(tex, uv + vec2(-1.0, 1.0) * px).rgb;
  vec3 cSE = texture2D(tex, uv + vec2(1.0, 1.0) * px).rgb;

  float lM = luma(cM);
  float lNW = luma(cNW);
  float lNE = luma(cNE);
  float lSW = luma(cSW);
  float lSE = luma(cSE);

  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.035, lMax * 0.11)) return cM;

  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirMin = max(abs(dir.x), abs(dir.y)) + 1e-4;
  dir = clamp(dir / dirMin, -2.0, 2.0) * px;

  vec3 a = 0.5 * (texture2D(tex, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tex, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(tex, uv + dir * -0.5).rgb + texture2D(tex, uv + dir * 0.5).rgb);
  float lB = luma(b);
  return (lB < lMin || lB > lMax) ? a : b;
}

float ignNoise(vec2 xy) {
  return fract(52.9829189 * fract(dot(xy, vec2(0.06711056, 0.00583715))));
}

vec3 filmicGhibli(vec3 x) {
  x = max(vec3(0.0), x);
  vec3 a = x * (x * 2.38 + 0.045);
  vec3 b = x * (x * 2.24 + 1.50) + 0.05;
  return clamp(a / b, 0.0, 1.0);
}

vec3 encodeSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) * 1.055 - 0.055, step(0.0031308, c));
}

void main() {
  vec3 col = texture2D(tDiffuse, vUv).rgb;

  float zC = texture2D(tDepth, vUv).r;
  float dC = linearDepth(zC);

  // 1. Depth-Based SSAO (near crevices <= 140m) & clean asymmetric silhouette ink (up to 2600 m)
  if (zC < 0.9994 && dC < 2600.0) {
    float dL = linearDepth(texture2D(tDepth, vUv - vec2(uTexel.x, 0.0)).r);
    float dR = linearDepth(texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).r);
    float dU = linearDepth(texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).r);
    float dD = linearDepth(texture2D(tDepth, vUv - vec2(0.0, uTexel.y)).r);

    #ifndef RIDE_COMPACT
    if (dC < 220.0) {
      vec3 pC = viewPosAt(vUv, dC);
      vec3 pL = viewPosAt(vUv - vec2(uTexel.x, 0.0), dL);
      vec3 pR = viewPosAt(vUv + vec2(uTexel.x, 0.0), dR);
      vec3 pU = viewPosAt(vUv + vec2(0.0, uTexel.y), dU);
      vec3 pD = viewPosAt(vUv - vec2(0.0, uTexel.y), dD);
      vec3 ddx = abs(dR - dC) < abs(dC - dL) ? (pR - pC) : (pC - pL);
      vec3 ddy = abs(dU - dC) < abs(dC - dD) ? (pU - pC) : (pC - pD);
      vec3 vN = normalize(cross(ddx, ddy) + vec3(0.0, 0.0, 1e-5));

      float rot = ignNoise(gl_FragCoord.xy) * 6.2831853;
      float radiusUv = clamp((1.65 * uProjScale) / max(3.5, dC), 0.0028, 0.026);
      float occ = 0.0;

      for (int i = 0; i < 8; i++) {
        float fi = float(i);
        float ang = rot + fi * 2.39996323;
        float rFrac = (fi + 0.5) / 8.0;
        vec2 sUv = clamp(vUv + vec2(cos(ang), sin(ang)) * (radiusUv * (0.35 + 0.65 * rFrac)), 0.002, 0.998);
        float zS = texture2D(tDepth, sUv).r;
        if (zS < 0.9994) {
          float dS = linearDepth(zS);
          vec3 pS = viewPosAt(sUv, dS);
          vec3 diff = pS - pC;
          float dist = length(diff);
          float rangeOk = 1.0 - smoothstep(1.3, 3.8, dist);
          float front = smoothstep(0.08, 0.38, dot(vN, diff / max(0.05, dist)));
          occ += front * rangeOk;
        }
      }

      float aoFade = 1.0 - smoothstep(uDiorama > 0.5 ? 75.0 : 70.0, uDiorama > 0.5 ? 210.0 : 220.0, dC);
      float aoStrength = uDiorama > 0.5 ? 1.85 : 1.48;
      float aoFloor = uDiorama > 0.5 ? 0.38 : 0.48;
      float ao = clamp(1.0 - (occ * 0.125) * aoStrength * aoFade, aoFloor, 1.0);
      vec3 aoTint = uDiorama > 0.5 ? vec3(0.36, 0.27, 0.21) : vec3(0.38, 0.50, 0.78);
      col *= mix(aoTint, vec3(1.0), ao);
    }

    #endif
    float dMax = max(max(dL, dR), max(dU, dD));
    if (uDiorama < 0.5) {
      // Hand-drawn anime sepia-indigo silhouette + architectural crease ink (1px solid contours, foliage-fringe guarded)
      float pairH = min(abs(dL - dC), abs(dR - dC));
      float pairV = min(abs(dU - dC), abs(dD - dC));
      float solidContour = smoothstep(0.36, 1.05, max(dMax - dC, 0.0) / max(0.75, dC * 0.055));
      // Guard out isolated 1-px leaf/tuft speckles AND daytime/sunset foreground/midground foliage canopies
      float isoSpeckle = smoothstep(0.6, 2.5, min(pairH, pairV) / max(0.6, dC * 0.06));
      float leafGreen = smoothstep(0.0, 0.08, min(col.g - col.b * 0.96, col.g - col.r * 0.68)) * (1.0 - smoothstep(55.0, 160.0, dC));
      float silInk = solidContour * (1.0 - isoSpeckle * 0.85) * (1.0 - leafGreen * 0.96) * smoothstep(1.5, 4.0, dC) * (1.0 - smoothstep(1250.0, 2600.0, dC)) * 0.56;

      float creaseInk = 0.0;
      #ifndef RIDE_COMPACT
      if (dC < 420.0) {
        vec3 pC0 = viewPosAt(vUv, dC);
        float dR2 = linearDepth(texture2D(tDepth, vUv + vec2(uTexel.x * 2.0, 0.0)).r);
        float dU2 = linearDepth(texture2D(tDepth, vUv + vec2(0.0, uTexel.y * 2.0)).r);
        float dRU = linearDepth(texture2D(tDepth, vUv + vec2(uTexel.x, uTexel.y)).r);
        vec3 pR0 = viewPosAt(vUv + vec2(uTexel.x, 0.0), dR);
        vec3 pU0 = viewPosAt(vUv + vec2(0.0, uTexel.y), dU);
        vec3 nC = normalize(cross(pR0 - pC0, pU0 - pC0) + vec3(0.0, 0.0, 1e-5));
        vec3 pR2 = viewPosAt(vUv + vec2(uTexel.x * 2.0, 0.0), dR2);
        vec3 pRU = viewPosAt(vUv + vec2(uTexel.x, uTexel.y), dRU);
        vec3 pU2 = viewPosAt(vUv + vec2(0.0, uTexel.y * 2.0), dU2);
        vec3 nR = normalize(cross(pR2 - pR0, pRU - pR0) + vec3(0.0, 0.0, 1e-5));
        vec3 nU = normalize(cross(pRU - pU0, pU2 - pU0) + vec3(0.0, 0.0, 1e-5));
        float contR = 1.0 - smoothstep(0.25, 0.9, abs(dR - dC));
        float contU = 1.0 - smoothstep(0.25, 0.9, abs(dU - dC));
        float angDiff = max((1.0 - dot(nC, nR)) * contR, (1.0 - dot(nC, nU)) * contU);
        creaseInk = smoothstep(0.14, 0.40, angDiff) * (1.0 - smoothstep(180.0, 420.0, dC)) * 0.50;
      }

      #endif
      float totalInk = clamp(max(silInk, creaseInk), 0.0, 0.66);
      vec3 sepiaIndigo = mix(col * vec3(0.22, 0.18, 0.30), vec3(0.14, 0.11, 0.18), 0.35);
      col = mix(col, sepiaIndigo, totalInk);
    } else {
      float silhouetteJump = max(0.0, dMax - dC) / max(14.0, dC * 0.38);
      float depthInk = smoothstep(1.05, 2.5, silhouetteJump);
      float inkAmt = depthInk * smoothstep(14.0, 55.0, dC) * (1.0 - smoothstep(900.0, 2600.0, dC)) * 0.08;
      col = mix(col, col * vec3(0.54, 0.52, 0.58), inkAmt);
    }
  }

  // 2. Warm sunlit film bloom on cloud crowns, surf & sunlit stone (radiant Shinkai/Ghibli glow in anime mode)
  #ifndef RIDE_COMPACT
  if (uBloom > 0.01) {
    vec3 bloomSum = vec3(0.0);
    vec2 r = uTexel * (uDiorama > 0.5 ? 6.0 : 7.5);
    vec2 offs[8];
    offs[0] = vec2(-r.x, -r.y);
    offs[1] = vec2(0.0, -r.y * 1.4);
    offs[2] = vec2(r.x, -r.y);
    offs[3] = vec2(-r.x * 1.4, 0.0);
    offs[4] = vec2(r.x * 1.4, 0.0);
    offs[5] = vec2(-r.x, r.y);
    offs[6] = vec2(0.0, r.y * 1.4);
    offs[7] = vec2(r.x, r.y);
    float bloomThresh = uDiorama > 0.5 ? 0.76 : 0.68;
    float bloomTop = uDiorama > 0.5 ? 1.32 : 1.24;
    for (int i = 0; i < 8; i++) {
      vec3 s = texture2D(tDiffuse, clamp(vUv + offs[i], 0.002, 0.998)).rgb;
      float hi = smoothstep(bloomThresh, bloomTop, luma(s));
      bloomSum += s * hi;
    }
    col += (bloomSum * 0.125) * vec3(1.06, 0.99, 0.90) * (uDiorama > 0.5 ? 0.08 : 0.28) * uBloom;
    if (uDiorama < 0.5 && uSunFront > 0.01) {
      float sunDist = length((vUv - uSunScreen) * vec2(uAspect, 1.0));
      float haloVeil = exp(-sunDist * 2.2) * uSunFront * uBloom;
      col += vec3(1.0, 0.90, 0.72) * (haloVeil * 0.11);
    }
  }

  // 2b. Miniature tilt-shift bokeh ONLY in Tabletop Diorama mode (top 18% & bottom 12%, zero cost in Ghibli mode)
  #endif
  if (uDiorama > 0.5) {
    float tiltBand = max(smoothstep(0.82, 0.99, vUv.y), 1.0 - smoothstep(0.01, 0.12, vUv.y));
    if (tiltBand > 0.01) {
      vec3 blurSum = col;
      vec2 tRad = uTexel * (1.8 + 2.6 * tiltBand);
      for (int i = 0; i < 8; i++) {
        float ang = float(i) * 0.78539816;
        vec2 bUv = clamp(vUv + vec2(cos(ang), sin(ang)) * tRad, 0.002, 0.998);
        blurSum += texture2D(tDiffuse, bUv).rgb;
      }
      col = mix(col, blurSum / 9.0, tiltBand * 0.74);
    }
  }

  // 3. Color harmony, soft IGN paper tooth, warm/cool split & sRGB encode for FXAA Pass 2
  float l = luma(col);
  col = mix(vec3(l), col, uDiorama > 0.5 ? 1.02 : 1.20);
  vec3 warmHi = uDiorama > 0.5 ? col * vec3(1.04, 1.00, 0.93) : col * vec3(1.075, 1.025, 0.955);
  vec3 coolShad = uDiorama > 0.5 ? col * vec3(0.99, 0.97, 0.96) : col * vec3(0.92, 0.97, 1.09);
  col = mix(coolShad, warmHi, smoothstep(0.22, 0.78, l));
  col += (ignNoise(gl_FragCoord.xy) - 0.5) * 0.003;
  col = filmicGhibli(col * (uDiorama > 0.5 ? 1.03 : 1.04));

  vec3 display = encodeSrgb(col);
  display += 0.14 * display * (1.0 - display) * (2.0 * display - 1.0);
  gl_FragColor = vec4(display, 1.0);
}
`,
    })

    this.fxaaMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tLdr: { value: this.ldrTarget.texture },
        uTexel: { value: new THREE.Vector2(0.5, 0.5) },
      },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,
      fragmentShader: /* glsl */ `
uniform sampler2D tLdr;
uniform vec2 uTexel;

varying vec2 vUv;

float fxaaLuma(vec3 rgb) {
  return dot(rgb, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec3 rgbM = texture2D(tLdr, vUv).rgb;
  float lM = fxaaLuma(rgbM);
  float lN = fxaaLuma(texture2D(tLdr, vUv + vec2(0.0, uTexel.y)).rgb);
  float lS = fxaaLuma(texture2D(tLdr, vUv - vec2(0.0, uTexel.y)).rgb);
  float lE = fxaaLuma(texture2D(tLdr, vUv + vec2(uTexel.x, 0.0)).rgb);
  float lW = fxaaLuma(texture2D(tLdr, vUv - vec2(uTexel.x, 0.0)).rgb);

  float lMin = min(lM, min(min(lN, lS), min(lE, lW)));
  float lMax = max(lM, max(max(lN, lS), max(lE, lW)));
  float lRange = lMax - lMin;
  if (lRange < max(0.020, lMax * 0.068)) {
    gl_FragColor = vec4(rgbM, 1.0);
    return;
  }

  float lNW = fxaaLuma(texture2D(tLdr, vUv + vec2(-uTexel.x, uTexel.y)).rgb);
  float lNE = fxaaLuma(texture2D(tLdr, vUv + vec2(uTexel.x, uTexel.y)).rgb);
  float lSW = fxaaLuma(texture2D(tLdr, vUv + vec2(-uTexel.x, -uTexel.y)).rgb);
  float lSE = fxaaLuma(texture2D(tLdr, vUv + vec2(uTexel.x, -uTexel.y)).rgb);

  float lNS = lN + lS;
  float lEW = lE + lW;
  float subpixAvg = (2.0 * (lNS + lEW) + (lNW + lNE + lSW + lSE)) / 12.0;
  float subpixD = clamp(abs(subpixAvg - lM) / lRange, 0.0, 1.0);
  float subpixBlend = pow(smoothstep(0.0, 1.0, subpixD), 2.0) * 0.85;

  float edgeH = abs(-2.0 * lW + (lNW + lSW)) + abs(-2.0 * lM + lNS) * 2.0 + abs(-2.0 * lE + (lNE + lSE));
  float edgeV = abs(-2.0 * lS + (lSW + lSE)) + abs(-2.0 * lM + lEW) * 2.0 + abs(-2.0 * lN + (lNW + lNE));
  bool isHoriz = edgeH >= edgeV;

  float l1 = isHoriz ? lS : lW;
  float l2 = isHoriz ? lN : lE;
  float g1 = abs(l1 - lM);
  float g2 = abs(l2 - lM);
  bool is1Steeper = g1 >= g2;
  float gradScaled = 0.25 * max(g1, g2);
  float stepLen = isHoriz ? uTexel.y : uTexel.x;
  float lLocalAvg = 0.5 * (lM + (is1Steeper ? l1 : l2));
  if (is1Steeper) stepLen = -stepLen;

  vec2 curUv = vUv;
  if (isHoriz) curUv.y += stepLen * 0.5;
  else curUv.x += stepLen * 0.5;

  vec2 off = isHoriz ? vec2(uTexel.x, 0.0) : vec2(0.0, uTexel.y);
  vec2 uv1 = curUv - off;
  vec2 uv2 = curUv + off;
  float lEnd1 = 0.0;
  float lEnd2 = 0.0;
  bool reached1 = false;
  bool reached2 = false;

  for (int i = 0; i < 12; i++) {
    if (!reached1) lEnd1 = fxaaLuma(texture2D(tLdr, uv1).rgb) - lLocalAvg;
    if (!reached2) lEnd2 = fxaaLuma(texture2D(tLdr, uv2).rgb) - lLocalAvg;
    reached1 = abs(lEnd1) >= gradScaled;
    reached2 = abs(lEnd2) >= gradScaled;
    if (reached1 && reached2) break;
    float s = i < 4 ? 1.0 : i < 8 ? 2.0 : 3.0;
    if (!reached1) uv1 -= off * s;
    if (!reached2) uv2 += off * s;
  }

  float dist1 = isHoriz ? (vUv.x - uv1.x) : (vUv.y - uv1.y);
  float dist2 = isHoriz ? (uv2.x - vUv.x) : (uv2.y - vUv.y);
  bool isDir1 = dist1 < dist2;
  float distFinal = min(dist1, dist2);
  float edgeThickness = max(1e-5, dist1 + dist2);
  float pxOff = -distFinal / edgeThickness + 0.5;
  bool isLumaSmaller = lM < lLocalAvg;
  bool correctVar = ((isDir1 ? lEnd1 : lEnd2) < 0.0) != isLumaSmaller;
  float finalOff = max(subpixBlend, correctVar ? pxOff : 0.0);

  vec2 finalUv = vUv;
  if (isHoriz) finalUv.y += finalOff * stepLen;
  else finalUv.x += finalOff * stepLen;

  gl_FragColor = vec4(texture2D(tLdr, clamp(finalUv, 0.001, 0.999)).rgb, 1.0);
}
`,
    })

    const quadGeo = new THREE.PlaneGeometry(2, 2)
    this.quadMesh = new THREE.Mesh(quadGeo, this.quadMat)
    this.quadScene.add(this.quadMesh)
    this.fxaaMesh = new THREE.Mesh(quadGeo, this.fxaaMat)
    this.fxaaScene.add(this.fxaaMesh)
  }

  private createTarget(w: number, h: number): THREE.WebGLRenderTarget {
    const depthTexture = new THREE.DepthTexture(w, h)
    depthTexture.type = THREE.UnsignedIntType
    depthTexture.format = THREE.DepthFormat
    depthTexture.minFilter = THREE.NearestFilter
    depthTexture.magFilter = THREE.NearestFilter

    const type = this.renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType
    return new THREE.WebGLRenderTarget(w, h, {
      type,
      colorSpace: THREE.NoColorSpace,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      depthTexture,
    })
  }

  private createLdrTarget(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType,
      colorSpace: THREE.NoColorSpace,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    })
  }

  setSize(width: number, height: number, dpr: number): void {
    const pw = Math.max(2, Math.round(width * dpr))
    const ph = Math.max(2, Math.round(height * dpr))
    if (pw === this.width && ph === this.height) return
    this.width = pw
    this.height = ph
    this.target.dispose()
    this.ldrTarget.dispose()
    this.target = this.createTarget(pw, ph)
    this.ldrTarget = this.createLdrTarget(pw, ph)
    this.quadMat.uniforms.tDiffuse.value = this.target.texture
    this.quadMat.uniforms.tDepth.value = this.target.depthTexture
    this.quadMat.uniforms.uTexel.value.set(1 / pw, 1 / ph)
    this.fxaaMat.uniforms.tLdr.value = this.ldrTarget.texture
    this.fxaaMat.uniforms.uTexel.value.set(1 / pw, 1 / ph)
  }

  setBloomEnabled(on: boolean): void {
    this.bloomEnabled = on
    this.quadMat.uniforms.uBloom.value = on ? 1.0 : 0.0
  }

  setDioramaMode(on: boolean): void {
    this.quadMat.uniforms.uDiorama.value = on ? 1.0 : 0.0
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sunDir?: THREE.Vector3): boolean {
    if (!this.target || !this.ldrTarget) return false
    this.quadMat.uniforms.uNear.value = camera.near
    this.quadMat.uniforms.uFar.value = camera.far
    this.quadMat.uniforms.uProjScale.value = 1.0 / Math.tan((camera.fov * Math.PI) / 360)
    this.quadMat.uniforms.uAspect.value = camera.aspect || 1.6
    this.quadMat.uniforms.uBloom.value = this.bloomEnabled ? 1.0 : 0.0
    if (sunDir) {
      this.sunProj.copy(sunDir).multiplyScalar(1000).add(camera.position)
      this.sunProj.project(camera)
      const inFront = this.sunProj.z < 1 && this.sunProj.z > -1
      const fade = inFront
        ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(this.sunProj.x), Math.abs(this.sunProj.y)) - 0.85) * 1.4)
        : 0
      const sunScreen = this.quadMat.uniforms.uSunScreen.value as THREE.Vector2
      sunScreen.set(this.sunProj.x * 0.5 + 0.5, this.sunProj.y * 0.5 + 0.5)
      this.quadMat.uniforms.uSunFront.value = fade
    } else {
      this.quadMat.uniforms.uSunFront.value = 0
    }

    this.renderer.setRenderTarget(this.target)
    this.renderer.clear()
    this.renderer.render(scene, camera)

    this.renderer.setRenderTarget(this.ldrTarget)
    this.renderer.render(this.quadScene, this.quadCam)

    this.renderer.setRenderTarget(null)
    this.renderer.render(this.fxaaScene, this.quadCam)
    return true
  }

  dispose(): void {
    this.target.dispose()
    this.ldrTarget.dispose()
    this.quadMesh.geometry.dispose()
    this.quadMat.dispose()
    this.fxaaMat.dispose()
  }
}
