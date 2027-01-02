import * as THREE from 'three'

// Blender assigns one group to each pane. Work in the plane of the widest
// horizontal axis, including windows on the narrow ends of the building.
// Each corner costs two bytes. Sills, lamps and walls keep their materials.
export function markWindows(g: THREE.BufferGeometry) {
  const part = g.getAttribute('aPart')
  if (!part) return
  const p = g.getAttribute('position')
  const bounds: THREE.Box3[] = []
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    const id = part.getX(i)
    if (id > 0 && id < 90) (bounds[id] ??= new THREE.Box3()).expandByPoint(v.fromBufferAttribute(p, i))
  }
  if (!bounds.length) return
  const uv = new THREE.Uint8BufferAttribute(new Uint8Array(2 * p.count), 2, true)
  for (let i = 0; i < p.count; i++) {
    const box = bounds[part.getX(i)]
    if (!box) continue
    const { min, max } = box
    const dx = max.x - min.x, dz = max.z - min.z
    const u = dx > dz ? p.getX(i) - min.x : p.getZ(i) - min.z
    uv.setXY(i, u / Math.max(dx, dz, 0.001), (p.getY(i) - min.y) / Math.max(max.y - min.y, 0.001))
  }
  g.setAttribute('aPane', uv)
}

// One existing opaque pass. Reflected light shifts with the eye. The
// window frame stays fixed and the room lamp only shines through glass.
export function glazeWindows(shader: THREE.WebGLProgramParametersWithUniforms, finishes: THREE.DataTexture) {
  shader.uniforms.villageFinish = { value: finishes }
  const varying = 'varying vec4 vPane;\n'
  shader.vertexShader = varying + 'attribute vec2 aPane;\n' + shader.vertexShader.replace(
    '#include <project_vertex>',
    `
      float room = fract(dot(instanceMatrix[3].xz, vec2(.037,.117)) + aPart*.619);
      vPane = vec4(aPane, aPart > .5 && aPart < 90. ? room : -1., 0.);
      if (aPart == 0. && aPane.x > 0.) {
        // The long axis follows the eaves. Use the actual pitch for the
        // other axis so tiles have the same size on either side of a roof.
        vec3 along = normalize(vec3(normal.z, 0., -normal.x));
        vec3 slope = cross(normal, along);
        vec2 face = vec2(dot(position, along), dot(position, slope));
        float surface = floor(255. * aPane.x + .5);
        // Slate is laid in smaller, flatter courses than masonry.
        if (surface == 5.) {
          surface = 1.;
          face *= vec2(2.15, 1.65);
        }
        vPane.xyz = vec3(face * .205 + fract(instanceMatrix[3].xz * vec2(.37,.23)), -1. - surface);
      }
      #include <project_vertex>
      if (vPane.z >= 0.) {
        // Positive pane U follows local X on the front and Z on the
        // gable. Interpolate the eye ray along that axis in view space.
        vec4 side = abs(normal.z) > abs(normal.x) ? instanceMatrix[0] : instanceMatrix[2];
        vPane.w = dot(mvPosition.xyz, normalize((modelViewMatrix * side).xyz));
      }`,
  )
  shader.fragmentShader = varying + 'uniform float villageHour; uniform sampler2D villageFinish;\n' + shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `
      #include <emissivemap_fragment>
      vec4 finishes = texture2D(villageFinish, vPane.xy);
      float patina = .5;
      if (vPane.z < -1.5) {
        patina = vPane.z > -2.5 ? finishes.r : vPane.z > -3.5 ? finishes.g :
          vPane.z > -4.5 ? finishes.b : finishes.a;
        diffuseColor.rgb *= 1. + (patina - .5) * vec3(1.09,1.22,1.29);
      }
      vec3 roomLight = vLamp;
      vec2 spread = max(fwidth(vPane.xy), vec2(.002));
      if (vPane.z >= 0.) {
        vec2 uv = vPane.xy;
        vec2 margin = min(uv, 1.-uv);
        vec2 bars = abs(uv - vec2(.5,.63));
        vec2 frame = smoothstep(-spread*.52, spread*.52,
          min(margin - vec2(.052,.044), bars - vec2(.021,.017)));
        float focus = 1.-smoothstep(.078,.32,max(spread.x,spread.y));
        float rail = (1.-frame.x*frame.y)*focus;
        float invRange = inversesqrt(max(dot(vViewPosition,vViewPosition), .0001));
        float glance = abs(dot(normal,vViewPosition)) * invRange;
        // The curtains sit behind the fixed frame. Limit their apparent
        // travel at grazing angles and fade fine detail with the rails.
        float depth = .11 * vPane.w * invRange / max(.45, glance);
        float edge = abs(uv.x + depth - .5);
        float hem = .19 + .28 * vPane.z + .16 * uv.y * (1.-uv.y);
        float cloth = smoothstep(hem-spread.x, hem+spread.x, edge) * focus;
        float folds = 1. - smoothstep(.015,.055,abs(edge-hem-.055));
        float glint = uv.x - uv.y*.48 + glance*.58;
        float shine = (1.-smoothstep(.052,.11,abs(glint-.46)))*focus;
        float blind = smoothstep(.72+.2*vPane.z,.81+.2*vPane.z,uv.y);
        // Reuse the horizontal courses from the timber channel as slats.
        float linen = cloth * (.64 + .36 * folds) * (1.-blind);
        float shade = blind * focus * (.5 + finishes.g);
        float sky = (.14+.86*uv.y)*(.74+.56*vPane.z) + shine*.36;
        vec3 reflection = mix(vec3(.085,.18,.23),vec3(.17,.3,.39),1.-glance);
        vec3 casing = mix(vec3(.21,.105,.054),vec3(.71,.61,.41),step(.28,vPane.z));
        vec3 fabric = vec3(.34,.26,.17) * linen + vec3(.19,.16,.12) * shade;
        diffuseColor.rgb = mix(diffuseColor.rgb + fabric, casing, rail);
        roomLight *= (.37+.48*uv.y)*(.74+.26*vPane.z)*(1.-blind*.65)*(1.-linen*.55);
        roomLight = (roomLight + reflection*sky*(1.-villageHour*.89))*(1.-rail);
      }
      totalEmissiveRadiance += roomLight;`,
  )
  // Keep the broad wash. Reuse the relief sample instead of looking up
  // a second horizontal terrain pattern that streaks down vertical walls.
  shader.fragmentShader = shader.fragmentShader.replaceAll(
    'vec4 txT1 = texture2D(uTexTerrain, vFxW.xz * 0.19 + vec2(0.37, 0.71));',
    'vec4 txT1 = vec4(patina);',
  )
}
