import { accountsEnabled } from '../../lib/access'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, ChevronUp, Globe, LocateFixed, Loader2, MousePointerClick, Pointer, ShieldCheck } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { useAuth } from '../../hooks/use-auth'
import { useRouteFileImport } from '../../hooks/use-route-file-import'
import { startNearMe } from '../../lib/start-actions'
import { GeoSearch } from '../map/GeoSearch'
import { aboutPath } from '../../lib/about-path'
import { CheckDropArea, CheckSampleButton } from '../check/CheckEntry'
import { SayStartBox, SayStartRow } from '../say/SayTheRideEntry'

function Row({ icon, title, hint, onClick, testId, aside }: { icon: ReactNode; title: string; hint?: string; onClick?: () => void; testId?: string; aside?: ReactNode }) {
  const body = (
    <>
      <span className="w-8 h-8 rounded-control bg-bg-sunken text-accent flex items-center justify-center shrink-0" aria-hidden="true">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] font-semibold leading-tight text-text-main">{title}</span>
        {hint && <span className="block mt-0.5 text-[12px] leading-snug text-text-muted">{hint}</span>}
      </span>
      {onClick && !aside && <ChevronRight size={16} className="text-text-muted shrink-0" aria-hidden="true" />}
    </>
  )
  const cls = 'w-full min-h-14 flex items-center gap-3 px-2 py-2 sm:py-3 rounded-control text-left'
  // A second action on the right of the row (the check's "Try a sample"): two buttons side by side
  if (aside && onClick) {
    return (
      <div className="flex items-center gap-1">
        <button type="button" data-testid={testId} onClick={onClick} className={`${cls} flex-1 min-w-0 pr-1 hover:bg-bg-sunken transition-colors`}>{body}</button>
        {aside}
      </div>
    )
  }
  return onClick
    ? <button type="button" data-testid={testId} onClick={onClick} className={`${cls} hover:bg-bg-sunken transition-colors`}>{body}</button>
    : <div data-testid={testId} className={cls}>{body}</div>
}

/**
 * Inline "What is RidePlanner?" at the end of the phone sheet's footnote. It adds no
 * height: map taps above the sheet must keep landing on the map. The 44 px tap target is an
 * absolutely placed ::after, outside the layout
 */
function AboutInline() {
  const { t, i18n } = useTranslation()
  return (
    <a
      href={aboutPath(i18n.language)}
      data-testid="start-about"
      className="relative whitespace-nowrap font-medium text-text-main underline underline-offset-2 after:absolute after:content-[''] after:-inset-x-2 after:-inset-y-3.5"
    >
      {t('start.about')}
    </a>
  )
}

/** The last, muted row of the desktop start card: the static page that explains the app */
function AboutRow() {
  const { t, i18n } = useTranslation()
  return (
    <a
      href={aboutPath(i18n.language)}
      data-testid="start-about"
      className="min-h-11 flex items-center gap-1 px-2 rounded-control text-[12.5px] text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors"
    >
      <span className="flex-1">{t('start.about')}</span>
      <ChevronRight size={14} aria-hidden="true" />
    </a>
  )
}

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
  // Route Check: the file is parsed in the browser, its card opens on the map (no login)
  const importFile = useRouteFileImport({ check: true })
  const fileRef = useRef<HTMLInputElement>(null)
  const [minimised, setMinimised] = useState(false)
  const isSheet = variant === 'sheet'
  const sheetRef = useRef<HTMLElement>(null)

  // The sheet (or its minimised pill) reports its height: toasts and map fits clear it
  useEffect(() => {
    const el = sheetRef.current
    if (!isSheet || !el || !onHeight) return
    const report = () => onHeight(minimised ? 0 : el.offsetHeight)
    report()
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isSheet, minimised, onHeight])

  const browse = () => {
    setActivePanel('explore')
    onOpenMenu?.()
  }

  const rows = (
    <div className="flex flex-col divide-y divide-border rounded-xl bg-bg-card sm:border sm:border-border sm:px-1 [&>*]:rounded-none">
      {isSheet
        ? <Row icon={<Pointer size={17} />} title={t('start.tapMap')} hint={t('start.tapMapHint')} onClick={() => setMinimised(true)} testId="start-tap-map" />
        : <Row icon={<MousePointerClick size={17} />} title={t('start.clickMap')} hint={t('start.clickMapHint')} testId="start-click-map" />}
      <Row icon={<ShieldCheck size={17} />} title={t('start.check')} hint={t(isSheet ? 'start.checkHintTap' : 'start.checkHint')} onClick={() => fileRef.current?.click()} testId="start-import" aside={<CheckSampleButton testId="start-sample" short={isSheet} />} />
      {/* Say the ride (only when switched on): the row opens its panel over the map */}
      {isSheet && <SayStartRow />}
      <Row icon={<Globe size={17} />} title={t('start.browse')} hint={t('start.browseHint')} onClick={browse} testId="start-browse" />
      {/* Its own accept order, so it never collides with the Import panel's input */}
      <input
        ref={fileRef}
        type="file"
        accept=".gpx,.fit"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void importFile(file)
          e.target.value = ''
        }}
      />
    </div>
  )

  // Only a promise we keep: an anonymous plan is kept on this device (hooks/use-plan-draft)
  // and comes back after a reload or the login redirect, but isn't in an account
  const note = !isAuthenticated && !isLoading && (
    <p data-testid="start-device-note" className="px-2 text-[12px] leading-snug text-text-muted">
      {t(accountsEnabled ? 'start.loggedOutNote' : 'start.deviceNote')}
      {/* Phone: the about link rides on the footnote (same height); desktop has its own row */}
      {isSheet && <>{' · '}<AboutInline /></>}
    </p>
  )

  if (isSheet) {
    if (minimised) {
      return (
        <div ref={sheetRef as React.RefObject<HTMLDivElement>} className="sm:hidden absolute left-3 right-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={() => setMinimised(false)}
            aria-label={t('start.showOptions')}
            className="pointer-events-auto flex items-center gap-2 h-11 pl-3.5 pr-3 rounded-full border border-border bg-bg-card/95 backdrop-blur-[12px] shadow-float text-[13px] font-semibold text-text-main"
          >
            <Pointer size={15} className="text-accent" />
            {t('plan.tapMapToStart')}
            <ChevronUp size={16} className="text-text-muted" />
          </button>
        </div>
      )
    }
    return (
      <section
        ref={sheetRef}
        aria-labelledby="start-sheet-title"
        data-testid="start-sheet"
        className="sm:hidden absolute left-0 right-0 bottom-0 z-20 bg-bg-card border-t border-border rounded-t-sheet shadow-[0_-8px_28px_-12px_color-mix(in_srgb,var(--color-ink)_35%,transparent)] px-3 pt-3.5 pb-[calc(env(safe-area-inset-bottom)+10px)]"
      >
        <div className="flex items-center justify-between gap-2 px-2 pb-1">
          <h2 id="start-sheet-title" className="font-display text-[22px] font-semibold leading-none text-text-main">{t('start.title')}</h2>
          <StartNearMeChip flat className="min-[380px]:whitespace-nowrap" />
        </div>
        {rows}
        {note}
      </section>
    )
  }

  // Desktop: a GPX dropped anywhere on the start card is checked
  return (
    <CheckDropArea className="contents">
      {(over) => (
    <div data-testid="start-options" className={`flex flex-col gap-3 pt-1 rounded-2xl transition-shadow ${over ? 'ring-2 ring-accent ring-offset-4 ring-offset-bg-card' : ''}`}>
      <div>
        <h3 className="font-display text-[19px] font-semibold leading-none text-text-main">{t('start.title')}</h3>
        <p className="mt-1.5 text-[13px] text-text-muted">{t('start.subtitle')}</p>
      </div>
      <GeoSearch />
      {/* Say the ride (only when switched on): the box itself, the start comes from the search above or the map */}
      <SayStartBox />
      {rows}
      {note}
      {/* Multi-day trips start the same way: the days come after the route */}
      <p data-testid="start-days-note" className="px-2 text-[12px] leading-snug text-text-muted">{t('start.daysNote')}</p>
      <AboutRow />
    </div>
      )}
    </CheckDropArea>
  )
}
