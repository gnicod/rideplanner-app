import { CloudSun, Leaf, Sunset, Tv } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SEASON_PICKS, TIME_PICKS, TIME_PICKS_V2 } from '@terrae/engine/environment'
import { WEATHER_PICKS, weatherKey } from '../lib/world3d/weather-pick'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { solarOptions, type SceneKey, type SceneState } from './scene'

registerWorld3dStrings()

const SELECT = 'min-h-12 w-full rounded-xl border border-white/15 bg-bg-card px-3 text-base font-semibold'
const CHIP = 'min-h-11 rounded-xl bg-bg-card px-1 text-sm font-semibold aria-pressed:bg-accent aria-pressed:text-accent-foreground'
const LABEL = 'mb-2 flex items-center gap-2 text-sm text-white/80'
const solarLabel = (time: number) => String(Math.floor(time / 60)).padStart(2, '0') + ':' + String(time % 60).padStart(2, '0')

export function Scene({ scene, blocked, change }: {
  scene: SceneState
  blocked: boolean
  change(key: SceneKey, value: string | number): void
}) {
  const { t } = useTranslation()
  const { min, max, step } = solarOptions(scene.night)
  const times = scene.night ? TIME_PICKS_V2 : TIME_PICKS
  const auto = t('world3d.auto', { defaultValue: 'Auto' })
  return <fieldset disabled={blocked} className="flex min-w-0 flex-1 flex-col justify-evenly gap-4 disabled:opacity-60">
    {scene.raceMode && <div>
      <span className={LABEL}><Tv size={20} />{t('world3d.raceViewMode')}</span>
      <div role="group" aria-label={t('world3d.raceViewMode')} className="grid grid-cols-2 gap-2">
        {(['tv', 'data'] as const).map(mode => <button key={mode} className={CHIP} aria-pressed={scene.raceMode === mode}
          onClick={() => change('raceMode', mode)} data-testid={`companion-race-${mode}-mode`}>
          {t(mode === 'tv' ? 'world3d.tvMode' : 'world3d.dataMode')}
        </button>)}
      </div>
    </div>}
    <label>
      <span className={LABEL}><CloudSun size={20} />{t('world3d.weather')}</span>
      <select className={SELECT} value={scene.weather} onChange={e => change('weather', e.target.value)}>
        {WEATHER_PICKS.filter(p => p !== 'live' || scene.live).map(p =>
          <option key={p} value={p}>{t(weatherKey(p))}</option>)}
      </select>
    </label>
    <div>
      <span className={LABEL}><Leaf size={20} />{t('world3d.season')}</span>
      <div role="group" aria-label={t('world3d.season')} className="grid grid-cols-3 gap-2">
        {SEASON_PICKS.map(p => <button key={p} className={CHIP + (p === 'auto' ? ' col-span-2' : '')}
          aria-pressed={scene.season === p} onClick={() => change('season', p)}>{p === 'auto' ? auto : t('world3d.' + p)}</button>)}
      </div>
    </div>
    <div>
      <span className={LABEL}><Sunset size={20} />Lighting tone · {t('world3d.timeOfDay')}</span>
      <div role="group" aria-label={t('world3d.timeOfDay')} className="grid grid-cols-3 gap-2">
        {times.map(p => <button key={p} className={CHIP + (p === 'auto' && scene.night ? ' col-span-3' : '')}
          aria-pressed={scene.solar === null && scene.time === p} onClick={() => change('time', p)}>{p === 'auto' ? auto : t('world3d.' + p)}</button>)}
      </div>
    </div>
    <label className="grid grid-cols-2 items-center gap-2 text-sm">
      {t('world3d.solarTime')}
      <select className={SELECT} value={scene.solar ?? ''} onChange={e =>
        e.target.value === '' ? change('time', scene.time) : change('solar', Number(e.target.value))}>
        <option value="">Use preset</option>
        {Array.from({ length: 1 + (max-min)/step }, (_, i) => min + step*i).map(m =>
          <option key={m} value={m}>{solarLabel(m)}</option>)}
      </select>
    </label>
  </fieldset>
}
