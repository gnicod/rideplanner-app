import { legacyRecorder } from '../shared/legacy-recording'
import type { Ride } from './entities/ride.entity'

// Use server receipt time too. Backdating a newly submitted ride must never
// turn an unmarked session into a pre-migration recording.
export function legacyCandidate(r: Ride) {
  return !r.finishedTrainer && legacyRecorder(r.clientId, r.routeKey, +r.startedAt, +r.createdAt)
}

export function recordedPower(r: Ride): 'measured' | 'missing' | 'unverified' {
  const track = r.track
  const n = track?.t?.length
  if (!(r.movingS > 0) || !(n >= 2) || !Number.isFinite(+r.startedAt) ||
      [track.t, track.ts, track.d, track.speed, track.w, track.rpm].some(a =>
        !Array.isArray(a) || a.length !== n || !a.every(Number.isFinite))) return 'unverified'
  if (!r.finishedTrainer) {
    if (!legacyCandidate(r) || track.t[0] !== 0 || track.ts[0] !== 0 ||
        track.t[n - 1] !== r.movingS || track.ts[n - 1] < r.movingS - 0.1 ||
        +r.startedAt + track.ts[n - 1] * 1000 > +r.createdAt + 1000 ||
        Math.abs(track.d[n - 1] - track.d[0] - r.distanceM) > 0.1 ||
        track.w.some(w => !Number.isInteger(w) || w < -1 || w >= 65535) ||
        track.t.some((t, i) => i > 0 && (t < track.t[i - 1] || t - track.t[i - 1] > 2.01 ||
          track.ts[i] < track.ts[i - 1]))) return 'unverified'
  }
  return track.w.some(w => w > 0) ? 'measured' : 'missing'
}
