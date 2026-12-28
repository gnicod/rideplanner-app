import { canSync } from '../access'
import type { RideRecord } from './recorder'
import { sensorRecording, uploadRide, type TokenGetter } from './ride-sync'
import { stravaJob, stravaStatus } from './strava'

// A stage can leave the screen immediately. Keep submission independent of React,
// and let the summary wait for the POST before reading the server's job state.
const pending = new Map<string, Promise<void>>()
export const pendingStravaUpload = (id: string) => pending.get(id)

async function submit(ride: RideRecord, token: TokenGetter, language: string) {
  const status = await stravaStatus(token)
  if (!status?.enabled || !status.connected || !canSync(ride.owner)) return
  const job = await stravaJob(token, ride.id, false, language)
  if (job?.phase !== 'ready' || !canSync(ride.owner)) return
  await stravaJob(token, ride.id, true, language, job.description)
}

// Only new finishes qualify. Opening history, reconnecting or replaying the
// account's offline queue must never publish an old activity.
export async function uploadFinishedRide(ride: RideRecord, token: TokenGetter, language: string) {
  const fresh = !ride.upload
  const status = await uploadRide(ride, token)
  const samples = ride.samples
  if (fresh && status === 'saved' && sensorRecording(ride) && samples.length > 1 &&
      samples[samples.length - 1].mt > samples[0].mt && !pending.has(ride.id)) {
    const task = submit(ride, token, language)
      .catch(() => { /* Keep the saved ride available for manual upload. */ })
      .finally(() => pending.delete(ride.id))
    pending.set(ride.id, task)
  }
  return status
}
