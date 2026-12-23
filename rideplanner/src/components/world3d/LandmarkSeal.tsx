import { STAMP_PATHS, type LandmarkStamp } from '../../../packages/terrae-worlds'

export function LandmarkSeal({ stamp, size, label, pending = false }: {
  stamp: LandmarkStamp
  size: number
  label?: string
  pending?: boolean
}) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="shrink-0"
      fill="none" stroke="currentColor" strokeWidth="2"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
      <circle cx="20" cy="20" r="18" strokeDasharray={pending ? '3 3' : undefined} />
      <path d={STAMP_PATHS[stamp]} transform="translate(6 6) scale(.875)" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
