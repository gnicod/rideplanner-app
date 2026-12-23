import { useTranslation } from 'react-i18next'
import { Download, Share2 } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'

type Variant = 'card' | 'sheet'

const EXPORT_CLASS: Record<Variant, string> = {
  // Ride card header (desktop): the only Export on desktop, whatever panel is open
  card: 'h-9 px-3.5 gap-1.5 rounded-control text-[12.5px]',
  // Phone sheet, first row: a 44 px square. The row's width goes to the figures (each one
  // opens its target) and the free end that moves the sheet
  sheet: 'w-11 h-11 rounded-control',
}

/**
 * The one Export: opens Export and share on its files and print groups. Hidden while a
 * route is recalculating, so a stale route is never exported
 */
export function ExportButton({ variant, className = '' }: { variant: Variant; className?: string }) {
  const { t } = useTranslation()
  const canExport = useRouteStore((s) => s.routeCoords.length >= 2)
  const isRouting = useRouteStore((s) => s.isRouting)
  const open = useRouteStore((s) => s.exportShare?.section === 'export')
  const openExportShare = useRouteStore((s) => s.openExportShare)
  if (!canExport || isRouting) return null
  const iconOnly = variant === 'sheet'

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={iconOnly ? t('export.button') : undefined}
      title={iconOnly ? t('export.button') : undefined}
      onClick={() => openExportShare({ section: 'export' })}
      className={`${EXPORT_CLASS[variant]} shrink-0 flex items-center justify-center bg-accent text-accent-foreground font-bold hover:bg-accent-hover active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card ${className}`}
    >
      <Download size={iconOnly ? 18 : 15} />
      {!iconOnly && <span>{t('export.button')}</span>}
    </button>
  )
}

/** Share: the same dialog, scrolled to Links */
export function ShareButton({ iconOnly = false, className = '' }: { iconOnly?: boolean; className?: string }) {
  const { t } = useTranslation()
  const canExport = useRouteStore((s) => s.routeCoords.length >= 2)
  const open = useRouteStore((s) => s.exportShare?.section === 'links')
  const openExportShare = useRouteStore((s) => s.openExportShare)
  if (!canExport) return null
  const label = t('exportShare.share')

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      title={iconOnly ? label : undefined}
      aria-label={iconOnly ? label : undefined}
      onClick={() => openExportShare({ section: 'links' })}
      className={`shrink-0 flex items-center justify-center gap-1.5 rounded-control border border-border bg-bg-card text-text-main font-semibold hover:border-accent/50 hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
        iconOnly ? 'w-11 h-11' : 'h-9 px-3 text-[12.5px]'
      } ${className}`}
    >
      <Share2 size={15} />
      {!iconOnly && <span>{label}</span>}
    </button>
  )
}
