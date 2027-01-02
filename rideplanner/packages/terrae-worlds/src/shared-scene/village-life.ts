import { glazeWindows } from './village-glass'
import { villageFinishes } from './village-finishes'
import { supporterFabric } from './supporter-fabric'
import { standMaterial } from './spectator'
import * as THREE from 'three'
import { WIND_UNIFORMS } from '@terrae/engine/scene-kit'
import type { Season } from '@terrae/engine/simulation'

// Local chimney caps in the Blender kit's exported Y-up coordinates.
const chimneys = new Map<string, [number, number, number]>([
  ['bastide', [3.84, 10.72, -.96]],
  ['aiguilles-refuge', [4.5, 10.36, -1.3]],
  ['beck-mill', [4, 12.17, 0]], ['chalet', [2, 8.2, -1]], ['cottage', [2.6, 7.76, -0.4]], ['locanda', [2.4, 8.76, -1.4]],
  ['casa', [2.9, 9.09, 2]], ['casa-blue', [2.9, 9.09, 2]], ['casa-red', [2.4, 9.09, 2]],
])

const POOLS = 12
const PUFFS = 9

/** One matrix per chimney, one point draw for the nearby roofs. The same
 * clock and wind drive the pasture, wisps and people in both landscape kits. */
export function villageLife(root: THREE.Group) {
  let finishes: THREE.DataTexture | undefined
  let fabric: THREE.DataTexture | undefined
  const hour = { value: 0 }
  const clock = { value: 0 }
  const motion = { value: 0 }
  const rider = { value: new THREE.Vector2() }
  const roof = new Map<THREE.InstancedMesh, THREE.Vector3[]>()
  const positions = new THREE.BufferAttribute(new Float32Array(POOLS * PUFFS * 3), 3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(
    Array.from({ length: POOLS * PUFFS }, (_, i) => (i % PUFFS) / PUFFS), 1))
  const smoke = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { seconds: clock, breeze: WIND_UNIFORMS.windDir, force: WIND_UNIFORMS.windK, twilight: hour },
    vertexShader: `
      attribute float phase;
      uniform float seconds, force, twilight;
      uniform vec2 breeze;
      varying float mist;
      void main() {
        float a = fract(phase + dot(position.xz, vec2(.003,.007)) + seconds * .146);
        vec3 p = position;
        p.y += .24 + 6.7 * a;
        p.xz += breeze * a * a * (2.1 + force * 4.8)
          + vec2(sin(a * 11. + position.x), cos(a * 7. + position.z)) * a * .53;
        vec4 v = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * v;
        gl_PointSize = clamp((.65 + a * 4.) * 730. / max(1.,-v.z), 1., 90.);
        mist = (.25 + .16 * twilight) * smoothstep(0., .12, a) * (1.-smoothstep(.15,1.,a))
          * (1. - smoothstep(130.,220.,-v.z));
      }`,
    fragmentShader: `
      varying float mist;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float falloff = max(0., 1. - dot(p,p)*4.);
        gl_FragColor = vec4(.66,.65,.64,mist*falloff*falloff);
        #include <colorspace_fragment>
      }`,
  })
  const plumes = new THREE.Points(geometry, smoke)
  plumes.visible = false
  plumes.frustumCulled = false
  plumes.userData.lookSkip = true
  plumes.name = 'Chimneys'
  root.add(plumes)
  const materials = new Map<string, THREE.MeshLambertMaterial>()
  let refresh = 0
  let lastX = Infinity
  let lastZ = Infinity
  let lastSeason: Season | undefined

  // Keep the original material patches, including seasonal snow and cloud
  // shadows. A separate program only touches models with Blender groups.
  function material(name: string, base: THREE.MeshLambertMaterial, glazed = false) {
    if (name === 'cheering' || name === 'clapping') {
      const key = base.uuid + name
      if (!materials.has(key)) {
        fabric ??= supporterFabric()
        materials.set(key, standMaterial(base, name === 'clapping', clock, motion, rider, fabric))
      }
      return materials.get(key)!
    }
    const kind = name === 'roe' || name === 'fawn' ? 'deer' : name === 'cow' || name === 'montbeliarde' ? 'cow' : name === 'fan' || name === 'walker' || name === 'sheep' ? name : 'window'
    const variant = glazed ? 'glazed-finish' : kind
    const key = base.uuid + variant
    const old = materials.get(key)
    if (old) return old
    if (glazed) finishes ??= villageFinishes()
    const mat = base.clone()
    if (glazed && kind === 'window') mat.userData.fixedFacade = true
    // These materials keep all non-negative aPart vertices in model space.
    if (kind === 'fan' || kind === 'walker') mat.userData.rigidParts = true
    const compile = base.onBeforeCompile
    const baseKey = base.customProgramCacheKey()
    mat.customProgramCacheKey = () => baseKey + '|life-' + variant
    mat.onBeforeCompile = (sh, renderer) => {
      compile.call(base, sh, renderer)
      Object.assign(sh.uniforms, { villageHour: hour, villageTime: clock, villageMotion: motion })
      const joint = kind === 'window' ? `
        // Window fade is identically zero until the first room can
        // light up. Plaster and timber never need the flicker calculation.
        vLamp = vec3(0.);
        if (villageHour > .10 && aPart >= .5) {
          float bay = fract(sin(dot(instanceMatrix[3].xz, vec2(.037,.117)) + aPart*4.92)*386.48);
          float lamp = step(90.,aPart);
          float fade = smoothstep(.10 + bay*.68, .36 + bay*.61, villageHour);
          vec3 paper = vec3(2.35,.32 + bay*.13,.045) * (1. + villageMotion*.06*sin(bay*6.28 + villageTime*1.35));
          vLamp = mix(vec3(1.45,.54 + bay*.18,.12 + bay*.09),paper,step(100.5,aPart)) * fade * step(.5,aPart)
            * mix(step(.21,bay),1.,lamp);
        }
      ` : `
        float phase = dot(instanceMatrix[3].xz, vec2(.691,.123));
        float t = villageTime + phase;
        float nearK = villageMotion * (1. - smoothstep(65.,125.,distance(cameraPosition, (modelMatrix*instanceMatrix[3]).xyz)));
        ${kind === 'fan' ? `
          // Anchor appearance to the roadside, so a change of batch or a
          // replay never swaps a spectator's outfit.
          float shade = fract(phase * 2.317);
          if (abs(aPart) == 2.) {
            vColor.rgb *= mix(vec3(.32,.23,.26), vec3(1.48,1.76,1.89), smoothstep(-.1,1.2,shade));
          } else if (aPart == 3.) {
            float cap = fract(phase * 1.113);
            if (cap < .2) vColor.rgb = vec3(.022,.048,.118);
            else if (cap < .48) vColor.rgb = vec3(.99,.92,.78);
          }
        ` : ''}
        if (${kind === 'fan' ? '' : 'nearK > 0. && '}aPart < -.5) {
          ${kind === 'fan' ? `
            // Each shoulder has its own resting angle. Alternate a fist
            // in the air with a low arm or a hand reaching over the rail.
            float arm = sign(position.x);
            float pose = fract(phase * .327 + arm * .241);
            float wave = .32 * nearK * sin(t * 5.1 + arm * .8);
            float lift = -.32 + .39 * sin(phase + arm) + .36 * step(.84,pose);
            transformed.xy = turnPart(position.xy,vec2(.17*arm,1.25),arm*lift + wave);
            transformed.yz = turnPart(transformed.yz,vec2(1.25,0.),step(.69,pose)*(1.23 + 1.53*step(.79,pose)));
          ` : kind === 'deer' ? `
            vec3 eye = cameraPosition - (modelMatrix*instanceMatrix[3]).xyz;
            float rangeM = length(eye);
            float graze = smoothstep(-.2,.65,sin(t*.54)) * smoothstep(13.,36.,rangeM);
            transformed.xy = turnPart(position.xy,vec2(.37,.82),nearK * (-1.84 * graze + .035*sin(t*3.2)));
            vec3 side = (modelMatrix * instanceMatrix)[2].xyz;
            float turn = dot(eye, side) / max(rangeM * length(side), .1);
            transformed.xz = turnPart(transformed.xz,vec2(.37,0.),(1.-smoothstep(13.,36.,rangeM)) * (.37 * turn + .047 * sin(t*4.7)));
          ` : kind === 'walker' ? `
            if (aPart < -2.5) {
              float angle = nearK * (.1 + .3 * smoothstep(.5,.96,sin(t*.9))) * sign(position.x);
              transformed.yz = turnPart(position.yz, vec2(1.44,0.),angle);
            } else {
              transformed.xz = turnPart(position.xz,vec2(0.),nearK * .45 * sin(t*.63));
            }
          ` : `
            if (aPart < -1.5) {
              transformed.yz = turnPart(position.yz,vec2(1.28,0.),nearK * .32 * sin(t*2.7));
            } else {
              float graze = smoothstep(.04,.90,sin(t*.57));
              float angle = nearK * (${kind === 'cow' ? '.87 * graze' : '-1.02 * graze'} + .035*sin(t*4.));
              transformed.xy = turnPart(position.xy, ${kind === 'cow' ? 'vec2(.70,1.12)' : 'vec2(.42,.79)'}, angle);
            }
          `}
        }
      `
      sh.vertexShader = `
        attribute float aPart;
        uniform float villageTime, villageMotion, villageHour;
        varying vec3 vLamp;
        vec2 turnPart(vec2 p, vec2 o, float a) {
          float c = cos(a), s = sin(a);
          return o + mat2(c,s,-s,c)*(p-o);
        }
      ` + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + joint)
      if (kind === 'window') {
        sh.fragmentShader = 'varying vec3 vLamp;\n' + sh.fragmentShader
        if (glazed && finishes) glazeWindows(sh, finishes)
        else sh.fragmentShader = sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLamp;',
        )
      }
    }
    materials.set(key, mat)
    return mat
  }

  return {
    material,
    register(name: string, mesh: THREE.InstancedMesh) {
      const cap = chimneys.get(name)
      if (!cap) return
      const matrix = new THREE.Matrix4()
      const points: THREE.Vector3[] = []
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        points.push(new THREE.Vector3(...cap).applyMatrix4(matrix))
      }
      roof.set(mesh, points)
      refresh = 0
    },
    retire(mesh: THREE.InstancedMesh) {
      if (roof.delete(mesh)) refresh = 0
    },
    update(x: number, z: number, dt: number, season: Season, elevation: number) {
      hour.value = 1 - THREE.MathUtils.smoothstep(elevation, 3, 14)
      rider.value.set(x, z)
      motion.value = dt > 0 ? 1 : 0
      clock.value += dt
      if (dt <= 0 || season === 'summer') {
        plumes.visible = false
        refresh = 0
        return
      }
      refresh -= dt
      if (refresh > 0 && lastSeason === season && Math.hypot(x - lastX, z - lastZ) < 20) return
      lastX = x
      lastZ = z
      lastSeason = season
      refresh = 0.75
      const nearby: THREE.Vector3[] = []
      const distance = (p: THREE.Vector3) => (p.x - x) ** 2 + (p.z - z) ** 2
      for (const [mesh, points] of roof) {
        if (!mesh.visible || !mesh.parent?.visible) continue
        for (const p of points) {
          if (distance(p) > 220 * 220) continue
          const seed = Math.abs(Math.sin(p.x * 17 + p.z))
          if (seed < (season === 'winter' ? .4 : .78)) nearby.push(p)
        }
      }
      nearby.sort((a, b) => distance(a) - distance(b))
      const n = Math.min(nearby.length, POOLS)
      for (let i = 0; i < n; i++) for (let j = 0; j < PUFFS; j++) {
        const p = nearby[i]
        positions.setXYZ(i * PUFFS + j, p.x, p.y, p.z)
      }
      geometry.setDrawRange(0, n * PUFFS)
      positions.needsUpdate = true
      plumes.visible = n > 0
    },
    dispose() {
      root.remove(plumes)
      geometry.dispose()
      smoke.dispose()
      finishes?.dispose()
      fabric?.dispose()
      for (const mat of materials.values()) mat.dispose()
      roof.clear()
    },
  }
}
