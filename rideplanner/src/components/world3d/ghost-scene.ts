import type { ShadowBounds } from './shadow-bounds'
import { cullRiderParts } from './rider-visibility'
import { paintInstance } from '../../../packages/terrae-worlds/instance-updates'
import type { JerseyPalette } from '../../../packages/terrae-cycling/jerseys'
import { type RoadHeight, wheelContact } from '@terrae/engine/scene-kit'
import { RaceNumbers } from './race-numbers'
import { raceFabric } from '../../../packages/terrae-cycling/riders'
import { indexRigidPart } from '../../../packages/terrae-cycling/riders'
import { championBase, type ChampionKit } from '../../lib/race/jerseys'
// Ghost riders on our road (Camille's step2-ux.md §4, the gouache-alps mock): Previous ride is a
// silver, translucent rider with a magenta rim; Estimated you is a dotted teal outline. One mesh
// and one draw call per ghost: the light rider body (life-scene.ts) and four leg bones posed on
// the CPU (uBones), lit and rimmed in one small shader. No shadow, no collision, no ink outline.
// Placement, smoothing, the draw window and the edge markers are in lib/world3d/ghost-riders.ts.

import * as THREE from 'three'
import { buildNearRacers } from './near-racers'
import type { GhostKind, GhostPosition } from '../../lib/world3d/ghost-riders'
import { easeGhost, ghostInWindow, ghostMarker, ghostPose, MARKER_BAND, RACER_DRAW_M, racerPose, type FinishRoad, type GhostMarker, type RacerPosition } from '../../lib/world3d/ghost-riders'
import { tangentAt, type Track } from '@terrae/engine/routes'
import { COURSE_MAGENTA, FX, tintWhiteOnly, type makeToon } from '@terrae/engine/scene'
import { seatedHeadGeometry, lightRiderGeometry, lightShinGeometry, lightThighGeometry, RIDER_FRAME, STANDING_HIP, standingRiderGeometry } from '../../../packages/terrae-cycling/riders'
import { PedalStroke } from '../../../packages/terrae-cycling/riding'
import { rainbowBand, torsoBand, timeTrialCuff, RiderMotion, type RiderKit, ik2, lightTTRiderGeometry, TT_FRAME } from '../../../packages/terrae-cycling/riders'

const VERT = `
attribute float aBone;
attribute vec3 color;
uniform mat4 uBones[4];
varying vec3 vN;
varying vec3 vWN;
varying vec3 vV;
varying float vLuma;
#include <fog_pars_vertex>
void main(){
  mat4 b = mat4(1.0);
  if (aBone > 0.5) b = uBones[int(aBone + 0.5) - 1];
  vec3 transformed = (b * vec4(position, 1.0)).xyz;
  vec3 ln = normalize(mat3(b) * normal);
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vN = normalize(normalMatrix * ln);
  vWN = normalize(mat3(modelMatrix) * ln);
  vV = -mvPosition.xyz;
  vLuma = dot(color, vec3(0.299, 0.587, 0.114));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const FRAG = `
uniform vec3 uBody;
uniform vec3 uRim;
uniform float uBodyAlpha;
uniform float uDotted;
uniform float uDotPx;
uniform float uFade;
uniform vec3 sunDir;
varying vec3 vN;
varying vec3 vWN;
varying vec3 vV;
varying float vLuma;
#include <fog_pars_fragment>
void main(){
  vec3 n = normalize(vN);
  float rim = 1.0 - abs(dot(n, normalize(vV)));
  float edge = smoothstep(0.35, 0.8, rim);
  float lit = 0.62 + 0.38 * max(0.0, dot(normalize(vWN), sunDir));
  vec3 col = uBody * mix(0.55, 1.0, vLuma) * lit;
  float a = uBodyAlpha;
  if (uDotted > 0.5) {
    // A dotted outline: round dots on a screen grid, only in the silhouette band
    vec2 c = mod(gl_FragCoord.xy, uDotPx * 2.0) - uDotPx;
    float dots = 1.0 - smoothstep(uDotPx * 0.55, uDotPx * 0.8, length(c));
    float band = smoothstep(0.22, 0.5, rim);
    a = max(a, band * dots * 0.95);
    col = mix(col, uRim, band);
  } else {
    col = mix(col, uRim, edge);
    a = mix(a, 0.95, edge);
  }
  a *= uFade;
  if (a < 0.02) discard;
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
  #include <colorspace_fragment>
}`

const LOOK: Record<GhostKind, { body: string; rim: THREE.Color; alpha: number; dotted: boolean }> = {
  previous: { body: '#d9dee6', rim: COURSE_MAGENTA, alpha: 0.42, dotted: false },
  estimated: { body: '#9fe9dc', rim: new THREE.Color('#2dd4bf'), alpha: 0.14, dotted: true },
}

/** Body (bone 0) + thigh and shin per side (bones 1..4), one geometry */
function ghostGeometry(): THREE.BufferGeometry {
  const body = lightRiderGeometry()
  const parts: Array<{ g: THREE.BufferGeometry; bone: number; colour: string }> = [{ g: body, bone: 0, colour: '' }]
  for (let k = 0; k < 2; k++) {
    parts.push({ g: lightThighGeometry(6), bone: 1 + k * 2, colour: '' })
    parts.push({ g: lightShinGeometry(6), bone: 2 + k * 2, colour: '' })
  }
  const pos: number[] = []
  const nrm: number[] = []
  const col: number[] = []
  const bone: number[] = []
  const c = new THREE.Color()
  for (const p of parts) {
    if (!p.g.attributes.normal) p.g.computeVertexNormals()
    const P = p.g.attributes.position
    const N = p.g.attributes.normal
    const C = p.g.attributes.color
    if (p.colour) c.set(p.colour)
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i))
      nrm.push(N.getX(i), N.getY(i), N.getZ(i))
      if (C) col.push(C.getX(i), C.getY(i), C.getZ(i))
      else col.push(c.r, c.g, c.b)
      bone.push(p.bone)
    }
    p.g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('aBone', new THREE.Float32BufferAttribute(bone, 1))
  g.computeBoundingSphere()
  return g
}

interface Ghost {
  kind: GhostKind
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  bones: THREE.Matrix4[]
  shown: number | null
  speed: number
  crank: number
}

export interface GhostScene {
  setTrack(track: Track): void
  /** The ghosts' route distances now (null: no ride or no ghosts), once per frame */
  update(positions: readonly GhostPosition[] | null, usS: number, dt: number, still: boolean): void
  /** Where each ghost is on screen, or its edge marker (for the HUD, a few times a second) */
  markers(camera: THREE.Camera, width: number, height: number, usS: number): GhostMarker[]
  /** The kinds drawn (review and e2e: canvas data-ghosts) */
  kinds(): string
  dispose(): void
}

const V = new THREE.Vector3()
const Qt = new THREE.Quaternion()
const S = new THREE.Vector3(1, 1, 1)
const E = new THREE.Euler()
const UP = new THREE.Vector3(0, 1, 0)
const DIR = new THREE.Vector3()
const CLIP = new THREE.Vector4()
const { BB, HIP } = RIDER_FRAME

/** A leg bone: a unit cylinder (y from -0.5 to 0.5) stretched from a to b */
function bone(out: THREE.Matrix4, a: THREE.Vector3, b: THREE.Vector3): void {
  DIR.subVectors(b, a)
  const len = DIR.length()
  out.compose(V.addVectors(a, b).multiplyScalar(0.5), Qt.setFromUnitVectors(UP, DIR.normalize()), S.set(1, len, 1))
}

export function buildGhosts(scene: THREE.Scene, track: Track, sunDir: THREE.Vector3, pixelRatio: number): GhostScene {
  const geo = ghostGeometry()
  const knee = new THREE.Vector3()
  const foot = new THREE.Vector3()
  const hip = new THREE.Vector3()
  const ghosts: Ghost[] = (['previous', 'estimated'] as const).map((kind) => {
    const look = LOOK[kind]
    const bones = [0, 1, 2, 3].map(() => new THREE.Matrix4())
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      fog: true,
      transparent: true,
      // Previous ride is a body (its own depth keeps its far side hidden); the dotted outline never hides anything
      depthWrite: kind === 'previous',
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uBones: { value: bones },
          uBody: { value: new THREE.Color(look.body) },
          uRim: { value: look.rim.clone() },
          uBodyAlpha: { value: look.alpha },
          uDotted: { value: look.dotted ? 1 : 0 },
          uDotPx: { value: Math.max(2, 2.5 * pixelRatio) },
          uFade: { value: 1 },
        },
      ]),
    })
    // Shared after the merge (it clones): the scene's sun and valley haze
    mat.uniforms.sunDir = { value: sunDir }
    mat.uniforms.hFog = FX.hFog
    mat.uniforms.uBones.value = bones
    const mesh = new THREE.Mesh(geo, mat)
    mesh.visible = false
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.frustumCulled = true
    // Drawn after the opaque world and the ambient riders; the outline after the body
    mesh.renderOrder = kind === 'previous' ? 2 : 3
    mesh.userData.kind = `ghost-${kind}`
    scene.add(mesh)
    return { kind, mesh, mat, bones, shown: null, speed: 0, crank: kind === 'previous' ? 0 : 1.7 }
  })
  let drawn = ''

  const pose = (g: Ghost) => {
    for (const sd of [-1, 1]) {
      const a = g.crank + (sd > 0 ? 0 : Math.PI)
      const z = 0.115 * sd
      foot.set(BB.x + Math.cos(a) * 0.17, BB.y + Math.sin(a) * 0.17 + 0.03, z)
      hip.set(HIP.x, HIP.y, 0.095 * sd)
      const [kx, ky] = ik2(hip.x, hip.y, foot.x, foot.y, 0.52, 0.52, 1)
      knee.set(kx, ky, (hip.z + z) / 2 + 0.01 * sd)
      const k = sd > 0 ? 2 : 0
      bone(g.bones[k], hip, knee)
      bone(g.bones[k + 1], knee, foot)
    }
  }

  return {
    update(positions, usS, dt, still) {
      const kinds: string[] = []
      for (const g of ghosts) {
        const p = positions?.find((q) => q.kind === g.kind) ?? null
        if (!p) {
          g.mesh.visible = false
          g.shown = null
          continue
        }
        kinds.push(g.kind)
        const before = g.shown
        g.shown = easeGhost(g.shown, p.distanceM, dt)
        // Pedal at a cadence that follows the ghost's own speed (none while it stands)
        if (before !== null && dt > 0) g.speed += ((g.shown - before) / dt - g.speed) * Math.min(1, dt * 2)
        if (!still) g.crank -= (Math.max(0, Math.min(1, g.speed / 3)) * 85 / 60) * Math.PI * 2 * dt
        if (!ghostInWindow(g.shown, usS)) {
          g.mesh.visible = false
          continue
        }
        const at = ghostPose(track, g.kind, g.shown)
        E.set(0, at.yaw, at.pitch)
        g.mesh.position.set(at.x, at.y, at.z)
        g.mesh.quaternion.setFromEuler(E)
        // Close behind the camera's rider, a ghost fades rather than filling the screen
        const near = Math.abs(g.shown - usS)
        g.mat.uniforms.uFade.value = g.shown < usS ? Math.min(1, 0.35 + near / 12) : 1
        pose(g)
        g.mesh.visible = true
      }
      drawn = kinds.join(',')
    },
    markers(camera, width, height, usS) {
      const out: GhostMarker[] = []
      for (const g of ghosts) {
        if (g.shown === null) continue
        const at = ghostPose(track, g.kind, g.shown)
        CLIP.set(at.x, at.y + 1, at.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4((camera as THREE.PerspectiveCamera).projectionMatrix)
        const m = ghostMarker(g.kind, g.shown - usS, { x: CLIP.x, y: CLIP.y, w: CLIP.w }, width, height)
        // Beyond the draw window the rider isn't drawn: the marker shows even when it would project on screen
        if (m.onScreen && !g.mesh.visible) {
          m.onScreen = false
          m.y = Math.max(height * MARKER_BAND.top, Math.min(height * MARKER_BAND.bottom, m.y))
        }
        out.push(m)
      }
      return out
    },
    setTrack(t) { track = t },
    kinds: () => drawn,
    dispose() {
      for (const g of ghosts) {
        scene.remove(g.mesh)
        g.mat.dispose()
      }
      geo.dispose()
    },
  }
}

// ---------- Race mode: the peloton (lib/race), instanced ----------
// Reserve the articulated player rig for the closest riders. The rest of the
// visible pack shares the lightweight bodies and two leg batches.

export interface RacerScene {
  setTrack(track: Track): void
  /** The racers now (null: no race), once per frame */
  update(racers: readonly RacerPosition[] | null, usS: number, dt: number, still: boolean, animateFinish?: boolean): void
  /** Racers drawn (review and e2e: canvas data-racers) */
  count(): number
  setNumberPalette(palette?: JerseyPalette): void
  /** A time trial: every racer on a TT bike, in the aero position */
  setTT(on: boolean): void
  dispose(): void
}

export function buildRacers(scene: THREE.Scene, track: Track, toon: ReturnType<typeof makeToon>, max = 60, hiPoly = false, closeCount = hiPoly ? 12 : 8, playerKit?: RiderKit, pavement?: RoadHeight, sun?: THREE.Frustum, camera?: THREE.PerspectiveCamera, casters?: ShadowBounds, finishRoad?: FinishRoad): RacerScene {
  const contact = pavement && wheelContact.bind(null, pavement)
  const bodyGeo = lightRiderGeometry(true)
  const headGeo = seatedHeadGeometry()
  const headTurn = new THREE.Matrix4()
  // Rider parts share instance buffers with their outlines and the sun.
  // Three can trim the end of each draw but cannot skip a slot in the
  // middle. Keep the riders nearest the camera frustum in the prefix.
  // This is only an ordering hint. The per-part bounds are authoritative
  // for every lens, including the other half of a split-screen shot.
  const lens = new THREE.Frustum()
  const clip = new THREE.Matrix4()
  const bike = new THREE.Sphere(new THREE.Vector3(), 1.45)
  const order: number[] = [], later: number[] = []
  const poses: ReturnType<typeof racerPose>[] = []
  function place(r: RacerPosition, still = false) {
    return racerPose(track, r.distanceM, r.lane, r.lift || r.pitch !== undefined ? undefined : contact, finishRoad, still ? 0 : r.laneSlope)
  }
  function cameraOrder(racers: readonly RacerPosition[], usS: number, camera: THREE.PerspectiveCamera) {
    camera.updateWorldMatrix(true, false)
    lens.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    order.length = later.length = 0
    for (let i = 0; i < racers.length; i++) {
      const r = racers[i]
      const d = r.distanceM - usS
      if (d < -RACER_DRAW_M.behind || d > RACER_DRAW_M.ahead) {
        later.push(i)
        continue
      }
      const at = poses[i] = place(r)
      bike.center.set(at.x, at.y + .85 + (r.lift ?? 0), at.z)
      if (lens.intersectsSphere(bike)) order.push(i)
      else later.push(i)
    }
    for (const index of later) order.push(index)
  }
  const nearLimit = Math.min(max, closeCount)
  const batches = new Map<string, ReturnType<typeof buildNearRacers>>()
  // All kits compete for the same nearLimit slots. Match the fixed paint
  // and model options once per new kit. Ordinary rivals use the default
  // equipment. Only their paintable panels need a different layout.
  const equipment = new Map<string, Map<string, THREE.InstancedMesh>>()
  // The mesh rig is shared, but breathing and load transfer belong to each racer.
  const motions = new Map<number, { motion: RiderMotion; stroke: PedalStroke }>()
  const standingGeo = standingRiderGeometry()
  // A time trial: the TT bike and the aero position (built the first time a TT is on)
  let ttGeo: THREE.BufferGeometry | null = null
  let tt = false
  let hipAt = HIP
  // Epic: rounder legs (the body is the shared light rider, life-scene.ts)
  const thighGeo = lightThighGeometry(hiPoly ? 12 : 6)
  const shinGeo = lightShinGeometry(hiPoly ? 12 : 6)
  const bodyMat = raceFabric(tintWhiteOnly(toon({ vertexColors: true })))
  const legMat = toon({ vertexColors: true })
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, max)
  const heads = new THREE.InstancedMesh(headGeo, bodyMat, max)
  const standingBodies = new THREE.InstancedMesh(standingGeo, bodyMat, max)
  const thighs = new THREE.InstancedMesh(thighGeo, legMat, max * 2)
  const shins = new THREE.InstancedMesh(shinGeo, legMat, max * 2)
  const lightParts = [bodies, heads, standingBodies, thighs, shins]
  for (const m of lightParts) {
    indexRigidPart(m.geometry)
    m.count = 0
    cullRiderParts(m, sun, casters)
    m.userData.caster = true
    m.userData.kind = 'racers'
    scene.add(m)
  }
  bodies.setColorAt(0, new THREE.Color('#ffffff'))
  // Both batches use the same seated slots and are released together.
  // Glances rotate the head independently, but the jersey tint is shared.
  heads.instanceColor = bodies.instanceColor
  standingBodies.setColorAt(0, new THREE.Color('#ffffff'))
  const colours = new Map<string, THREE.Color>()
  const colourOf = (hex: string) => {
    let c = colours.get(hex)
    if (!c) colours.set(hex, (c = new THREE.Color(hex)))
    return c
  }
  // Per racer id: last distance (for the pedalling speed), crank angle and corner lean
  const lastS = new Map<number, number>()
  const crank = new Map<number, number>()
  const leanMap = new Map<number, number>()
  const M = new THREE.Matrix4()
  const W = new THREE.Matrix4()
  const L = new THREE.Matrix4()
  const knee = new THREE.Vector3()
  const foot = new THREE.Vector3()
  const hip = new THREE.Vector3()
  const legM = (a: THREE.Vector3, b: THREE.Vector3) => {
    DIR.subVectors(b, a)
    const len = DIR.length()
    return L.compose(V.addVectors(a, b).multiplyScalar(0.5), Qt.setFromUnitVectors(UP, DIR.normalize()), S.set(1, len, 1))
  }
  // The main peloton stays instanced. Only decorated riders need these
  // extra meshes, shared across every rider in the same pose.
  const bands = new Map<string, THREE.InstancedMesh>()
  const wear = (kit: ChampionKit, pose: string, side: number, hip: THREE.Vector3, sh: THREE.Vector3) => {
    const key = kit + ':' + pose + ':' + side
    let mesh = bands.get(key)
    if (!mesh) {
      const sleeve = () => {
        const s = sh.clone()
        s.z = .188 * side
        const [x,y] = ik2(s.x,s.y,.642,.895,.3,.29,-1)
        const elbow = new THREE.Vector3(x,y,.226 * side)
        return rainbowBand(s.clone().lerp(elbow,.65),s.lerp(elbow,.44),.052,.055,1,kit)
      }
      const geo = !side ? torsoBand(hip,sh,false,kit) : tt ? timeTrialCuff(side,kit) : sleeve()
      mesh = new THREE.InstancedMesh(geo,legMat,max)
      mesh.count = 0
      cullRiderParts(mesh, sun, casters)
      bands.set(key,mesh)
      scene.add(mesh)
    }
    mesh.setMatrixAt(mesh.count++, M)
    mesh.instanceMatrix.needsUpdate = true
  }
  const raised = new THREE.Vector3(.45,1.42,0)
  const numbers = new RaceNumbers()
  let seatedNumber: ReturnType<RaceNumbers['attach']>
  let raisedNumber: ReturnType<RaceNumbers['attach']>
  let numberedBody = bodyMat
  let drawn = 0
  return {
    update(racers, usS, dt, still, animateFinish = !still) {
      let k = 0
      for (const mesh of bands.values()) mesh.count = 0
      for (const batch of batches.values()) batch.reset()
      let detailed = 0
      let kSeated = 0
      let kStand = 0
      if (racers) {
        // A rider's first pass through the close group can otherwise
        // build a complete bike and body in the middle of the race.
        // Prepare at most one extra kit per grid frame, after the initial
        // field is drawn. Time trials and moving fields stay demand-driven.
        let prepareKit = nearLimit > 0 && !tt && !!racers[0]?.onGrid && lastS.size > 0
        const gap = (r: RacerPosition) => Math.abs(r.distanceM - usS)
        const closest = racers.filter(r => gap(r) <= 22)
          .sort((a, b) => Number(!!b.teammate) - Number(!!a.teammate) || gap(a) - gap(b)).slice(0, nearLimit)
        // Select the same close riders and preserve the original order
        // inside each set. Never let a camera change an admission limit.
        const sorted = camera && sun && !still && !tt && !racers[0]?.onGrid && racers.length > 1 && racers.length <= max
        if (sorted) cameraOrder(racers, usS, camera)
        for (let slot = 0; slot < racers.length; slot++) {
          if (k + detailed >= max) break
          const index = sorted ? order[slot] : slot
          const r = racers[index]
          const before = lastS.get(r.id)
          lastS.set(r.id, r.distanceM)
          const d = r.distanceM - usS
          if (d < -RACER_DRAW_M.behind || d > RACER_DRAW_M.ahead) continue
          const v = r.speedMs ?? (before !== undefined && dt > 0 ? Math.max(0, (r.distanceM - before) / dt) : 0)
          // Waiting in the start house: the cranks level, ready to push off
          let a = r.still ? Math.PI * 0.08 : crank.get(r.id) ?? r.id * 0.7
          const rate = r.cadence ?? (!tt ? 83 + 5 * Math.sin(r.id * 2.7) : 88)
          if (!still && !r.still) a -= (Math.max(0, Math.min(1, v / 3)) * rate / 60) * Math.PI * 2 * dt
          crank.set(r.id, a)
          // A time-trial ramp supplies its own deck height and angle.
          const at = sorted ? poses[index] : place(r, still)
          // Lean into bends (v² κ / g), smoothed per racer
          let lean = 0
          if (!r.still && v > 1) {
            const [ax, az] = tangentAt(track, r.distanceM - 6, 4)
            const [bx, bz] = tangentAt(track, r.distanceM + 6, 4)
            const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 12
            const wantLean = Math.max(-0.42, Math.min(0.42, Math.atan((v * v * turn) / 9.81)))
            const prevLean = leanMap.get(r.id) ?? wantLean
            lean = still ? wantLean : prevLean + (wantLean - prevLean) * Math.min(1, dt * 6)
          }
          leanMap.set(r.id, lean)
          const stand = !tt && !!r.standing && !r.still
          const kit = r.worldKit ? { body: r.colour, band: r.secondary ?? r.colour } : r.teamJersey
            ? { ...playerKit, body: r.teamJersey.primary, band: r.teamJersey.secondary }
            : r.teammate ? playerKit : undefined
          const col = colourOf(kit && !r.jersey ? kit.body : r.colour)
          let batch
          const close = closest.includes(r)
          if (close || (prepareKit && kit)) {
            const key = kit ? [kit.body, kit.band, r.jersey, r.worldKit].join('/') : 'opponents'
            batch = batches.get(key)
            if (!batch) {
              const spec = JSON.stringify(kit?.equipment ?? {})
              let shared = equipment.get(spec)
              if (!shared) equipment.set(spec, (shared = new Map()))
              batch = buildNearRacers(scene, toon, nearLimit, hiPoly, numbers, kit, shared, sun, casters)
              if (r.worldKit) batch.setJersey(null, undefined, { userWorldKit: r.worldKit })
              if (kit && r.jersey) batch.setJersey(r.jersey)
              batches.set(key, batch)
              if (!close) {
                batch.prepare()
                prepareKit = false
              }
            }
          }
          if (close && batch) {
            let body = motions.get(r.id)
            if (!body) {
              body = { motion: new RiderMotion(Math.sin(r.id * 2.71)), stroke: new PedalStroke() }
              motions.set(r.id, body)
            }
            const { motion, stroke } = body
            const elapsed = still || r.still ? 0 : dt
            // Cosmetic effort only. Preserve the simulator's standing and sprint decisions.
            motion.step(elapsed, false, still ? 0 : r.glance)
            stroke.lean = still || tt ? 0 : lean
            stroke.cadence = rate
            stroke.advance(elapsed, v, Math.tan(at.pitch), r.sprinting ? 500 : stand ? 370 : 185, !stand, r.strain)
            if (!still && !tt && !r.still && !rate) {
              a = stroke.coastTurn(a, dt, v)
              crank.set(r.id, a)
            }
            E.set(lean + (still || tt ? 0 : stroke.rock(a)), at.yaw, r.pitch ?? at.pitch, 'YZX')
            M.makeRotationFromEuler(E).setPosition(at.x, at.y + (r.lift ?? 0), at.z)
            batch.draw(r.id, M, col, colourOf(r.secondary ?? r.colour), a, -r.distanceM / .34,
              still ? Number(stand) : stroke.standing, v, tt, motion, stroke, !animateFinish || tt ? undefined : r.reaction)
            detailed++
            continue
          }
          // Detailed bikes already have their own stroke and matrix.
          const fatigueRock = stand ? 0 : .022 * (r.strain ?? 0) * Math.sin(a)
          const sway = still ? 0 : stand ? Math.sin(a) * (r.sprinting ? .13 : r.jumping ? .105 : .085) : fatigueRock
          // On the start ramp (a time trial): up on the deck, down the slope
          E.set(lean + sway, at.yaw, r.pitch ?? at.pitch, 'YZX')
          M.makeRotationFromEuler(E).setPosition(at.x, at.y + (r.lift ?? 0), at.z)
          if (stand) {
            standingBodies.setMatrixAt(kStand, M)
            paintInstance(standingBodies, kStand, col)
            if (!raisedNumber) raisedNumber = numbers.attach(standingBodies, STANDING_HIP, raised)
            raisedNumber?.(kStand, r.id)
            kStand++
          } else {
            bodies.setMatrixAt(kSeated, M)
            paintInstance(bodies, kSeated, col)
            if (!tt) {
              if (!seatedNumber) {
                seatedNumber = numbers.attach(bodies, HIP, RIDER_FRAME.SH)
                numberedBody = bodies.material
              }
              seatedNumber?.(kSeated, r.id)
            }
            if (!tt) {
              headTurn.makeRotationY(still ? 0 : r.glance ?? 0).setPosition(0.432, 1.452, 0)
              heads.setMatrixAt(kSeated, headTurn.premultiply(M))
            }
            kSeated++
          }
          const activeHip = stand ? STANDING_HIP : hipAt
          if (r.worldKit) {
            const shoulder = tt ? TT_FRAME.SH : stand ? raised : RIDER_FRAME.SH
            const pose = tt ? 'tt' : stand ? 'raised' : 'seated'
            if (championBase(r.worldKit)) wear(r.worldKit,pose,0,activeHip,shoulder)
            wear(r.worldKit,pose,-1,activeHip,shoulder)
            wear(r.worldKit,pose,1,activeHip,shoulder)
          }
          W.copy(M)
          for (const sd of [-1, 1]) {
            const ca = a + (sd > 0 ? 0 : Math.PI)
            const z = 0.115 * sd
            foot.set(BB.x + Math.cos(ca) * 0.17, BB.y + Math.sin(ca) * 0.17 + 0.03, z)
            hip.set(activeHip.x, activeHip.y, 0.095 * sd)
            const [kx, ky] = ik2(hip.x, hip.y, foot.x, foot.y, 0.52, 0.52, 1)
            knee.set(kx, ky, (hip.z + z) / 2 + 0.01 * sd)
            const j = k * 2 + (sd > 0 ? 1 : 0)
            thighs.setMatrixAt(j, M.copy(W).multiply(legM(hip, knee)))
            shins.setMatrixAt(j, M.copy(W).multiply(legM(knee, foot)))
          }
          k++
        }
      }
      heads.count = tt ? 0 : kSeated
      bodies.count = kSeated
      standingBodies.count = kStand
      thighs.count = k * 2
      shins.count = k * 2
      for (const mesh of lightParts) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        mesh.instanceMatrix.needsUpdate = true
      }
      drawn = k + detailed
    },
    setTrack(t) { track = t },
    count: () => drawn,
    setNumberPalette(palette) {
      numbers.setPalette(palette)
    },
    setTT(on) {
      if (on === tt) return
      tt = on
      if (on && !ttGeo) {
        ttGeo = lightTTRiderGeometry(hiPoly ? 1.6 : 0.6)
        indexRigidPart(ttGeo)
      }
      bodies.material = on ? bodyMat : numberedBody
      bodies.geometry = on && ttGeo ? ttGeo : bodyGeo
      if (on) heads.count = standingBodies.count = 0
      hipAt = on ? TT_FRAME.HIP : HIP
    },
    dispose() {
      for (const m of lightParts) {
        scene.remove(m)
        m.dispose()
      }
      for (const mesh of bands.values()) {
        scene.remove(mesh)
        mesh.geometry.dispose()
        mesh.dispose()
      }
      for (const batch of batches.values()) batch.dispose()
      headGeo.dispose()
      bodyGeo.dispose()
      standingGeo.dispose()
      ttGeo?.dispose()
      thighGeo.dispose()
      shinGeo.dispose()
      numbers.dispose()
      bodyMat.dispose()
      legMat.dispose()
    },
  }
}
