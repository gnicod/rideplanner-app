import type { Object3D } from 'three'

// Race props remain attached through time trials and the podium, even
// when there is no bunch in view. Workouts can use a racer as a pacer,
// so a field alone implies a race only outside the ride UI.
export function raceRoadClosed(
  requested: (() => boolean) | undefined,
  field: unknown,
  props: unknown,
  preview = false,
) {
  return preview || !!props || (requested?.() ?? !!field)
}

// World v2 owns its traffic. These two root batches exist before the
// race rig is created and survive cell swaps. Leave race vehicles,
// race fans and parked roadside scenery alone.
export function raceRoadVisibility(scene: Object3D) {
  const batches = scene.children.filter(o =>
    o.userData.kind === 'traffic' ||
    (o.name === 'cyclists' && o.children.some(c => c.userData.kind === 'cyclists')))
  const restore = new Map<Object3D, boolean>()
  let closed = false
  return (next: boolean) => {
    if (closed === next) return
    closed = next
    if (closed) {
      for (const batch of batches) {
        restore.set(batch, batch.visible)
        batch.visible = false
      }
    } else {
      for (const [batch, visible] of restore) batch.visible = visible
      restore.clear()
    }
  }
}
