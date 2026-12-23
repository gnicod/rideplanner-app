import { POI_ICONS, CATEGORY_TILE } from '../../config/poi-icons'
import type { POICategoryKey } from '../../types'

const SIZES = {
  xs: { box: 'w-4 h-4 rounded', icon: 10 },
  sm: { box: 'w-5 h-5 rounded-md', icon: 12 },
  md: { box: 'w-7 h-7 rounded-lg', icon: 15 },
  lg: { box: 'w-9 h-9 rounded-control', icon: 18 },
}

/**
 * A category glyph (lucide) in a tile of the category colour. The glyph takes the card
 * colour: white on the deep light-theme hues, ink on the pale dark-theme hues. Decorative:
 * the category name is always written next to it or in the parent's label
 */
export function CategoryIcon({ category, size = 'md', className = '' }: {
  category: POICategoryKey
  size?: keyof typeof SIZES
  className?: string
}) {
  const Icon = POI_ICONS[category] ?? POI_ICONS.generic
  const s = SIZES[size]
  return (
    <span aria-hidden="true" className={`${s.box} ${CATEGORY_TILE[category] ?? CATEGORY_TILE.generic} text-bg-card inline-flex items-center justify-center shrink-0 ${className}`}>
      <Icon size={s.icon} strokeWidth={2} />
    </span>
  )
}
