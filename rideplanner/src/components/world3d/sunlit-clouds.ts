import * as THREE from 'three'

// One indexed shape serves the passing clouds and the horizon banks.
// Join the corners of each billow so the light rolls over the crown.
// Instance matrices, fog shares and the moving shadow field stay separate.
export function lightCumulus(clouds: THREE.InstancedMesh) {
  const g = clouds.geometry
  const m = clouds.material
  if (!(m instanceof THREE.MeshLambertMaterial) || !m.customProgramCacheKey().includes('|cumulus')) return
  const p = g.attributes.position
  if (
    g.index ||
    !p ||
    p.count !== 360 ||
    Object.keys(g.attributes).some(
      (name) =>
        name !== 'position' && name !== 'normal' && !(g.attributes[name] instanceof THREE.InstancedBufferAttribute),
    )
  )
    return

  // Overlapping lobes with a shared condensation level, a broad skirt
  // and a sheared crown. Keep the 120 triangles per cloud used by the
  // bank budget and the clearance envelope above mountain passes.
  const positions: number[] = []
  const faces: number[] = []
  function billow(
    sides: number,
    x: number,
    z: number,
    width: number,
    depth: number,
    height: number,
    rings: readonly [number, number][],
  ) {
    const first = positions.length / 3
    positions.push(x, -0.104, z)
    for (let j = 0; j < rings.length; j++) {
      const [y, radius] = rings[j]
      for (let i = 0; i < sides; i++) {
        const a = ((i + (j % 2) * 0.5) * 2 * Math.PI) / sides
        const flare = radius * (1 + 0.048 * Math.sin(3 * a + y * 4 + z) + 0.048 * Math.cos(5 * a + x))
        const lift = y > 0 ? y * height * (1 + 0.09 * Math.sin(2 * a + z)) : y
        positions.push(x + width * flare * Math.cos(a) + lift * 0.13, lift, z + depth * flare * Math.sin(a))
        const p = first + 1 + j * sides
        const current = p + i,
          next = p + ((i + 1) % sides)
        if (!j) faces.push(first, current, next)
        else if (j % 2) faces.push(current - sides, current, next - sides, next - sides, current, next)
        else faces.push(current - sides, current, next, current - sides, next, next - sides)
        if (j === rings.length - 1) faces.push(next, current, p + sides)
      }
    }
    positions.push(x + 0.14 * height, height, z)
  }
  billow(9, -0.31, -0.18, 1.05, 0.86, 1.06, [
    [-0.04, 0.91],
    [0.22, 1],
    [0.57, 0.81],
    [0.88, 0.43],
  ])
  billow(8, 0.64, 0.22, 0.83, 0.78, 0.68, [
    [-0.031, 0.87],
    [0.39, 1],
    [0.82, 0.68],
  ])
  g.setIndex(faces)
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.deleteAttribute('normal')
  g.computeVertexNormals()
  g.computeBoundingSphere()
  g.computeBoundingBox()

  const compile = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.flatShading = false
  m.customProgramCacheKey = () => key + '|sunlit-billows'
  m.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      'gl_FragColor.rgb = mix(blue, cream, .16 + .84 * billow);',
      `
      // Preserve the actual sun and hemisphere colours through a change
      // of weather. The backlit edge warms as the sun drops to the ridge.
      vec3 dome = normalize(vNormal);
      vec3 sun = directionalLights[0].direction;
      float direct = dot(dome, sun);
      float rim = 1. - clamp(dot(dome, normalize(vViewPosition)), 0., 1.);
      float crown = smoothstep(-.19, .84, vBillow.y + direct * .30 + dot(dome, viewMatrix[1].xyz) * .10);
      float glow = smoothstep(-.25, .75, direct);
      vec3 shadowBase = bounce * vec3(.115, .168, .254);
      vec3 top = bounce * .38 + silver * vec3(.49,.43,.33);
      vec3 shade = mix(shadowBase, top, .026 + crown * .82 + glow * .15);
      gl_FragColor.rgb = shade + silver * rim * rim * (.035 + .15 * glow) * smoothstep(-.1,.42,vBillow.y);
      `,
    )
  }
}
