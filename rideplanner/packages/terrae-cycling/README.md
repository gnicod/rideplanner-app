# @terrae/cycling

This package implements Terrae's route plugin. It owns the power and speed model, bike vehicle, rider rig, clothing, ambient cyclists, ride HUD updates and camera controls. RidePlanner supplies the race rig, device input and storage.

Use `physics` for time estimates, `riding` for speed, climbs and equipment, and `riders` for rider meshes. For the asynchronous engine entry, provide the plugin explicitly.

```ts
import { createEngine, type RoutePoint, type WorldV2Options } from '@terrae/engine'
import { cyclingPlugin } from './renderer'

export async function mount(stage: HTMLElement, points: RoutePoint[], options: WorldV2Options) {
  const ride = await createEngine(stage, { mode: 'route', points, options, plugin: cyclingPlugin() })
  return () => ride.handle.dispose()
}
```

The synchronous `buildWorldV2` adapter in `renderer` supplies the plugin and accepts an optional rider kit. The caller manages model downloads for this path. RidePlanner uses it when the loading screen has already prepared the assets.

Run `npx vitest run packages/terrae-cycling` from RidePlanner. Regenerate rider accessories with `blender --background --factory-startup --python tools/ride-rider.py`.
