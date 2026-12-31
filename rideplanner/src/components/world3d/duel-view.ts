import { PerspectiveCamera, Vector2, Vector4, type Scene, type WebGLRenderer } from 'three'
import { tangentAt, type Track } from '@terrae/engine/routes'
import { racerPose, RACER_DRAW_M, type RaceRacerPosition } from '../../lib/world3d/ghost-riders'

/** Both subjects must actually be on the rendered road. No second simulation or second WebGL context. */
export function createDuelView(track: Track, renderer: WebGLRenderer, scene: Scene,
  direct?: (camera: PerspectiveCamera, half: boolean) => void,
) {
  const lens = new PerspectiveCamera(38, 1, 0.25, 125000)
  const viewport = new Vector4()
  const scissor = new Vector4()
  const size = new Vector2()
  return (racers: readonly RaceRacerPosition[] | null, us: number) => {
    const duel = racers?.[0]?.cameraCue?.duel
    if (!duel || !racers) return false
    const subjects = duel.map((id) => racers.find((r) => r.id === id))
    if (subjects.some((r) => !r || r.distanceM - us > RACER_DRAW_M.ahead || us - r.distanceM > RACER_DRAW_M.behind)) return false
    renderer.getSize(size)
    if (size.x < size.y) return false
    const half = Math.floor(size.x / 2)
    lens.aspect = half / size.y
    lens.updateProjectionMatrix()
    renderer.getViewport(viewport)
    renderer.getScissor(scissor)
    const test = renderer.getScissorTest()
    const target = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(null)
      renderer.setScissorTest(true)
      subjects.forEach((r, i) => {
        if (!r) return
        const at = racerPose(track, r.distanceM, r.lane)
        const [dx, dz] = tangentAt(track, at.s, 4)
        lens.position.set(at.x + dx * 5, at.y + 1.65 + 5 * Math.sin(at.pitch), at.z + dz * 5)
        lens.lookAt(at.x, at.y + 1, at.z)
        const x = i * half
        const width = i ? size.x - x : half
        renderer.setViewport(x, 0, width, size.y)
        renderer.setScissor(x, 0, width, size.y)
        if (direct) direct(lens, true)
        else renderer.render(scene, lens)
      })
    } finally {
      renderer.setViewport(viewport)
      renderer.setScissor(scissor)
      renderer.setScissorTest(test)
      renderer.setRenderTarget(target)
    }
    return true
  }
}
