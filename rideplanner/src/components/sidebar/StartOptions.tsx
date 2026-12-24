import { accountsEnabled } from '../../lib/access'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocateFixed, Loader2, MousePointerClick, FileUp, Pointer } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { useAuth } from '../../hooks/use-auth'
import { startNearMe } from '../../lib/start-actions'
import { GeoSearch } from '../map/GeoSearch'
import { CheckDropArea, CheckSampleButton } from '../check/CheckEntry'
import { SayStartBox, SayStartRow } from '../say/SayTheRideEntry'

/** One tap to a start at the rider's position; says so when location is refused */
export function StartNearMeChip({ className = '', flat = false }: { className?: string; flat?: boolean }) {
  const { t } = useTranslation()
  const [locating, setLocating] = useState(false)
  return (
    <button
      type="button"
      data-testid="start-near-me"
      disabled={locating}
      onClick={() => { setLocating(true); startNearMe(() => setLocating(false)) }}
      className={`inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-control bg-accent text-[13px] font-semibold text-accent-foreground ${flat ? '' : 'shadow-float'} hover:bg-accent-hover transition-colors disabled:opacity-70 ${className}`}
    >
      {locating ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} className="shrink-0" />}
      {locating ? t('start.locating') : t('start.nearMe')}
    </button>
  )
}

/**
 * The first screen of a new plan: where to start (search), then the three other ways in:
 * the map, a file, someone else's route. `panel` is the desktop plan panel; `sheet` is the
 * phone's peek sheet (the search sits on top of the map there, above the keyboard)
 */
export function StartOptions({ variant, onOpenMenu, onHeight }: { variant: 'panel' | 'sheet'; onOpenMenu?: () => void; onHeight?: (px: number) => void }) {
  const { t } = useTranslation()
  const { isAuthenticated, isLoading } = useAuth()
  const setActivePanel = useRouteStore((s) => s.setActivePanel)
  const isSheet = variant === 'sheet'
  const sheetRef = useRef<HTMLElement>(null)

  // The sheet (or its minimised pill) reports its height: toasts and map fits clear it
  useEffect(() => {
    const el = sheetRef.current
    if (!isSheet || !el || !onHeight) return
    const report = () => onHeight(el.offsetHeight)
    report()
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isSheet, onHeight])

  const openFiles = () => {
    setActivePanel('upload')
    onOpenMenu?.()
  }
  const actions = (
    <div className="flex items-center justify-between gap-2">
      <button type="button" onClick={openFiles} data-testid="start-import" className="flex gap-2 min-h-11 items-center text-[13px] font-semibold hover:text-accent">
        <FileUp size={16} />{t('start.import')}
      </button>
      <CheckSampleButton testId="start-sample" short={isSheet} />
    </div>
  )
  if (isSheet) return (
    <section ref={sheetRef} data-testid="start-sheet"
      className="absolute inset-x-0 bottom-0 z-20 rounded-t-sheet bg-bg-card px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+8px)] shadow-float">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium flex items-center gap-2"><Pointer className="shrink-0 text-text-muted" size={17} />{t('start.tapMap')}</p>
        <StartNearMeChip flat className="shrink-0" />
      </div>
      <SayStartRow />
      {actions}
    </section>
  )
  return (
    <CheckDropArea className="contents">
      {over => (
        <div data-testid="start-options" className={over ? 'ring-2 ring-accent rounded-control' : ''}>
          <div className="mb-3"><GeoSearch /></div>
          <StartNearMeChip flat className="w-full" />
          <p className="flex gap-2 items-center text-[13px] text-text-muted my-4"><MousePointerClick size={16} />{t('start.clickMap')}</p>
          <SayStartBox />
          <div className="border-y border-border py-3">{actions}</div>
          {!isAuthenticated && !isLoading && <p className="mt-4 text-xs leading-relaxed text-text-muted">{t(accountsEnabled ? 'start.loggedOutNote' : 'start.deviceNote')}</p>}
        </div>
      )}
    </CheckDropArea>
  )
}
