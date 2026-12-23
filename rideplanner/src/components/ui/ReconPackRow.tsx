import { useTranslation } from 'react-i18next'
import { Check, FolderDown, Loader2, RotateCw } from 'lucide-react'
import type { ReconRun } from '../../store/recon-pack-store'
import { formatClock } from '../../lib/ride-eta'

/** "14:02" today, "Sep 29 14:02" on another day (a recon kept from yesterday says so) */
function stampOf(at: number, now: Date = new Date()): string {
  const d = new Date(at)
  if (d.toDateString() === now.toDateString()) return formatClock(d)
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${formatClock(d)}`
}

/**
 * "Recon pack · 3 days" (a multi-day route) or "· 3 stages" (the team pack's race stages):
 * every day's FIT and roadbook, one tap. The same 56 px row in the phone sheet, the desktop
 * menu, the Days section and the team pack. Its sub-line says what it makes ("FIT + roadbook
 * for each day"), then "Preparing 2 of 3", then what this device kept: "✓ Recon 14:02", or
 * "2 of 3 saved" with one chip for the rest: "Day 3 not exported · Retry"
 */
export function ReconPackRow({ stems, unit, run, disabled = false, onStart, onRetry, role }: {
  stems: readonly string[]
  /** The word the surrounding UI uses: 'days' in Days / Export and share, 'stages' on /team */
  unit: 'days' | 'stages'
  run: ReconRun | null
  disabled?: boolean
  onStart: () => void
  onRetry: () => void
  /** 'menuitem' inside Export and share's menu */
  role?: 'menuitem'
}) {
  const { t } = useTranslation()
  const days = unit === 'days'
  const running = run?.phase === 'running'
  const done = run?.phase === 'done' && run.at !== null
  // Kept on this device: "Recon 14:02" when every stage went out (the date too once it is
  // not today), "2 of 3 saved" when some did not
  const sub = running
    ? t('recon.preparing', { n: run.n, total: run.total })
    : done
      ? t('recon.doneAt', { time: stampOf(run.at as number) })
      : run?.phase === 'partial'
        ? t('recon.savedOf', { saved: run.saved, total: run.stages })
        : t(days ? 'recon.filesDays' : 'recon.files')
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role={role}
        data-testid="recon-pack"
        data-phase={run?.phase ?? 'idle'}
        disabled={disabled || running}
        onClick={onStart}
        className="min-h-14 w-full flex items-center gap-3 px-3 rounded-control border border-border text-left text-text-main hover:border-accent/50 hover:bg-bg-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 transition-colors disabled:opacity-70"
      >
        <span className="w-11 h-9 shrink-0 rounded-md bg-bg-sunken flex items-center justify-center" aria-hidden="true">
          <FolderDown size={17} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-semibold leading-tight">{t(days ? 'recon.titleDays' : 'recon.title', { count: stems.length })}</span>
          <span data-testid="recon-pack-status" data-at={done ? run.at ?? undefined : undefined} role={running ? 'status' : undefined} className="text-[12px] text-text-muted leading-tight line-clamp-2 tabular-nums">
            {done && <Check size={12} strokeWidth={2.5} className="inline-block align-[-1px] mr-1 text-text-muted" aria-hidden="true" />}
            {sub}
          </span>
        </span>
        {running && <Loader2 size={17} className="animate-spin shrink-0 text-text-muted" aria-hidden="true" />}
      </button>
      {run?.phase === 'partial' && run.failed.length > 0 && (
        <button
          type="button"
          data-testid="recon-pack-failed"
          onClick={onRetry}
          disabled={disabled}
          className="self-start min-h-11 pointer-fine:min-h-7 px-3 inline-flex items-center gap-1.5 rounded-full bg-danger text-text-inverse text-[12px] font-semibold hover:bg-danger/90 disabled:opacity-60 transition-colors"
        >
          <RotateCw size={12} aria-hidden="true" />
          {t(days ? 'recon.notExportedDays' : 'recon.notExported', { count: run.failed.length, stages: run.failed.join(', ') })}
          {' · '}
          {t('recon.retry')}
        </button>
      )}
    </div>
  )
}
