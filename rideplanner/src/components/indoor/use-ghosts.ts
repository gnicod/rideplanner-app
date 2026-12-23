import { useEffect, useMemo, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import type { ElevationPoint } from '../../types'
import { riderFrom, type Effort } from '../../lib/ride-time'
import { readGuestFtpW } from '../../lib/race/adaptive-ftp'
import { estimatedTrack, hasDistinctBest, pickPrevious, trackFromRide, type GhostKind, type GhostTrack, type PreviousMode, type RideCandidate } from '../../lib/indoor/ghosts'
import { doneRidesFor } from '../../lib/indoor/ride-store'
import { accountRides, type TokenGetter } from '../../lib/indoor/ride-sync'

export interface EstimateInfo {
  /** The planner's effort preset (Endurance / Tempo / Race) */
  effort: Effort
  /** No FTP on the account: the planner's default rider */
  isDefault: boolean
  /** Explicit profile/guest FTP (W), or null when empty */
  profileFtpW: number | null
  ftpW: number
  wkg: number
  kg: number
  cda: number
  intentPct: number
}

export interface Ghosts {
  previous: RideCandidate | null
  hasBest: boolean
  mode: PreviousMode
  setMode(m: PreviousMode): void
  showPrevious: boolean
  setShowPrevious(v: boolean): void
  showEstimated: boolean
  setShowEstimated(v: boolean): void
  estimate: EstimateInfo
  /** The ghosts to race, main first */
  tracks(): GhostTrack[]
  main: GhostKind
  setMain(k: GhostKind): void
}

/**
 * Ghost candidates for this route (spec D1, D2): my finished rides on this device and on the
 * account (one copy each), "Estimated you" from the planner's model, and the rider's choices
 */
export function useGhosts(points: ElevationPoint[], key: string, getToken: TokenGetter, startM: number, refresh: number): Ghosts {
  const currentUser = useRouteStore((s) => s.currentUser)
  const effort = useRouteStore((s) => s.rideEffort)
  const position = useRouteStore((s) => s.ridePosition)
  const [cands, setCands] = useState<RideCandidate[]>([])
  const [mode, setMode] = useState<PreviousMode>('last')
  const [showPrevious, setShowPrevious] = useState(true)
  const [showEstimated, setShowEstimated] = useState(true)
  const [main, setMain] = useState<GhostKind>('previous')

  useEffect(() => {
    let live = true
    void (async () => {
      const local = await doneRidesFor(key)
      const remote = await accountRides(key, getToken)
      const seen = new Set(local.map((r) => r.id))
      const list: RideCandidate[] = local.map((r) => ({ id: r.id, startedAt: r.startedAt, difficulty: r.difficulty, track: trackFromRide(r) }))
      for (const r of remote) {
        if (seen.has(r.clientId)) continue
        list.push({ id: r.clientId, startedAt: Date.parse(r.startedAt), difficulty: r.difficulty, track: { kind: 'previous', d: r.track.d, t: r.track.t } })
      }
      if (live) setCands(list)
    })()
    return () => { live = false }
  }, [key, getToken, refresh])

  const guestFtpW = currentUser ? null : readGuestFtpW()
  const profileFtpW = currentUser
    ? (currentUser.ftpW && currentUser.ftpW > 0 ? Math.round(currentUser.ftpW) : null)
    : guestFtpW
  const riderInput = useMemo(
    () => (currentUser ? currentUser : guestFtpW ? { ftpW: guestFtpW } : null),
    [currentUser, guestFtpW],
  )
  const rider = useMemo(() => riderFrom(riderInput, { effort, position }), [riderInput, effort, position])
  const estimated = useMemo(() => estimatedTrack(points, rider), [points, rider])
  const end = points.length ? points[points.length - 1].distance : 0
  const previous = pickPrevious(cands, startM, end, mode)
  const hasBest = hasDistinctBest(cands, startM, end)
  const estimate: EstimateInfo = {
    effort,
    isDefault: profileFtpW === null,
    profileFtpW,
    ftpW: Math.round(rider.ftpWkg * rider.weightKg),
    wkg: rider.ftpWkg,
    kg: rider.weightKg,
    cda: rider.cda,
    intentPct: Math.round(rider.ftpFraction * 100),
  }
  const tracks = () => {
    const out: GhostTrack[] = []
    if (showPrevious && previous) out.push(previous.track)
    if (showEstimated) out.push(estimated)
    return main === 'estimated' ? out.reverse() : out
  }
  return { previous, hasBest, mode, setMode, showPrevious, setShowPrevious, showEstimated, setShowEstimated, estimate, tracks, main, setMain }
}
