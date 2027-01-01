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

  if (typeof document !== 'undefined' && g.attributes.aBank) {
    let disposed = false
    const atlas = new THREE.TextureLoader().load(new URL('./cumulus.png', import.meta.url).href, texture => {
      if (!disposed) lightVapour(clouds, texture)
    })
    m.addEventListener('dispose', () => {
      disposed = true
      atlas.dispose()
    })
  }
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
  return g.attributes.aBank ? bankLayer(clouds) : undefined
}

// makeClouds rebuilds this compacted draw list from its persistent shadow
// field on every setBanks. Blend the far banks behind passing cumulus.
// Rotate just the visible transforms. Keep the instance order within each
// group stable across cameras and leave the weather and shadow data alone.
function bankLayer(clouds: THREE.InstancedMesh) {
  const transforms = clouds.instanceMatrix.array
  const scratch = new Float32Array(transforms.length)
  let head = scratch.subarray(0, 0)
  let prefix = transforms.subarray(0, 0)
  const haze = clouds.geometry.getAttribute('aBank').array
  const material = clouds.material as THREE.MeshLambertMaterial
  return (banks: number) => {
    if (!material.transparent) return
    const count = clouds.count
    const near = count - banks
    const stats = clouds.userData.backdrop
    if (stats) {
      stats.trisPerBank = clouds.geometry.index!.count / 3
      stats.tris = stats.trisPerBank * banks
    }
    if (near <= 0 || banks <= 0) return
    if (head.length !== near * 16) {
      head = scratch.subarray(0, near * 16)
      prefix = transforms.subarray(0, head.length)
    }
    head.set(prefix)
    transforms.copyWithin(0, head.length, count * 16)
    transforms.set(head, banks * 16)
    haze.copyWithin(0, near, count)
    haze.fill(0, banks, count)
  }
}

// Each projection holds light integrated through a different volume from
// the left, right and front. Compute the lighting weights once per vertex.
// Only one filtered texture lookup is needed per fragment.
function lightVapour(clouds: THREE.InstancedMesh, atlas: THREE.Texture) {
  const g = clouds.geometry
  const m = clouds.material as THREE.MeshLambertMaterial
  const key = m.customProgramCacheKey()
  // Release any buffers uploaded during loading before replacing the
  // fallback hull. Retain the same geometry object and bank attribute.
  g.dispose()
  // The six corners enclose every non-zero texel of all four
  // projections with a guard for the bilinear filter and small mips.
  const outline = [
    [0, 7],
    [256, 7],
    [256, 70],
    [200, 139],
    [56, 139],
    [0, 70],
  ]
  const hull = outline.flatMap(([x, y]) => [x / 128 - 1, y / 160, 0])
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5])
  g.setAttribute('position', new THREE.Float32BufferAttribute(hull, 3))
  g.deleteAttribute('normal')
  g.computeBoundingSphere()
  g.computeBoundingBox()
  // Opaque terrain occludes the edges. Blend ahead of falling snow
  // and spray without changing the depth read by the grade.
  clouds.renderOrder = -10
  m.depthWrite = false
  m.transparent = true
  m.customProgramCacheKey = () => key + '|sunlit-vapour'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.vapour = { value: atlas }
    shader.vertexShader = `
      #include <common>
      #include <lights_pars_begin>
      #ifdef USE_FOG
        uniform vec3 fogColor;
        uniform float fogNear, fogFar;
      #endif
      attribute float aBank;
      varying vec2 cloudUv;
      varying vec3 cool, lightRange, rimLight, weights;
      void main() {
        vec3 center = (modelMatrix * instanceMatrix[3]).xyz;
        vec3 eye = cameraPosition - center;
        float range = max(length(eye), 1.);
        vec3 face = eye / range;
        vec3 right = normalize(vec3(face.z, 0., -face.x) + vec3(1e-6,0.,0.));
        vec3 up = cross(face, right);
        float width = length(instanceMatrix[0].xyz);
        float height = length(instanceMatrix[1].xyz);
        float turn = instanceMatrix[0].z / max(.001, width);
        // Neighbours on the horizon have nearly identical headings. Choose
        // a projection from the fixed width of each passing cloud or shelf.
        // Distant banks grow and turn with the wind, but retain their haze.
        float seed = aBank > .25 ? aBank * 1000. : width;
        vec3 variation = fract(seed * vec3(.1271, .0737, .1639));
        vec2 tile = step(vec2(.5), variation.xy);
        float flip = variation.z < .5 ? -1. : 1.;
        float sx = 1. + turn * .12;
        float steeper = face.y * face.y;
        vec2 local = vec2(position.x * width * 1.39 * sx,
          (position.y * 1.67 - .22) * height);
        local.y = mix(local.y, (position.y - .5) * 2.45 * width, steeper);
        vec3 world = center + right * local.x + up * local.y;
        cloudUv = .5 * (vec2(position.x * flip * .5 + .5, position.y) + tile);
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);

        cool = vec3(.8);
        lightRange = rimLight = weights = vec3(0.);
        #if NUM_DIR_LIGHTS > 0 && NUM_HEMI_LIGHTS > 0
          vec3 sun = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
          vec3 silver = directionalLights[0].color;
          vec3 bounce = hemisphereLights[0].skyColor;
          float toward = dot(sun, face);
          float side = dot(sun, right) * flip;
          float front = clamp(.18 + toward * .83, 0., 1.);
          weights = vec3((.5 - .5 * side) * (1.-front), (.5 + .5 * side) * (1.-front), front);
          cool = bounce * vec3(.085, .116, .16);
          lightRange = bounce * .22 + silver * vec3(.32, .292, .239) - cool;
          rimLight = silver * (.04 + .45 * max(-toward,0.));
        #endif
        #ifdef USE_FOG
          float mist = aBank > 0. ? aBank : smoothstep(fogNear, 3.5 * fogFar, range);
          cool = mix(cool, fogColor, mist);
          lightRange *= 1. - mist;
          rimLight *= 1. - mist;
        #endif
      }
    `
    shader.fragmentShader = `
      uniform sampler2D vapour;
      varying vec2 cloudUv;
      varying vec3 cool, lightRange, rimLight, weights;
      void main() {
        vec4 field = texture2D(vapour, cloudUv);
        float sun = dot(field.rgb, weights);
        vec3 color = cool + lightRange * sun * sun + rimLight * (1. - field.a);
        gl_FragColor = vec4(color, field.a);
        #include <colorspace_fragment>
      }
    `
  }
  m.needsUpdate = true
}
