// Benchmark the real mixer with a fixed set of race and weather inputs. Let
// the course supply position, speed, acoustic shelter and spectator placement.
import { createAmbientEngine } from '../../src/lib/audio/ambient-engine'
import { ambientStateFrom } from '../../src/lib/audio/ambient-state'
import { DEFAULT_SOUND } from '../../src/lib/audio/sound-settings'

export async function rideSound(total, race, peloton, watts) {
  const ctx = new AudioContext()
  const engine = createAmbientEngine(ctx, DEFAULT_SOUND)
  try {
    await ctx.resume()
  } catch (e) {
    engine.dispose()
    throw e
  }
  let ticks = 0, near = 0, start = 0
  return {
    onHud(hud) {
      const state = ambientStateFrom({
        hud, riding: hud.speedKmh > 0, powerW: watts,
        season: 'summer', where: { band: 'alpine', biome: 'oceanic' },
        sunElDeg: 50, mood: null, climbs: [],
        race: race ? { finishM: total, motoM: null, carM: null, done: false, peloton: peloton ? 0.48 : 0 } : null,
      })
      engine.update(state)
      ticks++
      if (hud.stageAudience?.nearby > 0) near++
    },
    begin() {
      ticks = near = 0
      start = ctx.currentTime
    },
    result() {
      const seconds = ctx.currentTime - start
      if (!ticks || !engine.status().running || ctx.state !== 'running' || seconds <= 0)
        throw Error('Audio did not advance during the benchmark')
      return { ticks, seconds, near, voices: engine.status().voices }
    },
    dispose() { engine.dispose() },
  }
}
