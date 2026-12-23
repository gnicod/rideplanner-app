import { AlertTriangle, Loader2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DeviceView } from '../../lib/indoor/device-manager'
import type { ShifterView } from '../../lib/indoor/shifter'

/**
 * One paired sensor in Get ready (UX §1). Each state has an icon and words, never colour
 * alone: connecting (spinner), connected (green dot, live value, 44 px ×), lost (triangle,
 * "Lost, reconnecting…"), failed (red ring, the reason, Reconnect)
 */
export function DeviceRow({ device, label, value, powerSource, note, failText, onDisconnect, onReconnect }: {
  device: Pick<DeviceView, 'name' | 'link'> & { kind: DeviceView['kind'] | ShifterView['kind'] }
  label: string
  /** The live figure ("264 W", "152 bpm"), or null before the first reading */
  value: string | null
  powerSource?: boolean
  /** A plain cause under a connected device (the trainer that won't take control) */
  note?: string | null
  /** The failure words when this device needs its own (the Click wakes on a press, not a pedal stroke) */
  failText?: string | null
  onDisconnect(): void
  onReconnect(): void
}) {
  const { t } = useTranslation()
  const name = device.name || label
  const link = device.link
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-16 px-3 py-2 rounded-xl border border-border bg-bg-card" data-testid={`indoor-device-${device.kind}`} data-status={link.status}>
      <span aria-hidden="true" className="shrink-0 grid place-items-center w-5">
        {link.status === 'connecting' && <Loader2 size={18} className="animate-spin text-text-muted" />}
        {link.status === 'connected' && <span className="block w-3 h-3 rounded-full bg-success" />}
        {link.status === 'lost' && <AlertTriangle size={18} className="text-warning" />}
        {link.status === 'failed' && <span className="block w-3.5 h-3.5 rounded-full border-[3px] border-danger" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-[15px] leading-tight break-words">{name}</p>
        {link.status === 'connected' && <p className="text-[13px] text-text-muted">{powerSource ? t('indoor.powerSource') : label}</p>}
        {link.status === 'connected' && note && <p className="text-[14px] text-text-main" role="alert" data-testid={`indoor-device-${device.kind}-note`}>{note}</p>}
        {link.status === 'connecting' && <p className="text-[14px] text-text-muted" role="status">{t('indoor.connecting')}</p>}
        {link.status === 'lost' && <p className="text-[14px] text-text-main" role="status">{t('indoor.lost')}</p>}
        {link.status === 'failed' && (
          <p className="text-[14px] text-text-main" role="alert">
            {failText ?? (link.reason === 'btOff' ? t('indoor.btOff') : link.reason === 'btDenied' ? t('indoor.btDenied') : link.reason === 'reconnectFailed' ? t('indoor.reconnectFailed', { name }) : link.reason === 'notController' || link.reason === 'encrypted' ? t(`indoor.${link.reason}`, { name }) : t('indoor.noAnswer', { name }))}
          </p>
        )}
      </div>
      {link.status === 'connected' && (
        <>
          <span className="shrink-0 font-display text-[20px] font-bold tabular-nums" data-testid={`indoor-device-${device.kind}-value`}>{value ?? '–'}</span>
          <button
            type="button"
            onClick={onDisconnect}
            aria-label={t('indoor.disconnect', { name })}
            title={t('indoor.disconnect', { name })}
            className="shrink-0 w-11 h-11 grid place-items-center rounded-lg hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </>
      )}
      {((link.status === 'failed' && link.reason !== 'btOff' && link.reason !== 'btDenied') || (link.status === 'connected' && note)) && (
        <button
          type="button"
          onClick={onReconnect}
          className="shrink-0 min-h-11 px-3 rounded-lg border border-border-strong text-[14px] font-semibold hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t('indoor.reconnect', { name })}
        </button>
      )}
    </div>
  )
}
