import { describe, expect, it } from 'vitest'
import { profileTargets } from './profile-step'
import { rideWorkout, SESSIONS } from './ride-workouts'
import { fitWorkout } from './workout-duration'

describe('workout bar targets', () => {
  it('uses the prescribed watts, cadence range and adjusted step duration', () => {
    const plan = rideWorkout('form', 'Cadence', 200)!
    expect(profileTargets(fitWorkout(plan, 30).steps[1])).toEqual({
      power: '130 W', cadence: '90–100 rpm', duration: '5 min',
    })
    expect(profileTargets(plan.steps[1], undefined, 0.9).power).toBe('117 W')
  })

  it('uses FTP for library previews and percentages without FTP', () => {
    const ramp = SESSIONS.progressive.steps[0]
    expect(profileTargets(ramp, 200).power).toBe('110 → 144 W')
    expect(profileTargets(ramp)).toEqual({ power: '55 → 72% FTP', cadence: null, duration: '60 min' })
  })

  it('keeps seconds and avoids prescribing power for free riding', () => {
    const step = { ...SESSIONS.form.steps[0], kind: 'freeride' as const, durationSec: 75 }
    expect(profileTargets(step, 200)).toEqual({ power: null, cadence: null, duration: '1 min 15 s' })
    expect(profileTargets({ ...step, durationSec: 30 }).duration).toBe('30 s')
  })
})
