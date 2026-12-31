import * as THREE from 'three'
import { RIDER_FRAME } from '../../../packages/terrae-cycling/riders'

// A 38 cm print laid out in the jersey's local frame. Keep the centre
// clear of the pocket lips and the top below the moving helmet.
function print(giro: boolean) {
  if (typeof document === 'undefined') return
  const page = document.createElement('canvas')
  page.width = 384
  page.height = 512
  const c = page.getContext('2d')
  if (!c) return
  const ink = '#0c182b'
  const ribbon = giro ? '#ff5897' : '#ffda18'
  const flag = [giro ? '#16835b' : '#224fba', '#fffdf8', '#e63643']

  // Shoulder piping and the small woven ridge above the number.
  for (const sign of [-1, 1]) {
    c.save()
    c.translate(192, 0)
    c.scale(sign, 1)
    c.beginPath()
    c.moveTo(175, 58)
    c.quadraticCurveTo(56, 149, 51, 151)
    c.lineTo(166, 100)
    c.closePath()
    c.fillStyle = ink
    c.fill()
    c.fillStyle = '#fffdf8'
    c.fillRect(65, 153, 57, 8)
    // Ribbed side panels follow the cut above the pockets.
    c.fillStyle = 'rgba(24,33,58,.32)'
    c.beginPath()
    c.moveTo(119, 129)
    c.bezierCurveTo(144, 206, 114, 334, 106, 444)
    c.lineTo(174, 443)
    c.lineTo(175, 123)
    c.closePath()
    c.fill()
    for (let i = 0; i < 3; i++) {
      c.fillStyle = flag[i]
      c.fillRect(124, 184 + 15 * i, 57, 15)
    }
    c.restore()
  }
  c.translate(0, 40)
  c.lineWidth = 17
  c.lineJoin = 'round'
  c.strokeStyle = ink
  c.beginPath()
  c.moveTo(145, 122)
  c.lineTo(175, 85)
  c.lineTo(204, 122)
  c.moveTo(189, 101)
  c.lineTo(208, 73)
  c.lineTo(239, 122)
  c.stroke()

  // Slightly bent at the corners, with an ink border, event ribbon,
  // four fasteners and the player's number (field index zero).
  c.fillStyle = 'rgba(20,18,32,.43)'
  c.fillRect(82, 162, 222, 186)
  c.fillStyle = ink
  c.fillRect(81, 154, 222, 186)
  c.fillStyle = '#fffef5'
  c.fillRect(86, 159, 212, 176)
  c.fillStyle = ribbon
  c.fillRect(86, 159, 212, 33)
  c.textAlign = 'center'
  c.fillStyle = ink
  c.font = '900 26px sans-serif'
  c.fillText(giro ? 'TERRE' : 'RÉGIONS', 192, 185)
  // A bold, slanted one stays legible at the chase camera's pixel size.
  c.beginPath()
  c.moveTo(148, 220)
  c.lineTo(190, 199)
  c.lineTo(225, 199)
  c.lineTo(209, 286)
  c.lineTo(236, 286)
  c.lineTo(232, 311)
  c.lineTo(136, 311)
  c.lineTo(141, 286)
  c.lineTo(167, 286)
  c.lineTo(181, 237)
  c.lineTo(146, 252)
  c.closePath()
  c.fill()
  for (let i = 0; i < 3; i++) {
    c.fillStyle = flag[i]
    c.fillRect(123 + i * 46, 320, 46, 10)
  }
  c.fillStyle = ink
  for (const x of [98, 286]) for (const y of [173, 322]) {
    c.beginPath()
    c.arc(x, y, 4, 0, Math.PI * 2)
    c.fill()
  }
  const map = new THREE.CanvasTexture(page)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  map.name = 'Road race · player 1'
  return map
}

// Print onto the existing torso only. Its base material is also used
// by other parts of the bike. Keep the player's colours and any polka
// shader, even when the kit changes after the road race has started.
export function playerDossard(group: THREE.Group) {
  const element = group.getObjectByName('rider-torso')
  if (!(element instanceof THREE.Mesh) || !(element.material instanceof THREE.MeshLambertMaterial)) return
  const body = element
  const { HIP, SH } = RIDER_FRAME
  const axis = SH.clone().sub(HIP).normalize()
  const frame = new THREE.Vector4(HIP.x, HIP.y, axis.x, axis.y)
  const prints = new Map<boolean, THREE.CanvasTexture>()
  const layers = new Map<THREE.MeshLambertMaterial, THREE.MeshLambertMaterial>()
  const sheet = { value: null as THREE.CanvasTexture | null }
  let original: THREE.MeshLambertMaterial = body.material
  let active: THREE.MeshLambertMaterial | undefined
  let palette: boolean | undefined
  function layer(base: THREE.MeshLambertMaterial) {
    const painted = base.clone()
    const cache = base.customProgramCacheKey()
    painted.customProgramCacheKey = () => cache + '|player-dossard'
    painted.onBeforeCompile = (sh, renderer) => {
      base.onBeforeCompile(sh, renderer)
      sh.uniforms.playerSheet = sheet
      sh.uniforms.playerFrame = { value: frame }
      sh.vertexShader = 'uniform vec4 playerFrame; varying vec3 vPrint;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 local = position.xy - playerFrame.xy;
        vPrint = vec3(.5 + position.z / .384, (dot(local, playerFrame.zw) - .178) / .512,
                      dot(local, vec2(-playerFrame.w, playerFrame.z)));`,
      )
      sh.fragmentShader = 'uniform sampler2D playerSheet; varying vec3 vPrint;\n' + sh.fragmentShader.replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
        vec4 transfer = texture2D(playerSheet, vPrint.xy);
        diffuseColor.rgb = mix(diffuseColor.rgb, transfer.rgb, transfer.a * smoothstep(.028,.06,vPrint.z));`,
      )
    }
    layers.set(base, painted)
    return painted
  }
  function restore() {
    if (active && body.material === active) body.material = original
    active = undefined
  }
  return {
    update(roadRace: boolean, giro: boolean) {
      if (!roadRace) return restore()
      if (body.material === active && giro === palette) return
      if (body.material !== active) original = body.material
      if (!(original instanceof THREE.MeshLambertMaterial)) return
      const map = prints.get(giro) ?? print(giro)
      if (!map) return
      prints.set(giro, map)
      palette = giro
      sheet.value = map
      active = layers.get(original) ?? layer(original)
      body.material = active
    },
    dispose() {
      restore()
      for (const mat of layers.values()) mat.dispose()
      for (const map of prints.values()) map.dispose()
    },
  }
}
