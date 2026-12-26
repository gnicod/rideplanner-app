import { describe, expect, it } from 'vitest'
import { ASPHALT_CRR, TrackFollower, idleInput, type Track } from '@terrae/engine/simulation'
import { BIKE_MASS, CRR, G, MIN_SPEED_MS, speedAtPower } from '../engine/bike-physics'
import { BikeVehicle } from '../engine/bike-vehicle'
import { buildCornerTable, cornerCapAt, curvatureFromTrack } from './corners'
import {
  DEFAULT_SPEED_RIDER,
  MAX_RIDE_SPEED_MS,
  aeroTuckFactor,
  steadySpeed,
  stepSpeed,
} from './ride-speed'

function simulate(v0: number, power: number, grade: number, seconds: number, dt = 1 / 60, rider = DEFAULT_SPEED_RIDER) {
  let v = v0
  const n = Math.round(seconds / dt)
  for (let i = 0; i < n; i++) {
    v = stepSpeed(v, power, grade, dt, rider)
  }
  return v
}

function makeHairpinTrack(): Track {
  // Approach 400 m downhill straight at -7%, 180-deg hairpin of radius 18 m, then 400 m exit straight at -7%
  const pts: Array<{ x: number; z: number; y: number; s: number }> = []
  const step = 2
  const grade = -0.07
  let s = 0
  // Approach along +x
  for (let d = 0; d < 400; d += step) {
    pts.push({ x: d, z: 0, y: s * grade, s })
    s += step
  }
  // Semicircle hairpin (R = 18 m, center at (400, 18), angle -pi/2 -> +pi/2)
  const r = 18
  const arcLen = Math.PI * r
  const arcSteps = Math.ceil(arcLen / step)
  for (let i = 0; i <= arcSteps; i++) {
    const t = i / arcSteps
    const ang = -Math.PI / 2 + t * Math.PI
    const x = 400 + r * Math.cos(ang)
    const z = r + r * Math.sin(ang)
    if (i > 0) s += Math.hypot(x - pts[pts.length - 1].x, z - pts[pts.length - 1].z)
    pts.push({ x, z, y: s * grade, s })
  }
  // Exit along -x
  for (let d = step; d <= 400; d += step) {
    const x = 400 - d
    const z = 2 * r
    s += step
    pts.push({ x, z, y: s * grade, s })
  }
  const n = pts.length
  const total = pts[n - 1].s
  return {
    n,
    s: Float64Array.from(pts, p => p.s),
    x: Float64Array.from(pts, p => p.x),
    z: Float64Array.from(pts, p => p.z),
    y: Float64Array.from(pts, p => p.y),
    baseAlt: 1000,
    total,
    truncated: false,
    routeTotal: total,
  }
}

describe('freewheel physics (speedAtPower)', () => {
  it('returns freewheel terminal speed at 0 W on a descent instead of MIN_SPEED_MS', () => {
    const m = DEFAULT_SPEED_RIDER.weightKg + BIKE_MASS
    const b = m * G * (-0.06 + CRR)
    const v = speedAtPower(0, b, 0, DEFAULT_SPEED_RIDER.cda)
    // sqrt(2 * 78 * 9.81 * 0.056 / (1.2 * 0.32)) ≈ 14.92 m/s
    expect(v).toBeGreaterThan(14.5)
    expect(v).toBeLessThan(15.3)
  })

  it('still returns MIN_SPEED_MS at 0 W on flat or climb', () => {
    const m = DEFAULT_SPEED_RIDER.weightKg + BIKE_MASS
    expect(speedAtPower(0, m * G * CRR, 0, DEFAULT_SPEED_RIDER.cda)).toBe(MIN_SPEED_MS)
    expect(speedAtPower(0, m * G * (0.05 + CRR), 0, DEFAULT_SPEED_RIDER.cda)).toBe(MIN_SPEED_MS)
  })
})

describe('aeroTuckFactor', () => {
  it('equals 1 on flats, climbs, and slow speeds', () => {
    expect(aeroTuckFactor(15, 0, 200)).toBe(1)
    expect(aeroTuckFactor(15, 0.05, 200)).toBe(1)
    expect(aeroTuckFactor(7, -0.08, 0)).toBe(1)
  })

  it('reduces drag on fast descents, more when coasting than pedaling', () => {
    const pedaling = aeroTuckFactor(16, -0.07, 200)
    const coasting = aeroTuckFactor(16, -0.07, 0)
    expect(pedaling).toBeLessThan(1)
    expect(pedaling).toBeCloseTo(0.88, 3)
    expect(coasting).toBeLessThan(pedaling)
    expect(coasting).toBeCloseTo(0.78, 3)
  })
})

describe('Newtonian inertia (stepSpeed)', () => {
  it('coasting on a -7% descent accelerates to realistic aero-tuck terminal speed (~62–68 km/h)', () => {
    const vStart = 8
    const vAfter10 = simulate(vStart, 0, -0.07, 10)
    expect(vAfter10).toBeGreaterThan(vStart)
    const vTerm = simulate(vStart, 0, -0.07, 120)
    const kmh = vTerm * 3.6
    expect(kmh).toBeGreaterThan(60)
    expect(kmh).toBeLessThan(69)
    expect(vTerm).toBeCloseTo(steadySpeed(0, -0.07), 1)
  })

  it('coasting on flat from 36 km/h keeps momentum and eventually stops without going negative', () => {
    const v5 = simulate(10, 0, 0, 5)
    expect(v5 * 3.6).toBeGreaterThan(30)
    const vStop = simulate(10, 0, 0, 150)
    expect(vStop).toBe(0)
  })

  it('carries momentum into a +5% climb from 65 km/h', () => {
    const v0 = 65 / 3.6
    const v5 = simulate(v0, 200, 0.05, 5)
    expect(v5 * 3.6).toBeGreaterThan(42)
    expect(v5).toBeLessThan(v0)
  })

  it('has no artificial 54 km/h cap: -10% descent reaches ~75–85 km/h governed by aero', () => {
    const vTerm = simulate(10, 0, -0.10, 120)
    const kmh = vTerm * 3.6
    expect(kmh).toBeGreaterThan(74)
    expect(kmh).toBeLessThan(86)
    expect(vTerm).toBeLessThan(MAX_RIDE_SPEED_MS)
  })

  it('is invariant to substepping dt=1.0 vs 60x dt=1/60', () => {
    const a = stepSpeed(10, 220, -0.05, 1.0)
    const b = simulate(10, 220, -0.05, 1.0, 1 / 60)
    expect(Math.abs(a - b)).toBeLessThan(0.05)
  })
})

describe('BikeVehicle corner braking', () => {
  it('brakes smoothly into a hairpin on a -7% descent and accelerates out without race vmax', () => {
    const track = makeHairpinTrack()
    const bike = new BikeVehicle(new TrackFollower(track), 0, 10)
    const input = idleInput(0)
    const ground = { gradeAt: () => -0.07, crrAt: () => ASPHALT_CRR }

    let speedBefore = 0
    let minApex = Infinity
    let exitSpeed = 0
    for (let i = 0; i < 60 * 90; i++) {
      bike.step(1 / 60, input, ground)
      const s = bike.live.s
      const kmh = bike.ridden.speed * 3.6
      if (s > 180 && s < 220) speedBefore = Math.max(speedBefore, kmh)
      if (s > 400 && s < 456) minApex = Math.min(minApex, kmh)
      if (s > 680 && s < 720) exitSpeed = Math.max(exitSpeed, kmh)
      if (bike.ended) break
    }
    expect(speedBefore).toBeGreaterThan(50)
    expect(minApex).toBeGreaterThan(25)
    expect(minApex).toBeLessThan(48)
    expect(exitSpeed).toBeGreaterThan(minApex + 10)
  })
})

describe('cornerCapAt interpolation', () => {
  it('interpolates smoothly between cells', () => {
    const track = makeHairpinTrack()
    const curv = curvatureFromTrack(track, 0, track.total)
    const table = buildCornerTable(track.total, curv, MAX_RIDE_SPEED_MS)
    expect(table).not.toBeNull()
    const a = cornerCapAt(table, 320, false, 1, MAX_RIDE_SPEED_MS)
    const mid = cornerCapAt(table, 330, false, 1, MAX_RIDE_SPEED_MS)
    const b = cornerCapAt(table, 340, false, 1, MAX_RIDE_SPEED_MS)
    expect(mid).toBeCloseTo((a + b) / 2, 3)
  })
})
