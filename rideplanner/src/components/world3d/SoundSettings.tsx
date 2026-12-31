import { SwitchIndicator } from '../ui/SwitchIndicator'
import { Fragment } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DIRECTOR_LEVELS, LAYERS, setRadioVoice, setSound } from '../../lib/audio/sound-settings'
import { layerKey, useRadioVoice, useSoundSettings } from './use-sound-settings'

/**
 * Sound settings, per device (lib/audio/sound-settings.ts): a mute switch, the master volume and
 * one volume per layer. Used in the 3D view's Light sheet (`sheet`: dark panel, the per-layer
 * mix folded away) and in the Ride app's Garage (`garage`: light cards, everything shown)
 */
export function SoundSettings({ variant }: { variant: 'sheet' | 'garage' }) {
  const { t } = useTranslation()
  const s = useSoundSettings()
  const voice = useRadioVoice()
  const dark = variant === 'sheet'
  const text = dark ? 'text-[#f6f7fa]' : ''
  const muted = dark ? 'text-white/70' : 'text-text-muted'
  const slider = (label: string, value: number, onChange: (v: number) => void, testId: string) => (
    <label className={`flex min-h-11 items-center gap-3 ${text}`}>
      <span className="w-24 shrink-0 text-sm min-[380px]:w-32 min-[380px]:text-[15px]">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(value * 100)}
        aria-label={label}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="h-11 min-w-0 flex-1 accent-accent"
      />
      <output className={`w-10 shrink-0 text-right text-[14px] tabular-nums ${muted}`}>{Math.round(value * 100)}</output>
    </label>
  )
  const mix = (
    <div className="flex flex-col" data-testid="sound-layers">
      {LAYERS.map((id) => (
        <Fragment key={id}>{slider(t(layerKey(id)), s.layers[id], (v) => setSound({ layers: { [id]: v } }), `sound-layer-${id}`)}</Fragment>
      ))}
      <button
        type="button"
        role="switch"
        aria-checked={voice}
        aria-label={t('world3d.soundRadioVoice')}
        data-testid="sound-radio-voice"
        onClick={() => setRadioVoice(!voice)}
        className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 focus-visible:outline-2 ${dark ? 'hover:bg-white/10 focus-visible:outline-white' : 'hover:bg-bg-sunken focus-visible:outline-accent'} ${text}`}
      >
        <span className="text-left text-[14px]">{t('world3d.soundRadioVoice')}</span>
        <SwitchIndicator checked={voice} />
      </button>
      <label className={`mt-2 flex flex-col gap-1 text-[14px] ${text}`}>
        <span>{t('world3d.directorCalls')}</span>
        <select
          data-testid="director-frequency"
          aria-label={t('world3d.directorCalls')}
          className={`min-h-11 w-full rounded-lg border px-3 focus-visible:outline-2 ${dark ? 'border-white/25 bg-[#19212e] focus-visible:outline-white' : 'border-border bg-bg-sunken focus-visible:outline-accent'}`}
          value={s.director}
          onChange={event => {
            const director = DIRECTOR_LEVELS.find(level => level === event.target.value)
            if (director) setSound({ director })
          }}
        >
          {DIRECTOR_LEVELS.map(level => <option key={level} value={level}>{t(`world3d.directorLevel.${level}`)}</option>)}
        </select>
        <span className={`text-[13px] ${muted}`}>
          {t(s.director === 'off' ? 'world3d.directorSilent'
            : !voice || s.muted || !s.master || !s.layers.radio ? 'world3d.directorMuted'
              : `world3d.directorHint.${s.director}`)}
        </span>
      </label>
    </div>
  )
  return (
    <div data-testid="sound-settings" className="flex flex-col">
      <button
        type="button"
        role="switch"
        aria-checked={s.muted}
        aria-label={t('world3d.soundMute')}
        data-testid="sound-mute"
        onClick={() => setSound({ muted: !s.muted })}
        className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 focus-visible:outline-2 ${dark ? 'hover:bg-white/10 focus-visible:outline-white' : 'hover:bg-bg-sunken focus-visible:outline-accent'} ${text}`}
      >
        <span className="inline-flex items-center gap-2 text-[15px]">
          {s.muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
          {t('world3d.soundMute')}
        </span>
        <SwitchIndicator checked={s.muted} />
      </button>
      {slider(t('world3d.soundMaster'), s.master, (v) => setSound({ master: v }), 'sound-master')}
      {dark ? (
        <details className="group mt-1" data-testid="sound-mix">
          <summary className={`flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-[15px] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white ${text}`}>{t('world3d.soundMix')}</summary>
          {mix}
        </details>
      ) : (
        <div className="mt-2 border-t border-border pt-2">
          <p className={`text-[13px] uppercase tracking-[0.08em] ${muted}`}>{t('world3d.soundMix')}</p>
          {mix}
        </div>
      )}
    </div>
  )
}
