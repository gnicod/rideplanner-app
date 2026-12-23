import { describe, expect, it } from 'vitest'
import { buildTrack, localProjection } from '@terrae/engine/routes'
import { finishGeometry } from './race-props-scene'
import { crowdProximity } from '../../../packages/terrae-worlds/src/shared-scene/alpine-fans'
import { ambientStateFrom } from '../../lib/audio/ambient-state'
import { mixFor } from '../../lib/audio/ambient-mix'
import { DEFAULT_SOUND } from '../../lib/audio/sound-settings'

function ride(distanceM: number, finished = false) {
  return ambientStateFrom({
    hud: {
      distanceM, altitudeM: 0, speedKmh: 28, heading: 0, surfaceId: 0, tunnel: false,
      scape: 0, finished, roadsideCrowd: crowdProximity(distanceM, [50, 178]),
    },
    riding: false, powerW: 260, mood: null, sunElDeg: 47, season: 'summer', where: null, climbs: [], race: null,
  })
}

describe('roadside supporters', () => {
  it('anchors speech at front-row spectators behind opposite barriers', () => {
    const track = buildTrack([
      { lat: 46, lng: 6, elevation: 800, distance: 0 },
      { lat: 46, lng: 6.01, elevation: 800, distance: 773 },
    ], localProjection(6, 46))!
    const finish = finishGeometry(track, 720, 20, () => 0)
    try {
      expect(finish.callers).toHaveLength(2)
      const [left, right] = finish.callers
      expect(left.z).toBeLessThan(-4)
      expect(right.z).toBeGreaterThan(4)
      expect(right.s - left.s).toBeGreaterThan(100)
      expect(left.y).toBeGreaterThan(1.2)
    } finally {
      finish.solid.dispose()
      finish.textured.dispose()
    }
  })
  it('swells before the pass and falls away sooner behind, also after a jump', () => {
    expect(crowdProximity(10, [])).toBe(0)
    expect(ride(18).roadsideCrowd).toBe(0)
    expect(ride(34).roadsideCrowd).toBe(.5)
    expect(ride(50).roadsideCrowd).toBe(1)
    expect(ride(66).roadsideCrowd).toBeLessThan(.5)
    expect(ride(69).roadsideCrowd).toBe(0)
    expect(ride(178).roadsideCrowd).toBe(1)
  })
  it('respects finishing and the crowd slider without doubling the finish roar', () => {
    const near = ride(50)
    expect(mixFor(near, DEFAULT_SOUND).crowd.applause).toBeGreaterThan(0)
    expect(mixFor(ride(50, true), DEFAULT_SOUND).crowd.applause).toBe(0)
    const muted = mixFor(near, { ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, crowd: 0 } })
    expect(muted.crowd).toEqual({ roar: 0, applause: 0 })
    expect(muted.events.cheer.rate).toBe(0)
    expect(mixFor({ ...near, crowdRace: true, crowd: 1 }, DEFAULT_SOUND).crowd.roar).toBe(.5)
  })
})
