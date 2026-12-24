import { Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { buildCoastalRoadSamples, buildRoadAndBridge, roadGradeAt, type RoadSample } from '../../world-test/src/landscape'

it('samples the actual slope at both ends of a looping animation', () => {
  const road: RoadSample[] = [0, 5, 11].map(s => ({ x: s, z: 0, y: 30 + .08 * s, tx: 1, tz: 0, bridge: false, s }))
  for (const s of [0, .1, 5, 10.9, 11]) expect(roadGradeAt(road, s)).toBeCloseTo(.08, 7)
})

it('keeps the deck and approach under the upward-facing riding surface', () => {
  const road = buildCoastalRoadSamples()
  const { roadMesh, bridgeMesh } = buildRoadAndBridge(road)
  const start = road.find(p => p.bridge)!.s
  const end = road.filter(p => p.bridge).at(-1)!.s
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  try {
    let count = 0
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i]
      if (a.s < start - 14 || b.s > end) continue
      for (const lane of [-1.45, 1.45]) {
        ray.ray.origin.set((a.x + b.x) / 2 - lane * a.tz, a.y + 10, (a.z + b.z) / 2 + lane * a.tx)
        const hit = ray.intersectObjects([roadMesh, bridgeMesh], false)[0]
        expect(hit?.object === roadMesh).toBe(true)
        expect(hit.point.y).toBeCloseTo((a.y + b.y) / 2 + .078, 2)
        count++
      }
    }
    expect(count).toBeGreaterThan(8)
  } finally {
    for (const mesh of [roadMesh, bridgeMesh]) {
      mesh.geometry.dispose()
      for (const material of [mesh.material].flat()) material.dispose()
    }
  }
})
