import * as THREE from 'three'

// All dimensions use the house model's local frame (+Z faces the street).
// Keep trim in a near-only instance batch without advancing the scenery seed.
export function frontage(house: THREE.Matrix4, index: number, add: (matrix: THREE.Matrix4, colour: string) => void) {
  function box(x: number, y: number, z: number, w: number, h: number, d: number, colour: string) {
    add(new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z).premultiply(house), colour)
  }
  const tile = ['#006b86', '#b74630', '#197568', '#244b80'][index % 4]
  const stone = '#ffe1af'
  const iron = '#233746'
  box(0, 6.08, 3.04, 8.18, .19, .28, stone)
  box(0, 5.94, 3.04, 8.06, .09, .18, tile)
  const chimney = index % 2 ? 2.85 : -2.85
  box(chimney, 7.6, .3, .61, 1.48, .62, stone)
  box(chimney, 8.35, .3, .78, .18, .78, '#b95837')
  for (const sign of [-1, 1]) {
    const x = sign * 2.2
    box(x, 5.32, 3.1, 1.99, .13, .26, stone)
    box(x, 3.68, 3.16, 2.04, .14, .45, stone)
    box(x, .81, 3.08, 1.99, .13, .28, stone)
    // Alternate small wrought iron balconies and terracotta window boxes.
    if ((index + sign + 1) % 3 === 0) {
      box(x, 3.61, 3.49, 2.35, .17, 1.1, stone)
      for (const y of [3.81, 4.52]) box(x, y, 4, 2.23, .066, .068, iron)
      for (const dx of [-1.09, 1.09]) box(x + dx, 4.52, 3.5, .065, .065, 1, iron)
      for (let j = -4; j <= 4; j++) box(x + j * .272, 4.08, 4, .045, .84, .046, iron)
    } else {
      box(x, 3.86, 3.25, 1.26, .24, .26, '#b65836')
      box(x, 4, 3.25, 1.33, .13, .31, '#437138')
      for (const dx of [-.42, .04, .32]) box(x + dx, 4.09, 3.32, .21, .16, .21, index % 2 ? '#ee3160' : '#ffc536')
    }
    box(sign * .65, 1.3, 3.1, .14, 2.56, .22, tile)
    // Shuttered side windows on the party walls visible through the gaps.
    for (const y of [1.65, 4.42]) {
      box(sign * 4.025, y, 0, .07, 1.51, 1.34, tile)
      box(sign * 4.07, y - .8, 0, .27, .13, 1.56, stone)
    }
  }
  box(0, 2.61, 3.14, 1.5, .16, .31, tile)
}

// Project the mirrored silhouettes onto the sea with the current eye position.
// The original instance transforms include the rocking of boats at anchor.
export function coastalMirror(sea: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { level: { value: sea }, tide: { value: 0 } },
    vertexShader: `
      uniform float level;
      varying vec3 waterPoint;
      varying float height;
      varying float vessel;
      varying float nearby;
      void main() {
        vec3 p = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
        height = p.y - level;
        nearby = 1. - smoothstep(1100., 1550., length(cameraPosition.xz - p.xz));
        vessel = 1. - step(10., length(instanceMatrix[0].xyz));
        float eye = max(.1, cameraPosition.y - level);
        waterPoint = mix(cameraPosition, p, eye / (eye + max(0., height)));
        waterPoint.y = level + .52;
        gl_Position = projectionMatrix * viewMatrix * vec4(waterPoint, 1.);
      }`,
    fragmentShader: `
      uniform float tide;
      varying vec3 waterPoint;
      varying float height;
      varying float vessel;
      varying float nearby;
      void main() {

        float dist = length(waterPoint - cameraPosition);
        float band = dot(waterPoint.xz, vec2(.43, 1.37));
        // Suppress subpixel ripples at grazing angles to avoid moiré.
        float phase = band * 2.4 + tide * 2. + sin(waterPoint.x*.42-tide);
        float ripple = sin(phase) * (1. - smoothstep(.5, 3., fwidth(phase)));
        if (height < 0.) discard;
        float fade = (1. - smoothstep(1., 55., height)) * (1. - smoothstep(270., 1060., dist));
        gl_FragColor = vec4(.016, .072, .135, nearby * fade * (.145 + .13 * ripple + vessel * .15));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

// The promenade has a continuous, regular terrain strip. Keep the original
// cross sections near the rider and join every eighth row in the distance.
// Both resolutions use the very same vertices at each seam, including normals.
export function coastalTerrainLod(terrain: THREE.BufferGeometry, columns: number) {
  const full = terrain.getIndex()!
  const stride = 6 * (columns - 1)
  const rows = full.count / stride
  const step = 8
  const coarse = new Uint32Array(Math.ceil(rows / step) * stride)
  let cursor = 0
  for (let i = 0; i < rows; i += step) {
    for (let j = 1; j < columns; j++) {
      const a = i * columns + j
      const b = Math.min(rows, i + step) * columns + j
      coarse.set([a - 1, a, b - 1, a, b, b - 1], cursor)
      cursor += 6
    }
  }
  const visible = new THREE.BufferAttribute(new Uint32Array(full.count), 1)
  terrain.setIndex(visible)
  let last = -Infinity
  return (row: number) => {
    const centre = Math.floor(row / step) * step
    if (centre === last) return
    last = centre
    const start = Math.max(0, centre - 200)
    const end = Math.min(rows, centre + 200)
    const prefix = start / step * stride
    const suffix = Math.ceil(end / step) * stride
    const near = full.array.subarray(start * stride, end * stride)
    visible.array.set(coarse.subarray(0, prefix))
    visible.array.set(near, prefix)
    visible.array.set(coarse.subarray(suffix), prefix + near.length)
    const count = prefix + near.length + coarse.length - suffix
    terrain.setDrawRange(0, count)
    visible.clearUpdateRanges()
    visible.addUpdateRange(0, count)
    visible.needsUpdate = true
  }
}
