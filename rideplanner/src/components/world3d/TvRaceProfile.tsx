import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { Track } from '@terrae/engine/routes'
import { jerseyColours } from '../../lib/race/jerseys'
import { slateGap } from '../../lib/race/props'
import type { ProfileGroup, ProfileRacer } from '../../lib/race/race-view'
import { PROFILE_H, PROFILE_W, profileMarkers, profileShape, profileYAt } from './ride-profile'
import type { HudLayout } from './strip-style'
import { layoutBroadcastPins, tvDistance } from './tv-race-profile'

const GROUP_KEY = {
  break: 'raceMode.breakGroup',
  chase: 'raceMode.chaseGroup',
  peloton: 'raceMode.pelotonGroup',
  gruppetto: 'raceMode.gruppettoGroup',
} as const

function fmtKm(m: number): string {
  const k = m / 1000
  return Number.isInteger(Math.round(k * 10) / 10) ? String(Math.round(k)) : k.toFixed(1)
}

/**
 * Tour de France (ASO / France TV) broadcast lower-third "Race situation" graphic shown during
 * active TV camera shots in races: sharp charcoal + Tour Yellow palette, condensed display type,
 * compact 2-part split callout flags with short diagonal chamfer stems, and a Tour Yellow
 * mountain silhouette with altitude guides and km ticks.
 */
export function TvRaceProfile({
  track,
  atM,
  toGoM,
  groups,
  racers,
  title,
  alongsideBoard = false,
  isTimeTrial = false,
  layout,
}: {
  track: Track
  atM: number
  toGoM: number
  groups: readonly ProfileGroup[]
  racers: readonly ProfileRacer[]
  title?: string
  alongsideBoard?: boolean
  isTimeTrial?: boolean
  layout: HudLayout
}) {
  const { t } = useTranslation()
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, '')
  const clipId = `tv-rp-clip-${uid}`
  const gradAheadId = `tv-rp-ahead-${uid}`
  const gradDoneId = `tv-rp-done-${uid}`
  const shape = useMemo(() => profileShape(track), [track])
  const { minAlt, maxAlt } = useMemo(() => {
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < track.n; i++) {
      const a = track.y[i] + track.baseAlt
      if (a < lo) lo = a
      if (a > hi) hi = a
    }
    return Number.isFinite(lo) ? { minAlt: lo, maxAlt: hi } : { minAlt: 0, maxAlt: 0 }
  }, [track])

  const pins = useMemo(
    () =>
      layoutBroadcastPins(groups, track.total, shape.ys, {
        maxPins: layout === 'portrait' ? 3 : layout === 'landscape' ? 4 : 5,
        boxFrac: layout === 'portrait' ? 0.24 : layout === 'landscape' ? 0.175 : 0.135,
      }),
    [groups, track.total, shape.ys, layout],
  )
  const bgMarkers = useMemo(
    () => (racers.length ? profileMarkers(racers, track.total, shape.ys) : []),
    [racers, track.total, shape.ys],
  )

  const frac = track.total > 0 ? Math.min(1, Math.max(0, atM / track.total)) : 0
  const dotY = profileYAt(shape.ys, frac)
  const widthClass = alongsideBoard ? 'w-full min-w-0 mb-2' :
    layout === 'tv'
      ? 'w-[min(100%-1.5rem,60rem)] mb-2'
      : layout === 'landscape'
        ? 'w-[min(100%-1.5rem,44rem)] mb-1.5'
        : 'w-[calc(100%-1rem)] mb-1.5'

  const ticks = [0, 0.25, 0.5, 0.75, 1]

  return (
    <section
      data-testid="tv-race-profile"
      aria-label={t('raceMode.raceSituation')}
      className={`pointer-events-none rounded-[3px] border-t-2 border-[#FFD200] bg-gradient-to-t from-[rgba(10,12,17,0.94)] via-[rgba(13,16,22,0.86)] to-[rgba(13,16,22,0.70)] shadow-[0_12px_36px_rgba(0,0,0,0.65)] text-[#f6f7fa] tabular-nums overflow-hidden ${widthClass}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 rounded-[2px] bg-[#FFD200] px-2 py-1 font-display text-[12px] font-extrabold uppercase leading-none tracking-[0.08em] text-[#111318]">
            {t('raceMode.raceSituation')}
          </span>
          {title && (
            <span className="min-w-0 truncate font-display text-[15px] font-bold uppercase leading-none tracking-[0.04em] text-white">
              {title}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-baseline gap-2.5 whitespace-nowrap font-display uppercase tabular-nums">
          <span className="flex items-baseline gap-1">
            <span className="text-[16px] font-extrabold leading-none text-[#FFD200]">{tvDistance(toGoM)}</span>
            <span className="text-[11px] font-semibold tracking-[0.08em] text-white/65">{t('world3d.toGo')}</span>
          </span>
          <span className="text-[12px] font-bold text-white/75">▲ {Math.round(maxAlt).toLocaleString()} m</span>
        </div>
      </div>

      {/* Body */}
      <div className="relative px-4 pt-2 pb-1.5">
        <div className={`relative ${layout === 'tv' ? 'h-[9.25rem]' : 'h-[8rem]'}`}>
          {/* Leader stems: straight vertical or crisp drop + direct diagonal chamfer */}
          <svg
            viewBox="0 0 1000 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible pointer-events-none"
            aria-hidden="true"
          >
            {pins.map((p) => {
              const xLabel = p.labelFrac * 1000
              const xAnchor = p.anchorFrac * 1000
              const yChipBottom = p.tier === 2 ? 14 : p.tier === 1 ? 29.5 : 45
              const yDot = 48 + (p.y / 100) * 52
              const yDrop = Math.min(yDot - 6, yChipBottom + 4)
              const isHead = !p.group.hasUser && (p.group.label === 'break' || p.group.gapS === 0)
              const stroke = p.group.hasUser
                ? '#ff5aa8'
                : isHead
                  ? '#FFD200'
                  : p.group.label === 'peloton'
                    ? 'rgba(255,255,255,0.75)'
                    : 'rgba(255,255,255,0.45)'
              const strokeWidth = p.group.hasUser ? 1.6 : isHead ? 1.4 : p.group.label === 'peloton' ? 1.2 : 1.1
              return Math.abs(xLabel - xAnchor) < 4 ? (
                <line
                  key={p.group.id}
                  x1={xAnchor}
                  y1={yChipBottom}
                  x2={xAnchor}
                  y2={yDot}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  vectorEffect="non-scaling-stroke"
                />
              ) : (
                <polyline
                  key={p.group.id}
                  points={`${xLabel},${yChipBottom} ${xLabel},${yDrop} ${xAnchor},${yDot}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          </svg>

          {/* Compact 2-part split broadcast callout flags */}
          {pins.map((p) => {
            const groupWord = t(GROUP_KEY[p.group.label])
            const isFront = p.group.gapS === 0
            const isHead = !p.group.hasUser && (p.group.label === 'break' || isFront)
            const isPeloton = !p.group.hasUser && p.group.label === 'peloton'
            const labelText = isTimeTrial && p.group.soloName
              ? p.group.soloName
              : p.group.soloName
                ? `${groupWord} · ${p.group.soloName}`
                : isPeloton
                  ? `${groupWord} · ${p.group.size}`
                  : `${groupWord} ${p.group.size}`
            const gapText = !isTimeTrial && groups.length === 1
              ? t('raceMode.allTogether')
              : isFront
                ? t('raceMode.inFront')
                : `+${slateGap(p.group.gapS)}`

            const topPct = p.tier === 2 ? '0%' : p.tier === 1 ? '15.5%' : '31%'
            const jerseySwatches = p.group.jerseys.length > 0 && (
              <span className="inline-flex items-center gap-[2px]" aria-hidden="true">
                {p.group.jerseys.map((j) => (
                  <span
                    key={j}
                    className="h-[10px] w-[4px] rounded-[1px] ring-1 ring-black/30"
                    style={{ backgroundColor: jerseyColours(p.group.jerseyPalette)[j] }}
                  />
                ))}
              </span>
            )

            return (
              <div
                key={p.group.id}
                data-testid="tv-profile-pin"
                data-group={p.group.label}
                data-user={p.group.hasUser ? 'true' : 'false'}
                className={`absolute -translate-x-1/2 ${p.group.hasUser ? 'z-20' : 'z-10'}`}
                style={{ left: `${p.labelFrac * 100}%`, top: topPct }}
              >
                <div className="inline-flex items-stretch overflow-hidden rounded-[2px] font-display uppercase leading-none tracking-[0.04em] whitespace-nowrap shadow-[0_2px_8px_rgba(0,0,0,0.65)] ring-1 ring-black/40">
                  {p.group.hasUser ? (
                    <>
                      <span className="inline-flex items-center gap-1 bg-[#e0187a] px-1.5 py-[3px] text-[12px] font-extrabold text-white">
                        {jerseySwatches}
                        {t('raceMode.you')}
                      </span>
                      {p.group.size > 1 && (
                        <span className="inline-flex items-center bg-[#181c26]/95 px-1.5 py-[3px] text-[12px] font-bold text-white/95">
                          {groupWord} {p.group.size}
                        </span>
                      )}
                      <span className="inline-flex items-center bg-white px-1.5 py-[3px] text-[12px] font-extrabold text-[#111318]">
                        {gapText}
                      </span>
                    </>
                  ) : isHead ? (
                    <>
                      <span className="inline-flex items-center gap-1 bg-[#FFD200] px-1.5 py-[3px] text-[12px] font-extrabold text-[#111318]">
                        {jerseySwatches}
                        {labelText}
                      </span>
                      <span className="inline-flex items-center bg-[#111318]/95 px-1.5 py-[3px] text-[12px] font-bold text-[#FFD200]">
                        {gapText}
                      </span>
                    </>
                  ) : isPeloton ? (
                    <>
                      <span className="inline-flex items-center gap-1 bg-[#f2f4f7] px-1.5 py-[3px] text-[12px] font-extrabold text-[#111318]">
                        {jerseySwatches}
                        {labelText}
                      </span>
                      <span className="inline-flex items-center bg-[#111318]/95 px-1.5 py-[3px] text-[12px] font-bold text-white">
                        {gapText}
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        className="inline-flex items-center gap-1 border-l-[3px] bg-[#222733]/95 px-1.5 py-[3px] text-[12px] font-bold text-white"
                        style={{ borderLeftColor: p.group.colour }}
                      >
                        {jerseySwatches}
                        {labelText}
                      </span>
                      <span className="inline-flex items-center bg-[#0d1016]/95 px-1.5 py-[3px] text-[12px] font-bold text-white/85">
                        {gapText}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )
          })}

          {/* Tour de France mountain silhouette zone */}
          <div className="absolute inset-x-0 bottom-0 h-[52%]">
            <svg
              viewBox={`0 0 ${PROFILE_W} ${PROFILE_H}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradAheadId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
                  <stop offset="100%" stopColor="rgba(255,255,255,0.03)" />
                </linearGradient>
                <linearGradient id={gradDoneId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(255,210,0,0.48)" />
                  <stop offset="100%" stopColor="rgba(255,210,0,0.06)" />
                </linearGradient>
                <clipPath id={clipId}>
                  <rect x="0" y="-10" width={frac * PROFILE_W} height={PROFILE_H + 20} />
                </clipPath>
              </defs>

              {/* Dashed elevation guide lines & baseline */}
              <line x1="0" y1="20" x2={PROFILE_W} y2="20" stroke="rgba(255,255,255,0.09)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
              <line x1="0" y1="60" x2={PROFILE_W} y2="60" stroke="rgba(255,255,255,0.09)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
              <line x1="0" y1={PROFILE_H} x2={PROFILE_W} y2={PROFILE_H} stroke="rgba(255,255,255,0.3)" vectorEffect="non-scaling-stroke" />

              {/* Ahead mountain */}
              <path d={shape.area} fill={`url(#${gradAheadId})`} />
              <path
                d={shape.line}
                fill="none"
                stroke="rgba(255,255,255,0.85)"
                strokeWidth="1.75"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
              <path
                d={shape.steep}
                fill="none"
                stroke="#ff6b1a"
                strokeWidth="2.2"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
              />

              {/* Ridden mountain (Tour Yellow) */}
              <g clipPath={`url(#${clipId})`}>
                <path d={shape.area} fill={`url(#${gradDoneId})`} />
                <path
                  d={shape.line}
                  fill="none"
                  stroke="#FFD200"
                  strokeWidth="2.25"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                />
              </g>
            </svg>

            {/* Right-aligned altitude reference labels */}
            <span className="pointer-events-none absolute right-1 top-0 font-display text-[10px] font-semibold leading-none text-white/45" aria-hidden="true">
              {Math.round(maxAlt)} m
            </span>
            <span className="pointer-events-none absolute bottom-0.5 right-1 font-display text-[10px] font-semibold leading-none text-white/45" aria-hidden="true">
              {Math.round(minAlt)} m
            </span>

            {/* Background dots for all active racers */}
            {bgMarkers.map((m) => (
              <div
                key={m.key}
                className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60"
                style={{ left: `${m.frac * 100}%`, top: `${m.y}%`, backgroundColor: m.colour }}
                aria-hidden="true"
              />
            ))}

            {/* Pinned non-user ridge markers */}
            {pins.map((p) => {
              if (p.group.hasUser) return null
              const isHead = p.group.label === 'break' || p.group.gapS === 0
              const isPeloton = p.group.label === 'peloton'
              return isHead ? (
                <div
                  key={p.group.id}
                  className="absolute z-10 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFD200] ring-1 ring-[#111318]"
                  style={{ left: `${p.anchorFrac * 100}%`, top: `${p.y}%` }}
                  aria-hidden="true"
                />
              ) : isPeloton ? (
                <div
                  key={p.group.id}
                  className="absolute z-10 h-2 w-3 -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-white ring-1 ring-[#111318]"
                  style={{ left: `${p.anchorFrac * 100}%`, top: `${p.y}%` }}
                  aria-hidden="true"
                />
              ) : (
                <div
                  key={p.group.id}
                  className="absolute z-10 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-white/85"
                  style={{ left: `${p.anchorFrac * 100}%`, top: `${p.y}%`, backgroundColor: p.group.colour }}
                  aria-hidden="true"
                />
              )
            })}

            {/* User exact position */}
            <div
              className="absolute bottom-0 z-20 w-px -translate-x-1/2 bg-white/80"
              style={{ left: `${frac * 100}%`, top: `${dotY}%` }}
              aria-hidden="true"
            />
            <div
              className="absolute z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-[#e0187a]"
              style={{ left: `${frac * 100}%`, top: `${dotY}%` }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Footer km ticks */}
        <div className="flex items-center justify-between pt-1 font-display text-[11px] font-semibold tracking-[0.04em] text-white/60 tabular-nums">
          {ticks.map((f) => {
            const label = f === 0 ? '0 km' : f === 1 ? `${fmtKm(track.total)} km` : fmtKm(track.total * f)
            return f === 1 ? (
              <span key={f} className="inline-flex items-center gap-1.5">
                <span>{label}</span>
                <span
                  aria-hidden="true"
                  className="inline-grid grid-cols-2 grid-rows-2 h-2.5 w-2.5 overflow-hidden rounded-[1px] ring-1 ring-white/30"
                >
                  <span className="bg-white" />
                  <span className="bg-[#111318]" />
                  <span className="bg-[#111318]" />
                  <span className="bg-white" />
                </span>
              </span>
            ) : (
              <span key={f}>{label}</span>
            )
          })}
        </div>
      </div>
    </section>
  )
}
