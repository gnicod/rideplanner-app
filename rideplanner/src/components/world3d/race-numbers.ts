import * as THREE from 'three'

// A single mipmapped sheet for the whole field. Generate it only when a
// road race is drawn, and never repaint it as riders exchange positions.
const grid = 8
const cell = 64
function printSheet() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = grid * cell
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.textAlign = 'center'
  ctx.font = '900 44px sans-serif'
  ctx.fillStyle = '#fffefa'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < grid * grid; i++) {
    const x = (i % grid) * cell
    const y = Math.floor(i / grid) * cell
    ctx.fillStyle = '#df392c'
    ctx.fillRect(x, y + 3, cell, 7)
    ctx.fillStyle = '#091127'
    ctx.fillText(String(i + 1), x + 32, y + 52, 50)
  }
  const sheet = new THREE.CanvasTexture(canvas)
  sheet.colorSpace = THREE.SRGBColorSpace
  sheet.name = 'Race numbers'
  return sheet
}

// Project the print in the local hip-to-shoulder frame. The same Lambert
// surface carries the ink, so it follows torso motion and receives shadows
// without coplanar decals or any additional draws.
export class RaceNumbers {
  private sheet?: THREE.CanvasTexture | null
  private materials = new Set<THREE.MeshLambertMaterial>()

  attach(body: THREE.InstancedMesh, hip: THREE.Vector3, shoulder: THREE.Vector3) {
    if (this.sheet === undefined) this.sheet = typeof document === 'undefined' ? null : printSheet()
    if (!this.sheet || !(body.material instanceof THREE.MeshLambertMaterial)) return
    const original = body.material
    const painted = original.clone()
    const key = original.customProgramCacheKey()
    painted.customProgramCacheKey = () => key + '|road-number'
    const axis = new THREE.Vector2(shoulder.x - hip.x, shoulder.y - hip.y)
    const length = axis.length()
    axis.normalize()
    const frame = new THREE.Vector4(hip.x, hip.y, axis.x, axis.y)
    const numbers = new THREE.InstancedBufferAttribute(new Float32Array(body.instanceMatrix.count), 1)
    body.geometry.setAttribute('aDossard', numbers)
    painted.onBeforeCompile = (sh, renderer) => {
      original.onBeforeCompile(sh, renderer)
      sh.uniforms.bibAtlas = { value: this.sheet }
      sh.uniforms.bibFrame = { value: frame }
      sh.uniforms.bibHeight = { value: 0.61 * length }
      sh.vertexShader =
        `
        attribute float aDossard;
        uniform vec4 bibFrame;
        uniform float bibHeight;
        varying vec3 vPaper;
        flat varying vec2 vNumber;
      ` +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        vec2 p = position.xy - bibFrame.xy;
        vPaper = vec3(position.z / 0.216, (dot(p,bibFrame.zw)-bibHeight)/0.162,
                      dot(p,vec2(-bibFrame.w,bibFrame.z)));
        vNumber = vec2(mod(aDossard,${grid}.),floor(aDossard/${grid}.));`,
        )
      sh.fragmentShader =
        `
        uniform sampler2D bibAtlas;
        varying vec3 vPaper;
        flat varying vec2 vNumber;
      ` +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec2 uvPaper = vec2(vPaper.x,-vPaper.y);
        vec2 widthPaper = max(fwidth(uvPaper),vec2(0.001));
        vec2 edgePaper = (0.5 - abs(uvPaper))/widthPaper;
        vec2 atlasUV = (vNumber + 0.5 + 0.92*uvPaper)/${grid}.;
        atlasUV.y = 1. - atlasUV.y;
        vec2 dxPaper = dFdx(atlasUV), dyPaper = dFdy(atlasUV);
        float paper = clamp(min(edgePaper.x,edgePaper.y)+0.5,0.,1.);
        if (vPaper.z > .046 && paper > 0.) {
          vec3 printColour = textureGrad(bibAtlas,atlasUV,dxPaper,dyPaper).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb,printColour,paper);
        }`,
        )
    }
    body.material = painted
    this.materials.add(painted)
    return (slot: number, id: number) => {
      const index = Math.abs(id) % (grid * grid)
      if (numbers.getX(slot) === index) return
      numbers.setX(slot, index)
      numbers.needsUpdate = true
    }
  }

  dispose() {
    this.sheet?.dispose()
    for (const mat of this.materials) mat.dispose()
  }
}
