import { makeToon } from '@terrae/engine/scene-kit'

type Toon = ReturnType<typeof makeToon>

const SHADE = 'vec3 celMid = mix(vec3(lum), col, 1.14) * 0.92;'
const RIM = 'gl_FragColor.rgb += rimColor * smoothstep(0.6, 0.92, rimF) * rimAmt;'

/** The engine's painted shading, with the world's own colours kept in the shade. */
export function pigmentShade(fragment: string) {
  return fragment
    .replace(SHADE, `
    // A leaf, brick or clay bank keeps its own pigment away from the sun. The sky
    // alone would turn it navy. Snow, ice and pale stone keep half of the cool wash.
    float pigHi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
    float pigLo = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
    float hued = smoothstep(0.12, 0.48, (pigHi - pigLo) / max(pigHi, 0.01)) * matMask;
    float pigLum = max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.012);
    vec3 own = diffuseColor.rgb * min(lum / pigLum, 1.4);
    // Light bounced off the ground reaches the underside of a crown too, so a
    // shaded face never drops below a share of its own colour by day.
    vec3 lee = diffuseColor.rgb * max(min(lum / pigLum, 1.4) * 1.42, 0.40 * bounce);
    celSh = mix(celSh, lee * vec3(0.98, 1.0, 1.07) + vec3(0.006, 0.012, 0.020) * bounce, (0.5 * matMask + 0.38 * hued));
    col = mix(col, own, hued * 0.3 * (1.0 - bandMid));
    ${SHADE}`)
    // The rim light takes the colour of the surface instead of a white outline.
    .replace(RIM, `float rimC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
      gl_FragColor.rgb += rimColor * mix(vec3(1.0), diffuseColor.rgb / max(rimC, 0.05), 0.8) * (0.35 + 0.65 * rimC) * smoothstep(0.6, 0.92, rimF) * rimAmt;`)
}

export function makePigmentToon(): Toon {
  const toon = makeToon()
  return (options, rim) => {
    const m = toon(options, rim)
    const prev = m.onBeforeCompile
    const key = m.customProgramCacheKey()
    m.onBeforeCompile = (shader, renderer) => {
      prev.call(m, shader, renderer)
      shader.fragmentShader = pigmentShade(shader.fragmentShader)
    }
    m.customProgramCacheKey = () => key + '|pigment'
    return m
  }
}
