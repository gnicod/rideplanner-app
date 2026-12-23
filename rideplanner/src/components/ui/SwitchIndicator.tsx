/** Visual part of a labelled button with role="switch" and aria-checked. */
export function SwitchIndicator({ checked }: { checked: boolean }) {
  return <span aria-hidden="true" className={'h-6 w-11 shrink-0 rounded-full p-0.5 motion-safe:transition-colors ' +
    (checked ? 'bg-accent' : 'bg-text-muted/50')}>
    <span className={'block size-5 rounded-full shadow motion-safe:transition-transform ' +
      (checked ? 'translate-x-5 bg-accent-foreground' : 'bg-paper')} />
  </span>
}
