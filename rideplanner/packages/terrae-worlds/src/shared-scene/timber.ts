import { BufferAttribute, type BufferGeometry, type MeshLambertMaterial, type Texture } from 'three'

// The faces of a brace are right triangles. The longest edge is the
// diagonal of the face. The next longest runs down the board.
function braceSlope(x: number[], y: number[], z: number[]) {
  const edges = x.map((a, i) => {
    const j = (i + 1) % 3
    const dx = a - x[j], dy = y[i] - y[j]
    return { dx, dy, length: Math.hypot(dx, dy, z[i] - z[j]) }
  })
  const axis = edges.sort((a, b) => b.length - a.length)[1]
  return axis.dx ? axis.dy / axis.dx : 0
}

// Read the Blender paint slots before regional tinting. The two dark
// straps and their fasteners must stay metal. Project each board in its
// local frame before the road fitter stretches it to the next post.
export function boardGrain(geometry: BufferGeometry, model: { f: number[]; c: string[] }) {
  const p = geometry.attributes.position
  const grain = new BufferAttribute(new Float32Array(p.count * 4), 4)
  const span = (a: number, b: number, c: number) => Math.max(a, b, c) - Math.min(a, b, c)
  for (let i = 0; i < p.count; i += 3) {
    const ink = model.c[model.f[(i / 3) * 4 + 3]]
    if (ink === '394457' || ink === 'ffbd66') continue
    const width = span(p.getX(i), p.getX(i + 1), p.getX(i + 2))
    const height = span(p.getY(i), p.getY(i + 1), p.getY(i + 2))
    const upright = height > width || (width < .22 && p.getY(i) > 1)
    const slope = width > 1 && height > .3 ? braceSlope(
      [p.getX(i), p.getX(i + 1), p.getX(i + 2)],
      [p.getY(i), p.getY(i + 1), p.getY(i + 2)],
      [p.getZ(i), p.getZ(i + 1), p.getZ(i + 2)],
    ) : 0
    for (let j = i; j < i + 3; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j)
      const along = upright ? y : x
      const across = (upright ? x : y - slope * x) + .71 * z
      grain.setXYZW(j, .235 * along, 1.95 * across, y, upright ? -1 : 1)
    }
  }
  geometry.setAttribute('aTimber', grain)
}

// The blue cuts in the regional ground atlas become long fibres here.
// Both renderers borrow the terrain texture, including its filtered mips.
export function timberFinish(wood: MeshLambertMaterial, marks: Texture) {
  const previous = wood.onBeforeCompile
  const key = wood.customProgramCacheKey()
  wood.customProgramCacheKey = () => key + '|timber'
  wood.onBeforeCompile = (sh, r) => {
    previous.call(wood, sh, r)
    sh.uniforms.woodMarks = { value: marks }
    const varying = 'varying vec4 vBoard;\n'
    sh.vertexShader = varying + 'attribute vec4 aTimber;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vBoard = aTimber;
      #ifdef USE_INSTANCING
        vBoard.xy += fract(instanceMatrix[3].xz * vec2(.127,.293));
      #endif`,
    )
    sh.fragmentShader = varying + 'uniform sampler2D woodMarks;\n' + sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec4 grain = texture2D(woodMarks, vBoard.xy);
        float fibre = dot(grain.rgb - .5, vec3(.41,.19,.85));
        float washed = smoothstep(.51,.84,grain.r + .22*fibre);
        float foot = 1. - smoothstep(.02,.48,vBoard.z + .12*(grain.g-.5));
        float post = max(0.,-vBoard.w);
        vec3 faded = mix(vec3(.81,.88,.96),vec3(1.09,1.26,1.64),washed);
        vec3 pigment = diffuseColor.rgb * faded * max(.39,1.+fibre);
        pigment += vec3(.034,.033,.026)*washed*(.45+.55*post);
        pigment *= mix(vec3(1.),vec3(.31,.52,.45),foot*post);
        diffuseColor.rgb = mix(diffuseColor.rgb, pigment, abs(vBoard.w));
      }`,
    )
  }
  return wood
}
