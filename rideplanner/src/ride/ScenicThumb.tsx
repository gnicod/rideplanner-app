import { Compass, Mountain } from 'lucide-react'
import { scenicThumbUrl, type ScenicStageCategory, type ScenicWorldId } from './scenic-rides'

const CATEGORY_TONE: Record<ScenicStageCategory, string> = {
  flat: 'bg-sky-600/85 text-white border-sky-300/35',
  cobbles: 'bg-stone-700/90 text-amber-100 border-amber-300/35',
  hilly: 'bg-emerald-700/85 text-white border-emerald-300/35',
  itt: 'bg-indigo-700/85 text-white border-indigo-300/35',
  mountain: 'bg-rose-700/85 text-white border-rose-300/35',
}

export interface ScenicThumbProps {
  variant: 'banner' | 'compact'
  worldId: ScenicWorldId
  stops?: readonly string[]
  stageNumber?: number
  stageLabel?: string | null
  category?: ScenicStageCategory
  categoryLabel?: string | null
  distanceKm?: number
  elevationGainM?: number
  maxGradePct?: number
  muted?: boolean
}

/** Crisp painted-world postcard thumbnail for scenic stage cards and compact race pickers */
export function ScenicThumb({
  variant,
  worldId,
  stops,
  stageNumber,
  stageLabel,
  category,
  categoryLabel,
  distanceKm,
  elevationGainM,
  maxGradePct,
  muted = false,
}: ScenicThumbProps) {
  const src = scenicThumbUrl(worldId)

  if (variant === 'compact') {
    return (
      <span
        className={`relative h-12 w-20 sm:h-14 sm:w-24 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-gradient-to-br from-[#267de0] via-[#6fb9eb] to-[#dcead2] ${muted ? 'opacity-65' : ''}`}
      >
        <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" aria-hidden="true" />
        {stageNumber != null && (
          <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white backdrop-blur-[2px] tabular-nums">
            S{stageNumber}
          </span>
        )}
      </span>
    )
  }

  const catStyle = category ? CATEGORY_TONE[category] : 'bg-black/55 text-white border-white/20'

  return (
    <div className="relative h-36 sm:h-40 w-full overflow-hidden rounded-t-xl border-b border-border/50 bg-gradient-to-br from-[#267de0] via-[#6fb9eb] to-[#dcead2]">
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-black/25"
        aria-hidden="true"
      />
      {stops && stops.length > 0 && (
        <div className="pointer-events-none absolute left-3 top-2.5 inline-flex max-w-[68%] items-center gap-1.5 truncate rounded-full bg-black/50 px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur-[2px]">
          <Compass size={13} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{stops.join(' · ')}</span>
        </div>
      )}
      {(stageLabel || categoryLabel) && (
        <div className="pointer-events-none absolute right-3 top-2.5 flex items-center gap-1.5">
          {stageLabel && (
            <span className="inline-flex items-center rounded-full border border-amber-200/50 bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold text-stone-950 shadow-sm">
              {stageLabel}
            </span>
          )}
          {categoryLabel && (
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-[2px] ${catStyle}`}>
              {categoryLabel}
            </span>
          )}
        </div>
      )}
      {(distanceKm != null || elevationGainM != null || maxGradePct != null) && (
        <div className="pointer-events-none absolute bottom-2.5 right-3 inline-flex items-center gap-2 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-[2px] tabular-nums">
          {distanceKm != null && <span>{distanceKm.toFixed(1)} km</span>}
          {elevationGainM != null && (
            <span className="inline-flex items-center gap-1">
              <Mountain size={11} aria-hidden="true" />
              +{elevationGainM} m
            </span>
          )}
          {maxGradePct != null && <span>max {maxGradePct.toFixed(1)}%</span>}
        </div>
      )}
    </div>
  )
}
