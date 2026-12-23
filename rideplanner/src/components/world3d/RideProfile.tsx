import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { Track } from '@terrae/engine/routes'
import { PROFILE_H, PROFILE_SAMPLES, PROFILE_W, profileShape } from './ride-profile'

/**
 * The route's elevation profile along the bottom bar, like a race broadcast: the road ridden in
 * magenta, the road ahead in white with its steep stretches orange, a marker where the rider is.
 * `atM` is the rider's distance along the track
 */
export function RideProfile({ track, atM, className = '' }: { track: Track; atM: number; className?: string }) {
  const { t } = useTranslation()
  const shape = useMemo(() => profileShape(track), [track])
  const clip = `ride-profile-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
  const frac = track.total > 0 ? Math.min(1, Math.max(0, atM / track.total)) : 0
  const k = frac * (PROFILE_SAMPLES - 1)
  const k0 = Math.floor(k)
  const k1 = Math.min(PROFILE_SAMPLES - 1, k0 + 1)
  const dotY = shape.ys[k0] + (shape.ys[k1] - shape.ys[k0]) * (k - k0)
  return (
    <div
      role="img"
      aria-label={t('world3d.profile', { done: (atM / 1000).toFixed(1), total: (track.total / 1000).toFixed(1) })}
      data-testid="world3d-profile"
      className={`relative ${className}`}
    >
      <svg viewBox={`0 0 ${PROFILE_W} ${PROFILE_H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <rect x="0" y="-10" width={frac * PROFILE_W} height={PROFILE_H + 20} />
          </clipPath>
        </defs>
        <path d={shape.area} fill="rgba(255,255,255,0.10)" />
        <path d={shape.line} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <path d={shape.steep} fill="none" stroke="#f08a24" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        <g clipPath={`url(#${clip})`}>
          <path d={shape.area} fill="#c8175f" fillOpacity="0.55" />
          <path d={shape.line} fill="none" stroke="#ff5aa8" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </g>
      </svg>
      {/* The rider: a hairline down to the floor and a dot on the road (HTML, so the dot stays round) */}
      <div className="absolute bottom-0 w-px bg-white/70 -translate-x-1/2" style={{ left: `${frac * 100}%`, top: `${dotY}%` }} aria-hidden="true" />
      <div
        className="absolute w-2.5 h-2.5 rounded-full bg-white ring-2 ring-[#e0187a] -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${frac * 100}%`, top: `${dotY}%` }}
        aria-hidden="true"
      />
    </div>
  )
}
