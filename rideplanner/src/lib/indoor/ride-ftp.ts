import { MAX_FTP_W, MIN_FTP_W } from '../race/adaptive-ftp'
import { PowerWindows } from './power-bests'
import type { RideSample } from './recorder'

/** Profile suggestions require a full continuous 20 minutes, even in adaptive races. */
export function rideFtp(samples: readonly Pick<RideSample, 'ts' | 'w'>[], saved: number | null): number | null {
  const windows = new PowerWindows()
  windows.update(samples)
  const ftp = Math.round(windows.peakWatts(20 * 60) * 0.95)
  if (ftp < MIN_FTP_W || ftp > MAX_FTP_W || ftp <= (saved ?? 0)) return null
  return ftp
}
