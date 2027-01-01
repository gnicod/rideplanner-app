import * as THREE from 'three'

// The world grid is 12.5 m across, so a trunk can fall between every
// vertex. Contact shade and light pools share one grid. The
// samples are snapped to the world, even after a turn or a sector change.
const SIZE = 256
const TEXEL = 0.75
const SPAN = SIZE * TEXEL
const STEP = 24
const BLOCK = 48
const PAD = 18
const key = (x: number, z: number) => x * 65536 + z
const homes = new Set([
  'casa',
  'casa-blue',
  'casa-red',
  'casa-tall',
  'casa_torre',
  'faro',
  'campanile',
  'castello',
  'stone-abbey',
  'stockeu-fermette',
  'redoute-keep',
  'huy-chapel',
  'koppenberg-hoeve',
  'kwaremont-cafe',
  'paterberg-mill',
  'bastide',
  'monastery',
  'chalet',
  'cottage',
  'house',
  'barn',
  'field-barn',
  'locanda',
  'comtois',
  'maison-vigneronne',
  'cabane-vigneronne',
  'maison-comtoise',
  'grande-saline',
  'hayloft',
  'dale-church',
  'beck-mill',
  'alpage-chapel',
  'aiguilles-refuge',
  'polar-cabin',
  'falu-house',
  'tile-house',
  'pagoda',
  'temple',
  'aegean-home',
  'blue-chapel',
  'cape-gable',
  'gompa-hall',
  'rio-sun',
  'rio-rose',
  'rio-lagoon',
  'rice-house',
  'ochre-house',
  'croft',
  'hacienda',
  'station-house',
  'adobe',
  'alpine-hut',
  'turf-home',
])
const stock = new Set(['sheep', 'montbeliarde', 'cow', 'highland-cow', 'reindeer', 'camel', 'llama', 'roe'])
const rock = new Set([
  'rock',
  'split-rock',
  'rock-shelf',
  'snow-drift',
  'flower-bush',
  'stonewall',
  'fell-wall',
  'stone-bank',
  'canopy',
  'boulder',
  'gneiss',
  'basalt',
  'ironstone',
  'garrigue',
  'gorse',
  'dwarf-pine',
])
export type GroundFoot = {
  x: number
  z: number
  a: number
  b: number
  cos: number
  sin: number
  strength: number
  square: boolean
  lantern: boolean
}

export function groundContacts(land: THREE.MeshLambertMaterial, { roadLighting = true } = {}) {
  const pixels = new Uint8Array(SIZE * SIZE)
  const map = new THREE.DataTexture(pixels, SIZE, SIZE, THREE.RedFormat)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.generateMipmaps = false
  map.needsUpdate = true
  // A matching texture carries light spilling out of windows. It uses
  // the existing footprint grid and only changes on a block refresh.
  const pools = new Uint8Array(SIZE * SIZE)
  const glow = new THREE.DataTexture(pools, SIZE, SIZE, THREE.RedFormat)
  glow.magFilter = glow.minFilter = THREE.LinearFilter
  glow.generateMipmaps = false
  const night = { value: 0 }
  const centre = new THREE.Vector2()
  const blocks = new Map<number, Set<GroundFoot>>()
  const owners = new Map<THREE.Mesh, GroundFoot[]>()
  // A tile loading at the horizon changes the spatial index, but
  // cannot affect either texture until the rider enters a new cell.
  const extent = SPAN / 2 + PAD
  const block = (x: number) => Math.floor(x / BLOCK)
  function changedCell(f: GroundFoot) {
    const x = block(f.x), z = block(f.z)
    if (!dirty && x >= block(centre.x - extent) && x <= block(centre.x + extent) &&
        z >= block(centre.y - extent) && z <= block(centre.y + extent)) dirty = true
    return key(x, z)
  }
  let dirty = true
  let paintLights = false

  // Use the terrain's local coordinates, like the matrices of the scenery
  // under the same root. Moving the world origin must not move the shade.
  const prev = land.onBeforeCompile
  const cache = land.customProgramCacheKey()
  land.onBeforeCompile = (sh, r) => {
    prev.call(land, sh, r)
    sh.uniforms.soilShade = { value: map }
    sh.uniforms.villageGlow = { value: glow }
    sh.uniforms.villageDusk = night
    sh.uniforms.soilCentre = { value: centre }
    sh.vertexShader =
      'uniform vec2 soilCentre; varying vec4 vSoil;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vSoil.zw = (modelMatrix * vec4(position,1.)).xz - cameraPosition.xz;
      vSoil.xy = (position.xz - soilCentre) / ${SPAN}.0;`,
      )
    sh.fragmentShader =
      'uniform sampler2D villageGlow, soilShade; uniform float villageDusk; varying vec4 vSoil;\n' +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      float foot = texture2D(soilShade, vSoil.xy + .5).r *
        (1. - smoothstep(1936., 4900., dot(vSoil.zw, vSoil.zw)));
      reflectedLight.indirectDiffuse *= 1. - vec3(.91,.83,.69) * foot;
      reflectedLight.directDiffuse *= 1. - vec3(.68,.62,.48) * foot;
      if (villageDusk > .001) {
        float pool = texture2D(villageGlow, vSoil.xy + .5).r * villageDusk *
          (1. - smoothstep(2304., 4900., dot(vSoil.zw, vSoil.zw)));
        reflectedLight.indirectDiffuse += vec3(1.14,.42,.134) * pool * (.32 + .68 * diffuseColor.rgb);
      }`,
      )
  }
  land.customProgramCacheKey = () => cache + '|ground-contact'

  function register(mesh: THREE.InstancedMesh, tree: boolean) {
    const lantern = mesh.name === 'lantern-post' || mesh.name === 'festival-lights'
    const square = homes.has(mesh.name) || lantern
    const grazing = stock.has(mesh.name)
    const verge = mesh.name === 'hedge' || mesh.name === 'shrub' || mesh.name === 'heath' ||
      mesh.name === 'wild-bank' || mesh.name === 'dry-bank'
    const fence = mesh.name === 'rail' || mesh.name === 'field-gate'
    const vine = mesh.name === 'savagnin'
    const person = mesh.geometry.userData.crowd === true
    const furniture = mesh.name === 'cafe-tables' || mesh.name === 'lamp' ||
      mesh.name === 'stall' || mesh.name === 'pot'
    if (!fence && !verge && !furniture && !person && !tree && !square && !grazing && !vine && !rock.has(mesh.name)) return
    const geo = mesh.geometry
    if (!geo.boundingBox) geo.computeBoundingBox()
    const { min, max } = geo.boundingBox!
    const width = (max.x - min.x) * 0.5,
      depth = (max.z - min.z) * 0.5
    const owned: GroundFoot[] = []
    const m = mesh.instanceMatrix.array
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const sx = Math.hypot(m[i], m[i + 2])
      const sz = Math.hypot(m[i + 8], m[i + 10])
      if (sx < 0.001 || sz < 0.001) continue
      const scale = furniture ? .89 : tree ? 1.19 : square ? 0.88 : 1.08
      const tail = fence ? .91 : verge ? .98 : furniture ? .43 : square ? 2.4 : grazing ? 0.49 : 0.76
      const foot = {
        x: m[i + 12],
        z: m[i + 14],
        a: person ? 0.78 * sx + 0.14 : Math.min(12, width * sx * scale + tail),
        b: person ? 0.66 * sz + 0.14 : Math.min(12, depth * sz * scale + tail),
        cos: m[i] / sx,
        sin: m[i + 2] / sx,
        lantern,
        strength: lantern ? 0 : fence ? 108 : verge ? 152 : furniture ? 174 : person ? 134 : vine ? 168 : square ? 138 : tree ? 116 : grazing ? 125 : 94,
        square,
      }
      owned.push(foot)
    }
    registerFeet(mesh, owned)
  }

  // A merged event mesh can carry several animals, lamps or market stalls.
  // Its owner leaves the field as a unit when the rider moves past it.
  function registerFeet(mesh: THREE.Mesh, owned: GroundFoot[]) {
    if (!owned.length) return
    for (const foot of owned) {
      const k = changedCell(foot)
      let bucket = blocks.get(k)
      if (!bucket) blocks.set(k, (bucket = new Set()))
      bucket.add(foot)
    }
    owners.set(mesh, owned)
  }

  function retire(mesh: THREE.Mesh) {
    const list = owners.get(mesh)
    if (!list) return
    for (const f of list) {
      const k = changedCell(f)
      const bucket = blocks.get(k)!
      bucket.delete(f)
      if (!bucket.size) blocks.delete(k)
    }
    owners.delete(mesh)
  }

  function paint(f: GroundFoot) {
    const x = (f.x - centre.x) / TEXEL + SIZE / 2 - 0.5
    const z = (f.z - centre.y) / TEXEL + SIZE / 2 - 0.5
    if (f.lantern && !paintLights) return
    const radius = (f.lantern ? 9 : f.square ? Math.hypot(f.a, f.b) + (paintLights ? 8 : 0) : Math.max(f.a, f.b)) / TEXEL
    const x0 = Math.max(0, Math.ceil(x - radius)),
      x1 = Math.min(SIZE - 1, x + radius)
    const z0 = Math.max(0, Math.ceil(z - radius)),
      z1 = Math.min(SIZE - 1, z + radius)
    const a = TEXEL / f.a,
      b = TEXEL / f.b
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const u = ((i - x) * f.cos + (j - z) * f.sin) * a
        const v = ((j - z) * f.cos - (i - x) * f.sin) * b
        const d = f.square ? Math.max(u * u, v * v) : u * u + v * v
        if (f.square && paintLights) {
          const wall = Math.max(0, Math.sqrt(d) - 0.98)
          const light = f.lantern
            ? 242 * Math.max(0, 1 - ((i - x) ** 2 + (j - z) ** 2) * (TEXEL / 9) ** 2) ** 3
            : 183 * Math.max(0, 1 - wall * 0.57) ** 2
          const index = j * SIZE + i
          pools[index] = Math.max(pools[index], light)
        }
        if (d >= 1) continue
        // Cap overlaps at the darkest footprint, including adjoining houses.
        const shade = f.strength * (f.square ? Math.min(1, (1 - d) * 1.65) : (1 - d) ** 2)
        const n = j * SIZE + i
        if (shade > pixels[n]) pixels[n] = shade
      }
    }
  }

  function update(x: number, z: number, elevation = 45) {
    night.value = 1 - THREE.MathUtils.smoothstep(elevation, -4, 7)
    const cx = Math.round(x / STEP) * STEP,
      cz = Math.round(z / STEP) * STEP
    // Daytime races only sample contact shade. The night ride's headlamp
    // also reads window pools, even if the sun is currently up.
    const lights = roadLighting || night.value > .001
    if (!dirty && cx === centre.x && cz === centre.y && lights === paintLights) return
    paintLights = lights
    centre.set(cx, cz)
    pixels.fill(0)
    if (paintLights) pools.fill(0)
    for (let i = block(cx - extent); i <= block(cx + extent); i++) {
      for (let j = block(cz - extent); j <= block(cz + extent); j++) {
        const bucket = blocks.get(key(i, j))
        if (bucket) for (const f of bucket) paint(f)
      }
    }
    map.needsUpdate = true
    if (paintLights) glow.needsUpdate = true
    dirty = false
  }
  return {
    register,
    registerFeet,
    retire,
    update,
    footprint: { texture: map, centre, span: SPAN },
    roadLight: { texture: glow, centre, span: SPAN },
    dispose() {
      blocks.clear()
      owners.clear()
      map.dispose()
      glow.dispose()
    },
  }
}
