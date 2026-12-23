/**
 * "NO START SET": a boxed ink chip, loud on purpose, so a sheet without clocks is never taken
 * for a timed one. One component for the stage page ('sheet', 9 pt) and the pack cover's
 * rows ('cell', 8 pt), so the two can't drift apart
 */
export function NoStartChip({ label, size = 'sheet', testId = 'roadbook-no-start' }: { label: string; size?: 'sheet' | 'cell'; testId?: string }) {
  const box = size === 'sheet' ? 'px-1.5 text-[9pt]' : 'px-1 text-[8pt]'
  return (
    <span data-testid={testId} className={`inline-block border-[1.5px] border-ink py-[1px] font-display font-bold leading-none tracking-wide whitespace-nowrap ${box}`}>
      {label}
    </span>
  )
}
