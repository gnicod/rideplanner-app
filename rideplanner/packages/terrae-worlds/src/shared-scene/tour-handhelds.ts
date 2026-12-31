import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { banks, type Stage } from './tour-banks'
import { cheerGLSL, supporterPose } from './spectator'
import type { stageAudience } from './stage-audience'

// A high, outward hand can carry a placard without covering the owner's
// face. Keep away from the pose boundary where GPU rounding can differ.
export function highHand(x: number, z: number) {
  const phase = x * 0.691 + z * 0.123
  for (const arm of [-1, 1]) {
    const k = phase * 0.327 + arm * 0.241
    const pose = k - Math.floor(k)
    if (pose > 0.02 && pose < 0.62 && Math.sin(phase + arm) > 0.52) return arm
  }
  return 0
}

export function placardWords(stage: Stage) {
  const [shout, colour] = banks[stage]
  if (stage === 'gt-koper') return [shout, 'GREMO!', 'KOPER', 'BRAVO!']
  if (stage === 'gt-carlisle' || stage === 'gt-mersey' || stage === 'gt-cardiff')
    return [shout, 'GO GO!', 'PUSH!', 'COME ON!']
  return colour === 'pink' ? [shout, 'FORZA!', 'VAI VAI!', 'DAI!'] : [shout, 'ALLEZ!', 'COURAGE!', 'ALLEZ!']
}

function paint(stage: Stage) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 768
  const c = canvas.getContext('2d')!
  const main = banks[stage][1] === 'pink' ? '#ff8ab8' : '#ffdf39'
  const ink = '#10244c',
    red = '#bb1835',
    paper = '#fff6d8'
  for (const [i, text] of placardWords(stage).entries()) {
    c.save()
    c.translate(0, i * 192)
    c.fillStyle = [main, paper, ink, paper][i]
    c.fillRect(0, 0, 512, 192)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'italic 1000 126px sans-serif'
    const spacing = Math.min(110, 443 / text.length)
    c.fillStyle = [ink, red, paper, ink][i]
    for (let j = 0; j < text.length; j++) {
      c.save()
      c.translate(256 + (j - 0.5 * (text.length - 1)) * spacing, 97 + 5 * Math.sin(j * 4 + i))
      c.rotate(Math.sin(2.4 * j + i) * 0.075)
      c.fillText(text[j], 0, 0, spacing * 1.03)
      c.restore()
    }
    c.fillStyle = i === 0 || i === 3 ? red : main
    c.beginPath()
    c.moveTo(38, 164)
    c.lineTo(460, 152)
    c.lineTo(484, 162)
    c.lineTo(82, 177)
    c.fill()
    c.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function shape(board: boolean) {
  const parts: THREE.BufferGeometry[] = []
  function part(g: THREE.BufferGeometry, colour: string, y: number, label = false) {
    g.translate(0, y, 0)
    const rgb = new THREE.Color(colour)
    const vertex = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    const uv = g.attributes.uv
    for (let i = 0; i < vertex.count; i++) {
      vertex.setXYZ(i, rgb.r, rgb.g, rgb.b)
      // Only the two broad faces carry lettering. The edge and handle
      // sample a bare paper corner with room for mip filtering.
      if (board && label && Math.abs(g.attributes.normal.getZ(i)) > 0.9)
        uv.setXY(i, 0.01 + 0.98 * uv.getX(i), 0.01 + 0.23 * uv.getY(i))
      else uv.setXY(i, 0.02, 0.23)
    }
    g.setAttribute('color', vertex)
    parts.push(g)
  }
  if (board) {
    part(new THREE.BoxGeometry(0.043, 0.6, 0.045), '#ad7542', 0.21)
    part(new THREE.BoxGeometry(1.25, 0.48, 0.028), '#ffffff', 0.59, true)
  } else {
    // Leather grip, flared brass shell, rolled lip and clapper.
    part(new THREE.BoxGeometry(0.045, 0.19, 0.04), '#69341c', -0.03)
    part(new THREE.CylinderGeometry(0.055, 0.107, 0.166, 8, 1, true).scale(1, 1, 0.76), '#fbb23d', -0.181)
    part(new THREE.CylinderGeometry(0.047, 0.056, 0.03, 8).scale(1, 1, 0.76), '#ffdf7b', -0.1)
    part(new THREE.CylinderGeometry(0.107, 0.114, 0.028, 8).scale(1, 1, 0.76), '#884916', -0.269)
    part(new THREE.CylinderGeometry(0.114, 0.116, 0.016, 8).scale(1, 1, 0.76), '#ffd773', -0.286)
    part(new THREE.SphereGeometry(0.031, 6, 4), '#592f1d', -0.307)
  }
  const model = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return model
}

type Holder = { owner: THREE.InstancedMesh; index: number; hand: number; row: number; side: number; at: number; design: number }

// Give bell carriers a free hand before placing any signs. Keep boards
// at the front of the crowd so the slogans remain readable.
type Audience = ReturnType<typeof stageAudience>
export function assignProps(candidates: Holder[], audience: Audience, centres: readonly number[]) {
  const ringing = audience.bindBells(candidates)
  const cards = new Map<number, Holder>()
  const locals: Holder[] = []
  for (const fan of candidates) {
    if (fan.row || ringing.has(fan)) continue
    const id = Math.round(fan.at / 25)
    const old = cards.get(id)
    if (fan.side !== (id % 2 ? 1 : -1) || Math.abs(fan.at - id * 25) > 7) continue
    if (!old || Math.abs(old.at - id * 25) > Math.abs(fan.at - id * 25)) cards.set(id, fan)
  }
  for (const centre of centres) {
    let best: Holder | undefined
    const target = centre + 9
    for (const fan of candidates) {
      if (fan.row || ringing.has(fan) || Math.abs(fan.at - target) > 6) continue
      if (!best || Math.abs(fan.at - target) < Math.abs(best.at - target)) best = fan
    }
    if (!best) continue
    for (const [id, card] of cards) if (Math.abs(card.at - best.at) < 14) cards.delete(id)
    locals.push({ ...best, design: 0 })
  }
  return { boards: [...locals, ...cards.values()], bells: [...ringing] }
}

// One shared program and geometry per type. The original instance matrix,
// phase, clock and shoulder pivot drive both the prop and its shadow.
function model(board: boolean, stage: Stage, base: THREE.MeshLambertMaterial, shirts: THREE.Material) {
  const mesh = shape(board)
  const material = base.clone()
  material.vertexColors = true
  material.map = board ? paint(stage) : null
  // The shadow pass normally sets these on first use. Supply the same
  // PCF variant at load time, including the placard atlas and hand pose.
  const depth = new THREE.MeshDepthMaterial({
    colorWrite: false,
    map: material.map,
    side: material.shadowSide ?? (material.side === THREE.DoubleSide
      ? THREE.DoubleSide
      : material.side === THREE.FrontSide ? THREE.BackSide : THREE.FrontSide),
  })
  depth.userData.warmShadow = true
  function attach(sh: THREE.WebGLProgramParametersWithUniforms, lit: boolean) {
    Object.assign(sh.uniforms, shirts.userData.cheerClock)
    sh.vertexShader =
      cheerGLSL +
      '\nattribute vec3 grip;\n' +
      supporterPose(
        sh.vertexShader,
        `
      float phase = dot(instanceMatrix[3].xz, vec2(.691,.123));
      float beats = villageTime * (4.8 + 2.7 * fract(phase * .462)) + phase;
      vec3 unused = vec3(0.);
      vec3 fist = cheer(vec3(grip.x*.468,1.894,-.192),grip.x,phase,beats,unused);
      mat2 shake = partRotation(${board ? '.08*sin(phase)+.055*villageMotion*sin(beats)' : '.63*villageMotion*sin(1.8*beats)'});
      mat2 turn = partRotation(-.53*grip.y);
      transformed.xy = shake*transformed.xy;
      transformed.xz = turn*transformed.xz;
      objectNormal.xy = shake*objectNormal.xy;
      objectNormal.xz = turn*objectNormal.xz;
      transformed += fist;
      #ifdef USE_MAP
        vMapUv.y += .25*(3.-grip.z);
      #endif
    `,
        lit,
      )
  }
  const id = board ? 'card' : 'bell'
  material.customProgramCacheKey = () => base.customProgramCacheKey() + '|' + id
  depth.customProgramCacheKey = () => id + '-sun'
  material.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile.call(material, sh, r)
    attach(sh, true)
  }
  depth.onBeforeCompile = (sh) => attach(sh, false)
  const views: THREE.BufferGeometry[] = []
  return {
    add(owner: THREE.InstancedMesh, holders: Holder[]) {
      const g = new THREE.BufferGeometry()
      views.push(g)
      for (const [key, a] of Object.entries(mesh.attributes)) g.setAttribute(key, a)
      g.setIndex(mesh.index)
      const grip = new THREE.InstancedBufferAttribute(new Float32Array(holders.length * 3), 3)
      g.setAttribute('grip', grip)
      const batch = new THREE.InstancedMesh(g, material, holders.length)
      batch.name = board ? 'supporter-placards' : 'pass-cowbells'
      batch.userData.caster = true
      batch.customDepthMaterial = depth
      const matrix = new THREE.Matrix4()
      holders.forEach((v, i) => {
        owner.getMatrixAt(v.index, matrix)
        batch.setMatrixAt(i, matrix)
        grip.setXYZ(i, v.hand, v.side, v.design)
      })
      // Include the complete arc of the arm above the head.
      batch.computeBoundingSphere()
      batch.boundingSphere!.radius += 3.5
      owner.add(batch)
    },
    dispose() {
      for (const view of views) view.dispose()
      mesh.dispose()
      material.map?.dispose()
      material.dispose()
      depth.dispose()
    },
  }
}

export function handhelds(key: Stage, lit: THREE.MeshLambertMaterial, shirts: THREE.Material) {
  const candidates: Holder[] = []
  const models: ReturnType<typeof model>[] = []
  return {
    register(owner: THREE.InstancedMesh, index: number, side: number, at: number, row: number) {
      const m = owner.instanceMatrix.array,
        k = index * 16
      const hand = highHand(m[k + 12], m[k + 14])
      if (hand) candidates.push({ owner, index, hand, row, side, at, design: 1 + (Math.abs(Math.round(at / 25)) % 3) })
    },
    finish(audience: Audience, centres: readonly number[]) {
      const { boards, bells } = assignProps(candidates, audience, centres)
      for (const group of [boards, bells]) {
        if (!group.length) continue
        const batch = model(group === boards, key, lit, shirts)
        models.push(batch)
        const owners = new Map<THREE.InstancedMesh, Holder[]>()
        for (const v of group) {
          if (!owners.has(v.owner)) owners.set(v.owner, [])
          owners.get(v.owner)!.push(v)
        }
        for (const [owner, set] of owners) batch.add(owner, set)
      }
      candidates.length = 0
    },
    dispose() {
      for (const batch of models) batch.dispose()
    },
  }
}
