import { ChampionshipSettings } from './ChampionshipSettings'
import { SwitchIndicator } from '../components/ui/SwitchIndicator'
import { useState } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BETA_FEATURES, readBetaOn, toggleBetaName, writeBetaOn } from '../lib/beta-features'
import { flagRequested } from '../config/flags'
import { HIDE_CHIPS, toggleHide, type HideChip } from '@terrae/engine/network'
import { readHide, writeHide } from '../lib/world-v2/hide-storage'
import { readTelemetryOn, writeTelemetryOn } from '../lib/ride-telemetry'
import { lookStorage, readLookInvert, writeLookInvert, type LookInvert } from '../lib/world3d/look-invert'
import { CARD, H2, HINT } from './ride-ui'
import { hrefFor } from './use-hash-route'
import { useRideWhatsNew } from './use-ride-whats-new'

/**
 * The Garage's look settings: the 3D view's look-around axis inversion, the same
 * per-device switches as in the view's settings sheet (lib/world3d/look-invert.ts), and
 * What's new (#/whats-new) with its unread dot
 */
export function RideSettings() {
  const { t } = useTranslation()
  const { hasUnread } = useRideWhatsNew()
  const [inv, setInv] = useState<LookInvert>(() => readLookInvert(lookStorage()))
  const flip = (axis: 'h' | 'v') => {
    const next = { ...inv, [axis]: !inv[axis] }
    setInv(next)
    writeLookInvert(lookStorage(), next)
  }
  // RT1: ride diagnostics, retain the default for riders who opted into the V2 beta; read when a ride opens, so no reload
  const [telOn, setTelOn] = useState(() => readTelemetryOn(flagRequested('worldv2')))
  const flipTelemetry = () => {
    writeTelemetryOn(!telOn)
    setTelOn(!telOn)
  }
  const [betaOn, setBetaOn] = useState<string[]>(() => readBetaOn())
  // The flags are read once at boot: a change shows a reload action until the page is reloaded
  const [betaChanged, setBetaChanged] = useState(false)
  const toggleBeta = (name: string) => {
    const next = toggleBetaName(betaOn, name)
    setBetaOn(next)
    writeBetaOn(next)
    setBetaChanged(true)
  }
  // BB1-3: the World v2 debug chips (hide one family of the scene, saved in localStorage fp-w3d-hide)
  const [hid, setHid] = useState<HideChip[]>(() => readHide())
  const flipHide = (chip: HideChip) => {
    const next = toggleHide(hid, chip)
    setHid(next)
    writeHide(next)
  }
  return (
    <section aria-labelledby="ride-settings-title" data-testid="ride-settings">
      <h2 id="ride-settings-title" className={H2}>{t('rideApp.settingsTitle')}</h2>
      <p className={HINT}>{t('rideApp.settingsHint')}</p>
      <div className={`${CARD} mt-4 divide-y divide-border overflow-hidden`}>
        {(['h', 'v'] as const).map((axis) => (
          <button
            key={axis}
            type="button"
            role="switch"
            aria-checked={inv[axis]}
            onClick={() => flip(axis)}
            className="flex w-full min-h-14 items-center justify-between gap-3 px-4 text-left hover:bg-bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          >
            <span className="text-[15px]">{t(axis === 'h' ? 'rideApp.invertH' : 'rideApp.invertV')}</span>
            <SwitchIndicator checked={inv[axis]} />
          </button>
        ))}
        <button
          type="button"
          role="switch"
          aria-checked={telOn}
          data-testid="ride-telemetry-switch"
          onClick={flipTelemetry}
          className="flex w-full min-h-14 items-center justify-between gap-3 px-4 py-2 text-left hover:bg-bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          <span className="min-w-0">
            <span className="block text-[15px]">{t('rideApp.telemetryName')}</span>
            <span className="block text-[13px] text-text-muted">{t('rideApp.telemetryDescription')}</span>
          </span>
          <SwitchIndicator checked={telOn} />
        </button>
        <a href={hrefFor({ name: 'whatsNew' })} aria-label={`${t('whatsNew.title')}${hasUnread ? t('rideApp.whatsNewUnread') : ''}`} className="flex min-h-14 items-center gap-3 px-4 hover:bg-bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
          <Sparkles size={20} className="shrink-0 text-text-muted" aria-hidden="true" />
          <span className="flex-1 text-[15px]">{t('whatsNew.title')}</span>
          {hasUnread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-hidden="true" data-testid="ride-settings-whats-new-dot" />}
          <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden="true" />
        </a>
      </div>
      <ChampionshipSettings />
      {BETA_FEATURES.length > 0 && (
        <div className="mt-9" data-testid="ride-beta">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            {t('rideApp.betaTitle')}
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[12px] font-semibold text-accent">{t('rideApp.betaChip')}</span>
          </h3>
          <p className={HINT}>{t('rideApp.betaHint')}</p>
          <div className={`${CARD} mt-4 divide-y divide-border overflow-hidden`}>
            {BETA_FEATURES.map((f) => {
              const on = betaOn.includes(f.name)
              return (
                <button
                  key={f.name}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  data-testid={`ride-beta-${f.name}`}
                  onClick={() => toggleBeta(f.name)}
                  className="flex w-full min-h-14 items-center justify-between gap-3 px-4 py-2 text-left hover:bg-bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="min-w-0">
                    <span className="block text-[15px]">{t(f.nameKey)}</span>
                    <span className="block text-[13px] text-text-muted">{t(f.descriptionKey)}</span>
                  </span>
                  <SwitchIndicator checked={on} />
                </button>
              )
            })}
          </div>
          {(!betaOn.includes('worldv1') && flagRequested('worldv2')) && (
            <div className="mt-6" data-testid="ride-hide">
              <h4 className="text-[15px] font-semibold">{t('rideApp.hideTitle')}</h4>
              <p className={HINT}>{t('rideApp.hideHint')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {HIDE_CHIPS.map((c) => {
                  const on = hid.includes(c)
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      data-testid={`ride-hide-${c}`}
                      onClick={() => flipHide(c)}
                      className={`min-h-11 rounded-full border px-4 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${on ? 'border-accent bg-accent text-accent-foreground' : 'border-border bg-bg-sunken text-text'}`}
                    >
                      {t(`rideApp.hideChip_${c}`)}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {betaChanged && (
            <div className="mt-3 flex items-center justify-between gap-3" role="status" data-testid="ride-beta-reload-row">
              <p className={HINT}>{t('rideApp.betaReloadHint')}</p>
              <button type="button" onClick={() => window.location.reload()} className="shrink-0 min-h-11 rounded-full bg-accent px-4 text-[14px] font-semibold text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" data-testid="ride-beta-reload">
                {t('rideApp.betaReload')}
              </button>
            </div>
          )}
        </div>
      )}
      {import.meta.env.VITE_SOURCE_URL && (
        <a className="mt-4 inline-flex min-h-11 items-center text-sm text-text-muted underline hover:text-accent"
          href={import.meta.env.VITE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>
      )}
    </section>
  )
}
