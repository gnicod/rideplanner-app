import { Maximize, Minimize } from 'lucide-react'
import { useId, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { RideSize } from '../../lib/world3d/ride-viewport'

const fullscreenMode = '(display-mode: fullscreen)'

function observeFullscreen(refresh: () => void) {
  const display = window.matchMedia?.(fullscreenMode)
  display?.addEventListener?.('change', refresh)
  document.addEventListener('fullscreenchange', refresh)
  return () => {
    document.removeEventListener('fullscreenchange', refresh)
    display?.removeEventListener?.('change', refresh)
  }
}

function fullscreenAction() {
  if (document.fullscreenElement === document.documentElement) return 'exit'
  // Browser fullscreen and other elements' presentations have their own
  // exit controls. Only offer to exit a session started on the app root.
  if (!document.fullscreenEnabled || document.fullscreenElement || window.matchMedia?.(fullscreenMode).matches) return null
  return 'enter'
}

export function ResolutionPicker({ value, onChange, button, label, hint }: {
  value: RideSize
  onChange: (size: RideSize) => void
  button: string
  label: string
  hint: string
}) {
  const { t } = useTranslation()
  const description = useId()
  const action = useSyncExternalStore(observeFullscreen, fullscreenAction, () => null)
  const [failed, setFailed] = useState(false)
  const Icon = action === 'exit' ? Minimize : Maximize
  const title = t(action === 'exit' ? 'world3d.exitFullscreen' : 'world3d.enterFullscreen')
  async function toggleFullscreen() {
    setFailed(false)
    try {
      // Keep overlays, the HUD and the game canvas together.
      if (action === 'exit') await document.exitFullscreen()
      else if (action === 'enter') await document.documentElement.requestFullscreen()
    } catch {
      setFailed(true)
    }
  }
  return (
    <fieldset className="min-w-0" data-testid="ride-resolution" aria-describedby={description}>
      <legend className={label}>{t('world3d.resolution')}</legend>
      <div className="@container mt-1.5 flex gap-1.5">
        {(['auto', '1080p'] as const).map(size => (
          <button key={size} type="button" className={button + ' flex-1'} aria-pressed={value === size} onClick={() => onChange(size)}>
            {size === 'auto' ? t('world3d.resolutionAuto') : '1080p'}
          </button>
        ))}
        {action && (
          <button type="button" className={button + ' flex w-11 shrink-0 items-center justify-center gap-2 @min-[420px]:w-auto'}
            aria-label={title} title={title} onClick={toggleFullscreen} data-testid="ride-fullscreen">
            <Icon aria-hidden="true" size={17} />
            <span className="hidden @min-[420px]:inline">{title}</span>
          </button>
        )}
      </div>
      <p className={hint} id={description}>{t(value === 'auto' ? 'world3d.resolutionAdaptive' : 'world3d.resolutionFixed')}</p>
      {failed && <p role="status" className={hint}>{t('world3d.fullscreenFailed')}</p>}
    </fieldset>
  )
}
