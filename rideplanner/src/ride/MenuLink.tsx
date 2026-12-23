import { ChevronRight, type LucideIcon } from 'lucide-react'
import { CARD_LINK, HINT } from './ride-ui'
import { hrefFor, type RideRoute } from './use-hash-route'

export function MenuLink({ page, icon: Icon, label, hint }: {
  page: Extract<RideRoute, { name: 'home' }>['page']
  icon: LucideIcon
  label: string
  hint?: string
}) {
  return <a className={CARD_LINK} href={hrefFor({ name: 'home', page })}>
    <Icon className="shrink-0 text-accent" size={22} />
    <span className="min-w-0 flex-1 font-semibold">
      {label}
      {hint && <span className={HINT + ' block font-normal'}>{hint}</span>}
    </span>
    <ChevronRight className="shrink-0 text-text-muted" size={18} />
  </a>
}
