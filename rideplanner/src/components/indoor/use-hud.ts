import { useEffect, useMemo, useState } from 'react'
import type { ElevationPoint } from '../../types'
import { climbsFor } from '../../lib/climbs'
import type { HudData, IndoorHudFigures } from './IndoorHud'
import type { IndoorRide } from './use-indoor-ride'
import type { HudLayout } from '../world3d/strip-style'

/** Phone portrait, landscape phone or tablet, or TV / laptop (1024 px and up) */
function readLayout(): HudLayout {
  if (typeof window === 'undefined') return 'portrait'
  const w = window.innerWidth
  const h = window.innerHeight
  if (w >= 1024 && h >= 600) return 'tv'
  return w > h ? 'landscape' : 'portrait'
}

export function useHudLayout(): HudLayout {
  const [layout, setLayout] = useState(readLayout)
  useEffect(() => {
    const on = () => setLayout(readLayout())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return layout
}

export function useHudData(ride: IndoorRide, fig: IndoorHudFigures | null, points: ElevationPoint[]): HudData | null {
  const climbs = useMemo(() => climbsFor(points), [points])
  if (!fig) return null
  // Only a top this ride reaches: the world can end before the climb does (a capped track)
  const end = fig.distanceM + fig.toGoM
  const climb = climbs.find((c) => fig.distanceM >= c.startDist && fig.distanceM < c.endDist && c.endDist <= end)
  // Re-read the rolling 3 s power on every HUD frame (about 8 a second)
  return { fig, snap: ride.snap, power3s: ride.session.power3s(), difficulty: ride.difficulty, erg: ride.erg, toTopM: climb ? climb.endDist - fig.distanceM : null }
}
