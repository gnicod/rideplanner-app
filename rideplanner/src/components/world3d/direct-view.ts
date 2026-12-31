import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Full post already resolves the scene before drawing a single textured
// rectangle to the screen. A multisampled canvas only repeats that last
// pixel write. Pay for geometric MSAA when a view actually bypasses post,
// including the two independently framed halves of a broadcast duel.
export function directView(renderer: THREE.WebGLRenderer, scene: THREE.Scene, multisample: boolean) {
  let target: THREE.WebGLRenderTarget | undefined
  let copy: FullScreenQuad | undefined
  function release() {
    if (!target || !copy) return
    target.dispose()
    copy.material.dispose()
    copy.dispose()
    target = copy = undefined
  }
  function draw(camera: THREE.Camera, half = false) {
    if (!multisample) {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      return
    }
    const canvas = renderer.domElement
    const width = half ? Math.ceil(canvas.width / 2) : canvas.width
    if (!target || !copy) {
      target = new THREE.WebGLRenderTarget(width, canvas.height, {
        samples: Math.min(4, renderer.capabilities.maxSamples),
        resolveDepthBuffer: false,
        colorSpace:
          renderer.outputColorSpace === THREE.LinearSRGBColorSpace ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace,
      })
      copy = new FullScreenQuad(
        new THREE.MeshBasicMaterial({
          map: target.texture,
          toneMapped: false,
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
        }),
      )
    }
    target.setSize(width, canvas.height)
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    // Rebinding the screen restores its viewport and scissor.
    renderer.setRenderTarget(null)
    copy.render(renderer)
  }
  return { draw, release }
}
