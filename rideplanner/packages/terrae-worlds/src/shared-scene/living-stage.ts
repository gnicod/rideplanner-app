import { stageTree } from './tree-models'
import * as THREE from 'three'
import { WATER_SKY, type waterReflection } from './water-reflection'
import livingModels from './living-models.json'
import buildings from './signature-models.json'
import type { Season } from '@terrae/engine/simulation'
import type { GroundFoot } from './ground-contacts'
import { offshore, programmes, type LivingSite } from '../shared/open-world/living-worlds'
import type { CompiledWorld } from '../shared/open-world/world-map'
import { districtWaterAt } from '../shared/open-world/worlds/districts'

const models = { ...livingModels, ...buildings }

// The same pavilion, ferry or tree can occur at many sites. Resolve
// Blender colour seams and lamp membership once per model. Keep the
// order of first use so every local triangle still has the same indices.
type ModelName = keyof typeof models
const shapes = new Map<ModelName, ReturnType<typeof compileShape>>()

function compileShape(name: ModelName) {
  const source = models[name]
  const tree = stageTree(name)
  const { p, f, c } = tree ?? source
  const inks = c.map(hex => new THREE.Color('#' + hex))
  const mapped = new Map<number, number>()
  const corners: number[] = []
  const indices = new Uint32Array(f.length / 4 * 3)
  for (let i = 0, out = 0; i < f.length; i += 4) {
    const col = f[i + 3], ink = inks[col]
    for (let j = 0; j < 3; j++) {
      const point = f[i + j], key = point * c.length + col
      let index = mapped.get(key)
      if (index === undefined) {
        index = mapped.size
        mapped.set(key, index)
        const lamp = 'parts' in source && source.parts.some(part => point >= Number(part[1]) && point < Number(part[2]))
        const at = point * 3
        corners.push(p[at], p[at + 1], p[at + 2],
          ink.r * (tree?.tint[at] ?? 1), ink.g * (tree?.tint[at + 1] ?? 1), ink.b * (tree?.tint[at + 2] ?? 1),
          lamp ? 1 : 0,
          tree?.stroke[at] ? tree.leaf : 0, tree?.stroke[at + 1] ?? 0, tree?.stroke[at + 2] ?? 0)
      }
      indices[out++] = index
    }
  }
  return { corners, indices }
}

type StageLeaves = { needles: THREE.Texture; broadleaf: THREE.Texture }

export type Vec = [number, number, number]
export const ink = '#292638',
  gold = '#ffbd36',
  cream = '#fff2ce',
  wood = '#834629',
  red = '#d83228'
export const both = [-1, 1]
export const turn = Math.PI * 2

// One indexed mesh per visible scene and one shared material for lights and moving
// parts. All motion is in the local road frame. No skeletons or per-frame CPU uploads.
export function livingMaterial(reflection?: ReturnType<typeof waterReflection>['uniforms'], leaves?: StageLeaves) {
  const clock = { value: 0 }
  const dark = { value: 0 }
  const plays = { value: new THREE.Vector4() }
  const proximity = { value: new THREE.Vector4() }
  const boat = { value: new THREE.Vector3() }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.playheads = plays
    shader.uniforms.roadside = proximity
    shader.uniforms.boatShift = boat
    if (reflection) Object.assign(shader.uniforms, reflection)
    if (leaves) {
      shader.uniforms.needles = { value: leaves.needles }
      shader.uniforms.broadleaf = { value: leaves.broadleaf }
    }
    shader.uniforms.livingClock = clock
    shader.uniforms.livingDark = dark
    shader.vertexShader =
      `
      uniform float livingClock;
      uniform vec4 playheads, roadside;
      uniform vec3 boatShift;
      attribute float cue;
      attribute vec4 excursion, action;
      varying float radiance;
      varying vec3 waterFrame;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      float age = playheads[int(cue)];
      float closeBy = roadside[int(cue)];
      float show = smoothstep(0.,6.,age)*(1.-smoothstep(27.,38.,age));
      float cycle = excursion.w*(age + .12*livingClock) + action.x;
      float wave = sin(cycle);
      radiance = action.y;
      waterFrame = vec3(position.xz,action.z==18.?action.w:0.);
      // Negative modes carry paint on a stationary branch. The other
      // modes keep their excursion, including the moving water surface.
      vec3 transformed = position;
      if (action.z < 0.) waterFrame = vec3(excursion.xy, action.z);
      else transformed += excursion.xyz * wave;
      if(action.z == 1.) {
        // Looping spray, steam and petals
        float t = fract(cycle);
        transformed = position + excursion.xyz * t;
        transformed.y += action.w * 4.*t*(1.-t);
      } else if(action.z == 2.) {
        // Elliptical paths for kites, dust and gliders.
        transformed.z += action.w*cos(cycle);
      } else if(action.z == 3.) {
        // Radial burst, coasting to a stop and falling under gravity
        float t = fract(cycle);
        transformed = position + excursion.xyz*(2.-t)*t;
        transformed.y -= action.w*t*t;
        radiance *= 1.-smoothstep(.54,1.,t);
      } else if(action.z == 4.) {
        // As the rider reaches the bend the flock lifts away in waves.
        // Use the site's origin in the same frame as the chase camera.
        float lift = smoothstep(1.,9.+2.*cos(action.x),age) * (1.-smoothstep(29.,41.,age));
        transformed.z += action.w*cos(cycle);
        transformed.y += lift*(8.+4.*cos(action.x));
      } else if (action.z == 5.) {
        transformed.y = position.y + excursion.y*(1.-wave*wave);
      } else if (action.z == 6.) {
        // Cross the viaduct once per approach, with time spent in the cutting.
        transformed.z = position.z + excursion.z*(2.*smoothstep(0.,31.,age)-1.);
      } else if (action.z == 7.) {
        float leap = max(0.,sin(age*.59-.82));
        transformed.y = position.y + excursion.y * (show*leap*leap*1.65-.67);
      } else if (action.z == 8.) {
        float ascent = smoothstep(action.w,action.w+19.,age);
        transformed.y += ascent*19.;
        transformed.x += ascent*9.;
        radiance *= .3+.7*show;
      } else if (action.z == 9.) {
        float stepAngle = wave*.5;
        vec2 joint = position.xy - excursion.xy;
        transformed.xy = excursion.xy + mat2(cos(stepAngle),sin(stepAngle),-sin(stepAngle),cos(stepAngle))*joint;
        transformed.y += .068*(1.-cos(2.*cycle));
      } else if (action.z == 10.) {
        transformed.y = position.y + .068*(1.-cos(2.*cycle));
      } else if (action.z == 11.) {
        transformed.y += .08 * sin(cycle+position.x*2.7+position.z);
        radiance *= .74+.26*wave;
      } else if (action.z == 12.) {
        float progress = fract(cycle);
        transformed = position + excursion.xyz * progress;
        transformed.y += action.w*4.*progress*(1.-progress);
        radiance *= show;
      } else if (action.z == 13.) {
        // Rotate a waving arm and hand rigidly about the shoulder.
        float a = closeBy * (1.98 + .47 * sin(livingClock * 7. + action.x));
        vec2 v = position.xy - excursion.xy;
        transformed = position;
        transformed.xy = excursion.xy + mat2(cos(a),sin(a),-sin(a),cos(a))*v;
      } else if (action.z == 14.) {
        transformed += boatShift;
      } else if (action.z == 15.) {
        // A flock flushes from the verge, one bird at a time.
        float fly = smoothstep(action.x,action.x+.68,closeBy);
        transformed = position + excursion.xyz*fly;
        transformed.y += fly*.34*wave;
      } else if (action.z == 16.) {
        radiance *= .14+.86*smoothstep(action.x,action.x+.25,closeBy);
      } else if (action.z == 17.) {
        // A pulse of incandescent ejecta, followed by falling cinders.
        float f = fract(cycle);
        transformed = position + vec3(excursion.x*f,excursion.y*4.*f*(1.-f),excursion.z*f);
        radiance *= 1.-smoothstep(.5,1.,f);
      }
    `,
      )
    shader.fragmentShader =
      (reflection ? WATER_SKY : '') +
      (leaves ? 'uniform sampler2D needles, broadleaf;\n' : '') +
      'uniform float livingDark, livingClock; varying float radiance; varying vec3 waterFrame;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        // Match the painted worlds: a face away from the sun keeps its own colour
        // instead of falling to the blue of the sky.
        const vec3 LUMA = vec3(.2126,.7152,.0722);
        float lit = dot(outgoingLight,LUMA)/max(dot(diffuseColor.rgb,LUMA),.012);
        float lee = (1.-smoothstep(.34,.8,lit))*(1.-livingDark)*step(waterFrame.z,.5);
        // Faces that look up catch more sky, so shaded forms keep their volume.
        float skyward = .5+.5*dot(normal,normalize((viewMatrix*vec4(.35,.9,.25,0.)).xyz));
        outgoingLight = mix(outgoingLight,diffuseColor.rgb*(max(lit,.2+.42*skyward)*vec3(.98,1.,1.07)),lee*.8);
        outgoingLight += diffuseColor.rgb * (radiance*(.3 + livingDark*1.65) + livingDark*.085);
        ${leaves ? `
        if (waterFrame.z < -.5) {
          vec4 dab = waterFrame.z < -1.5 ? texture2D(broadleaf, waterFrame.xy) : texture2D(needles, waterFrame.xy);
          float pad = smoothstep(.26, .77, dab.a);
          outgoingLight *= mix(vec3(.32,.54,.79), vec3(2.07,1.68,1.14), pad);
          outgoingLight *= .88 + .12 * dab.r + .12 * dab.g;
        }
        ` : ''}
        if(waterFrame.z>.5) {
          vec2 uv=waterFrame.xy;
          float ice=step(1.5,waterFrame.z);
          float drift=livingClock*(1.-ice);
          float ripple=sin(uv.x*2.7+uv.y*.6+drift+sin(uv.y*1.6+drift*.7));
          float glint=sin(5.*uv.x+ripple+drift*1.46);
          float sheen=smoothstep(.82,.99,glint)*smoothstep(.15,.95,ripple);
          outgoingLight*=.86+.13*ripple;
          outgoingLight+=vec3(.16,.29,.32)*sheen;
          if(waterFrame.z<1.5){
            // Distort a second crossing ripple by the first. The highlights
            // collect where the pool focuses the light from the roof.
            float criss = sin(dot(uv,vec2(.86,1.52))-.84*drift+.53*glint);
            float focus = 1.-smoothstep(.0,.21,abs(criss+ripple*.91));
            outgoingLight += vec3(.08,.38,.28)*focus*(.54+.34*glint)*(1.-.84*livingDark);
          }
          ${reflection ? `
          vec3 viewWater = normalize(vViewPosition) * mat3(viewMatrix);
          if(waterFrame.z>1.5){
            vec3 ray = vec3(-viewWater.x,abs(viewWater.y),-viewWater.z);
            vec3 sky = ridgeLight(mix(vec3(.46,.77,.94),vec3(.035,.089,.2),livingDark),ray,ripple);
            outgoingLight=mix(outgoingLight,sky,.58*pow(max(0.,1.-ray.y),2.));
          }
          ` : ''}
          if(ice>.5){
            float arc=sin(.22*uv.y+sin(.18*uv.x+.14*livingClock)+.08*ripple);
            vec3 aurora=mix(vec3(.037,.41,.31),vec3(.16,.07,.45),.5+.5*arc);
            outgoingLight+=aurora*livingDark*pow(1.-abs(arc),2.);
          }
        }
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => (reflection ? 'living-worlds-water-4' : 'living-worlds-4') + (leaves ? '|canopy' : '')
  return { material, clock, dark, plays, proximity, boat }
}

// Local X follows the road, Z points to the chosen verge. Try the more level
// bank first. Sample the actual triangles, including raised lakes and stream beds.
const ROOTED = new Set<string>(['fig', 'judas', 'cedar', 'spruce-snow'])

export class Stage {
  readonly feet: GroundFoot[] = []
  readonly site: LivingSite
  season: Season = 'summer'
  readonly a: string
  readonly b: string
  readonly big: boolean
  readonly angle: number
  readonly w: CompiledWorld
  readonly surface: (x: number, z: number) => number
  private readonly dx: number
  private readonly dz: number
  private readonly pos: number[] = []
  private readonly colors: number[] = []
  private readonly indices: number[] = []
  private readonly excursion: number[] = []
  private readonly action: number[] = []
  private readonly palette = new Map<string, THREE.Color>()
  private move: number[] = []
  glow = 0

  constructor(site: LivingSite, w: CompiledWorld, H: (x: number, z: number) => number) {
    this.site = site
    this.w = w
    this.surface = H
    this.big = site.scale === 'festival' || site.scale === 'rare'
    this.a = programmes[site.region][4]
    this.b = programmes[site.region][5]
    const score = (side: number) => {
      let sum = 0
      for (const u of [-7, 0, 7]) {
        const x = site.x + site.dx * u - site.dz * side * 7.6
        const z = site.z + site.dz * u + site.dx * side * 7.6
        const y = H(x, z)
        sum += Math.abs(y - site.y) + (y < districtWaterAt(w.def, x, z) + 0.1 || w.roadNear(x, z).d < 6 ? 100 : 0)
      }
      return sum
    }
    const sign = score(-1) < score(1) ? -1 : 1
    this.dx = sign * site.dx
    this.dz = sign * site.dz
    this.angle = Math.atan2(-this.dz, this.dx)
    this.motion()
  }

  local(x: number, z: number) {
    const dx = x - this.site.x,
      dz = z - this.site.z
    return { u: dx * this.dx + dz * this.dz, v: dz * this.dx - dx * this.dz }
  }

  point(u: number, v: number) {
    return { x: this.site.x + this.dx * u - this.dz * v, z: this.site.z + this.dz * u + this.dx * v }
  }

  // A float facing straight across the road is nearly edge-on for the
  // whole approach. Angle its front toward oncoming riders, keeping the
  // outer decoration outside the lane even on the opposite bank.
  angleDisplay(from: number, centre: number, depth: number, scale: number) {
    const sign = this.site.dx * this.dx + this.site.dz * this.dz > 0 ? 1 : -1
    const c = 0.48
    const s = sign * Math.sqrt(1 - c * c)
    for (let i = from; i < this.pos.length; i += 3) {
      const x = this.pos[i]
      const z = this.pos[i + 2] - centre
      this.pos[i] = scale * (x * c + z * s)
      this.pos[i + 2] = depth + scale * (z * c - x * s)
    }
  }

  get cursor() {
    return this.pos.length
  }

  footprint(u: number, v: number, size: number, lantern = false) {
    this.feet.push({
      ...this.point(u, v),
      a: size * 1.23,
      b: size,
      cos: this.dx,
      sin: this.dz,
      strength: lantern ? 0 : 136,
      square: lantern,
      lantern,
    })
  }

  ground(u: number, v: number) {
    const { x, z } = this.point(u, v)
    return this.surface(x, z) - this.site.y
  }

  // Check other roads too, e.g. a second arm of a hairpin.
  land(u: number, v: number, r = 1) {
    const { x, z } = this.point(u, v)
    const near = this.w.roadNear(x, z)
    const y = this.surface(x, z)
    if (
      near.d < (this.w.roads.get(near.id)?.def.half ?? 3.6) + r + 0.65 ||
      y < districtWaterAt(this.w.def, x, z) + 0.14 ||
      Math.abs(y - this.site.y) > 3.6 ||
      Math.abs(this.ground(u - r, v) - this.ground(u + r, v)) > r * 0.49
    )
      return null
    return y - this.site.y
  }

  water(radius: number) {
    const spot = offshore(this.site, this.surface, radius, 410, this.w.def.waterLevel ?? 0)
    if (!spot) return null
    const x = spot.x - this.site.x,
      z = spot.z - this.site.z
    return { u: x * this.dx + z * this.dz, v: z * this.dx - x * this.dz, y: spot.y }
  }

  // Modes 0–5 are sway, looping drift, orbit, burst, takeoff and ball arc.
  motion(x = 0, y = 0, z = 0, speed = 0, phase = 0, mode = 0, extra = 0) {
    this.move = [x, y, z, speed, phase, 0, mode, extra]
  }

  private vertex(x: number, y: number, z: number, col: string) {
    let c = this.palette.get(col)
    if (!c) this.palette.set(col, (c = new THREE.Color(col)))
    this.pos.push(x, y, z)
    this.colors.push(c.r, c.g, c.b)
    const m = this.move
    this.excursion.push(m[0], m[1], m[2], m[3])
    this.action.push(m[4], this.glow, m[6], m[7])
  }

  /** How much of the ground is ice or moraine, where nothing grows. */
  bare?: (x: number, z: number) => number
  // Bake each Blender part into the same local indexed draw. Keep the
  // material boundaries and emissive panes, reusing vertices of one colour.
  model(name: ModelName, x: number, y: number, z: number, scale = 1, yaw = 0) {
    if (this.bare && ROOTED.has(name)) {
      const p = this.point(x, z)
      if (this.bare(p.x, p.z) > 0.3) return
    }
    let shape = shapes.get(name)
    if (!shape) shapes.set(name, (shape = compileShape(name)))
    const { corners, indices } = shape
    const cs = Math.cos(yaw) * scale, sn = Math.sin(yaw) * scale
    const base = this.pos.length / 3
    const m = this.move
    const still = m[6] === 0 && !m[0] && !m[1] && !m[2]
    for (let i = 0; i < corners.length; i += 10) {
      const px = corners[i], pz = corners[i + 2]
      this.pos.push(x + cs * px + sn * pz, y + scale * corners[i + 1], z - sn * px + cs * pz)
      this.colors.push(corners[i + 3], corners[i + 4], corners[i + 5])
      const leaf = still && corners[i + 7]
      if (leaf) this.excursion.push(corners[i + 8], corners[i + 9], 0, 0)
      else this.excursion.push(m[0], m[1], m[2], m[3])
      this.action.push(m[4], corners[i + 6] ? 1.15 : this.glow, leaf || m[6], m[7])
    }
    for (let i = 0; i < indices.length; i++) this.indices.push(base + indices[i])
  }

  tri(a: Vec, b: Vec, c: Vec, col: string) {
    const i = this.pos.length / 3
    for (const p of [a, b, c]) this.vertex(...p, col)
    this.indices.push(i, i + 1, i + 2)
  }

  // An oriented box with its long axis between two points.
  bar(a: Vec, b: Vec, width: number, col: string, depth = width) {
    const i = this.pos.length / 3
    const x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2]
    const h = Math.hypot(x, z),
      l = Math.hypot(h, y) || 1
    const dx = h ? x / h : 1,
      dz = h ? z / h : 0
    for (const p of [a, b])
      for (const s of both)
        for (const t of both) {
          const w = width * 0.5 * s,
            d = depth * 0.5 * t
          this.vertex(p[0] - dz * w - ((dx * y) / l) * d, p[1] + (h / l) * d, p[2] + dx * w - ((dz * y) / l) * d, col)
        }
    for (const k of BOX) this.indices.push(i + k)
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: string) {
    this.bar([x - sx * 0.5, y, z], [x + sx * 0.5, y, z], sz, col, sy)
  }

  // Horizontal rings with independent radii, for roofs, canopies and turned shapes.
  rings(x: number, y: number, z: number, profile: [number, number][], col: string, n = 8, aspect = 1) {
    let base = this.pos.length / 3
    for (let j = 0; j < profile.length; j++) {
      const [dy, r] = profile[j]
      for (let k = 0; k < n; k++) {
        const a = (k * turn) / n
        this.vertex(x + Math.cos(a) * r, y + dy, z + Math.sin(a) * r * aspect, col)
        if (j) {
          const i = base + k,
            next = base + ((k + 1) % n)
          if (profile[j - 1][1]) this.indices.push(i - n, i, next - n)
          if (r) this.indices.push(next - n, i, next)
        }
      }
      base += n
    }
  }

  oval(x: number, y: number, z: number, rx: number, ry: number, rz: number, col: string, n = 6) {
    this.rings(
      x,
      y,
      z,
      [
        [-ry, 0],
        [-ry * 0.39, rx],
        [ry * 0.51, rx * 0.93],
        [ry, 0],
      ],
      col,
      n,
      rz / rx,
    )
  }

  get empty() {
    return !this.pos.length
  }
  finish(slot = 0) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('cue', new THREE.BufferAttribute(new Uint8Array(this.pos.length / 3).fill(slot), 1))
    g.setIndex(this.indices)
    for (const [k, v, size] of [
      ['position', this.pos, 3],
      ['color', this.colors, 3],
      ['excursion', this.excursion, 4],
      ['action', this.action, 4],
    ] as const) {
      g.setAttribute(k, new THREE.Float32BufferAttribute(v, size))
    }
    g.computeBoundingSphere()
    if (g.boundingSphere) g.boundingSphere.radius += 40
    return g
  }
}

const BOX = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]
