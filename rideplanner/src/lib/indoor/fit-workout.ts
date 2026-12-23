import { fitCrc } from './fit-activity'
import type { IndoorWorkout } from './workout'

// FIT workout (global messages 0, 26, 27). Convert ramps to steps of at most
// one minute, preserving the original duration even for partial minutes.
export function fitWorkout(workout: IndoorWorkout, now = Date.now()) {
  const data: number[] = []
  const u16 = (n: number) => [n & 255, (n >>> 8) & 255]
  const u32 = (n: number) => [...u16(n), ...u16(n >>> 16)]
  const definition = (local: number, global: number, fields: number[]) =>
    data.push(64 + local, 0, 0, ...u16(global), fields.length / 3, ...fields)
  const steps = workout.steps.flatMap(step => {
    const n = step.wattsStart === step.wattsEnd ? 1 : Math.ceil(step.durationSec / 60)
    return Array.from({ length: n }, (_, i) => ({
      seconds: Math.round(step.durationSec * (i + 1) / n) - Math.round(step.durationSec * i / n),
      watts: Math.round(step.wattsStart + (step.wattsEnd - step.wattsStart) * (i + 0.5) / n),
      intensity: step.kind === 'warmup' ? 2 : step.kind === 'cooldown' ? 3 : step.kind === 'off' ? 4 : 0,
      open: step.kind === 'freeride',
    }))
  })
  const stamp = Math.floor(now / 1000) - 631065600
  definition(0, 0, [0,1,0, 1,2,132, 2,2,132, 3,4,140, 4,4,134])
  data.push(0, 5, ...u16(255), ...u16(1), ...u32(stamp), ...u32(stamp))
  definition(1, 26, [4,1,0, 6,2,132, 8,32,7])
  const name = new Uint8Array(32)
  new TextEncoder().encodeInto(workout.name || 'RidePlanner', name.subarray(0, 31))
  data.push(1, 2, ...u16(steps.length), ...name)
  definition(2, 27, [254,2,132, 1,1,0, 2,4,134, 3,1,0, 4,4,134, 5,4,134, 6,4,134, 7,1,0])
  for (const [i, step] of steps.entries()) {
    // Absolute power uses a 1000 W offset. Target type 2 is open.
    data.push(2, ...u16(i), 0, ...u32(step.seconds * 1000), step.open ? 2 : 4, ...u32(0),
      ...u32(step.open ? 0 : 1000 + Math.max(1, step.watts - 5)), ...u32(step.open ? 0 : 1005 + step.watts), step.intensity)
  }
  const bytes = new Uint8Array(data.length + 16)
  bytes.set([14, 0x20, ...u16(2132), ...u32(data.length), 46, 70, 73, 84])
  bytes.set(u16(fitCrc(bytes.subarray(0, 12))), 12)
  bytes.set(data, 14)
  bytes.set(u16(fitCrc(bytes.subarray(0, -2))), bytes.length - 2)
  return bytes
}
