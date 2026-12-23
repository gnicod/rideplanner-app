import type { Object3D } from 'three'

/** Only ambient road users are tagged as traffic. Race convoy meshes stay visible. */
export function raceTraffic(scene: Object3D) {
  const hidden = new Set<Object3D>()
  return (racing: boolean) => {
    if (racing) {
      scene.traverse(obj => {
        if (obj.userData.kind === 'traffic' && obj.visible) {
          hidden.add(obj)
          obj.visible = false
        }
      })
    } else {
      for (const obj of hidden) obj.visible = true
      hidden.clear()
    }
  }
}
