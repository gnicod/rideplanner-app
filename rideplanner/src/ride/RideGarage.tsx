import { readRideSize, writeRideSize } from '../lib/world3d/ride-viewport'
import { ResolutionPicker } from '../components/world3d/ResolutionPicker'
import RemoteMcp from './RemoteMcp'
import { mcpCopy, mcpGuide } from './mcp-copy'
import { PlayerTeamEditor } from '../components/race-mode/PlayerTeam'
import { FIELD } from '../components/ui/styles'
import { readGuestFtpW, writeGuestFtpW } from '../lib/race/adaptive-ftp'
import { DeviceHistory } from './DeviceHistory'
import { accountsEnabled, DEVICE } from '../lib/access'
import { lazy, Suspense, useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Bike, ChevronRight, LogIn, Shirt, X, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { apiClient } from '../services/api-client'
import { useRouteStore } from '../store/route-store'
import { riderFrom } from '../lib/ride-time'
import { getSharedSession } from '../lib/indoor/shared-session'
import type { DeviceKind, DeviceView } from '../lib/indoor/device-manager'
import { DeviceRow } from '../components/indoor/DeviceRow'
import { registerIndoorStrings } from '../components/indoor/strings'
import { registerWorld3dStrings } from '../components/world3d/strings'
import {
  DETAIL_PICKS, readDetailPick, writeDetailPick, type DetailPick, SEASON_PICKS, type SeasonPick,
  TIME_PICKS, TIME_PICKS_V2, type TimePickV2,
} from '@terrae/engine/environment'
import { pageNightOff } from '../components/world-v2/ride-gates'
import { readVegetation, writeVegetation, readRaceViewMode, writeRaceViewMode, readSeasonPick, readTimePick, readTvPick, readWeatherPick, writeSeasonPick, writeTimePick, writeTvPick, writeWeatherPick } from '../lib/world3d/view-prefs'
import { TV_PICKS, tvKey, type TvPick } from '../lib/world3d/tv-director'
import { WEATHER_PICKS, weatherKey, type WeatherPick } from '../lib/world3d/weather-pick'
import { VegetationSwitch } from '../components/world3d/VegetationSwitch'
import { lookStorage } from '../lib/world3d/look-invert'
import { SoundSettings } from '../components/world3d/SoundSettings'
import { RideSettings } from './RideSettings'
import { TrophyShelf } from './TrophyShelf'
import { MenuLink } from './MenuLink'
import { GarageStrava } from './GarageStrava'
import { GarageIntervals } from './GarageIntervals'
import { GaragePassport } from './WorldPassport'
import { GarageControllers } from './GarageControllers'
import { lockerCopy } from './rider-locker-copy'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, CARD_LINK, EMPTY, H2, HINT, LABEL, TAB_TITLE } from './ride-ui'

const RiderPreview = lazy(() => import('./RiderLocker').then(module => ({ default: module.RiderPreview })))
const RiderLocker = lazy(() => import('./RiderLocker'))

const SENSORS: DeviceKind[] = ['hr', 'power', 'cadence']
const LABEL_KEY: Record<DeviceKind, string> = { trainer: 'indoor.trainer', hr: 'indoor.hr', power: 'indoor.power', cadence: 'indoor.cadence' }
// Give translated options room to wrap on narrow phones.
const SEG_COLS: Record<number, string> = {
  2: 'grid-cols-2',
  4: 'grid-cols-2 sm:grid-cols-4',
  5: 'grid-cols-3 sm:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3',
  7: 'grid-cols-3 sm:grid-cols-4',
  8: 'grid-cols-2 sm:grid-cols-4',
}
// The smart default of a group (Auto, or Live for the weather) gets the full first row
const isDefault = (p: string) => p === 'auto' || p === 'live'
const SEG_BTN = 'min-h-11 min-w-0 [overflow-wrap:anywhere] rounded-lg border border-border-strong py-1 font-semibold leading-tight hover:bg-bg-sunken aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const INPUT = FIELD + ' mt-1 tabular-nums'

type Section = 'garage' | 'rider' | 'settings' | 'bike' | 'profile' | 'devices' | 'connections' | 'scenery' | 'preferences'

export default function RideGarage({ page }: { page: Section }) {
  registerIndoorStrings()
  registerWorld3dStrings()
  const { t, i18n } = useTranslation()
  const { user, isAuthenticated } = useAuth()
  const [locker, setLocker] = useState(false)
  const owner = isAuthenticated ? user?.sub : DEVICE
  const copy = lockerCopy(i18n.language)
  const mcp = mcpCopy(i18n.language)
  const legacy = page === 'garage'
  const kit = page === 'rider' || page === 'bike'
  const settings = page === 'settings' || page === 'preferences'
  const [preview, refreshPreview] = useState(0)
  return (
    <section className="space-y-4">
      {legacy && <><h1 className={TAB_TITLE}>{t('rideApp.garage')}</h1><p className={HINT}>{t('rideApp.garageHint')}</p></>}
      {(legacy || kit) && <div className={kit ? 'grid items-start gap-4 lg:grid-cols-2' : undefined}>
        <div className="min-w-0 space-y-3">
          {kit && (locker ? <div className="h-52 rounded-card bg-bg-card" /> : <Suspense fallback={<div className="grid h-52 place-items-center rounded-card bg-bg-card"><Bike className="text-text-muted" size={48} /></div>}>
            <RiderPreview key={preview} owner={owner} />
          </Suspense>)}
          <button className={CARD_LINK + ' w-full text-left'} aria-haspopup="dialog" aria-expanded={locker} onClick={() => setLocker(true)}>
            <Shirt className="shrink-0 text-accent" />
            <span>
              <span className="block font-semibold">{copy.title}</span>
              <span className={HINT + ' block'}>{[copy.frame, copy.rims, copy.cockpit, t('rideApp.jersey'), copy.helmet].join(' · ')}</span>
            </span>
            <ChevronRight className="ml-auto shrink-0" />
          </button>
          <PlayerTeamEditor key={owner} />
          {locker && <Suspense fallback={<progress className="w-full" aria-label={copy.title} />}>
            <RiderLocker language={i18n.language} owner={owner} onClose={() => setLocker(false)} />
          </Suspense>}
        </div>
        {kit && owner && <TrophyShelf key={owner} owner={owner} bike onEquip={() => refreshPreview(n => n + 1)} />}
      </div>}
      {legacy && <DeviceHistory guest={!isAuthenticated} />}
      {page === 'connections' && <section className={CARD + ' space-y-3 p-4'} data-testid="mcp-settings">
        <h2 className={H2}>Ride MCP</h2>
        {accountsEnabled && <RemoteMcp key={user?.sub} />}
        <p className={HINT}>{mcp.hint}</p>
        <div className="flex flex-wrap items-center gap-4">
          <a className={BUTTON_SECONDARY} href="./?mcp=1" target="_blank" rel="noopener noreferrer">{mcp.open}</a>
          <a className="text-sm text-accent underline" href={mcpGuide} target="_blank" rel="noopener noreferrer">{mcp.guide}</a>
        </div>
      </section>}
      {page === 'connections' && isAuthenticated && user?.sub && <GarageStrava key={user.sub} />}
      {(legacy || page === 'connections') && (isAuthenticated ? <GarageIntervals /> :
        !legacy && <MenuLink page="profile" icon={UserRound} label={t('rideApp.logIn')} />)}
      {(legacy || page === 'devices') && <>
        <GarageDevices />
        <GarageControllers session={getSharedSession()} />
      </>}
      {page === 'profile' && !isAuthenticated && <GuestPower />}
      {(legacy || page === 'profile') && accountsEnabled && <GarageRider />}
      {legacy && <GaragePassport />}
      {legacy && <><GarageWorld /><GarageSound /></>}
      {page === 'scenery' && <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.5fr_1fr]"><GarageWorld /><GarageSound /></div>}
      {legacy && <RideSettings />}
      {settings && <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <RideSettings />
        <DeviceHistory guest={!isAuthenticated} />
      </div>}
    </section>
  )
}

/** Trainer and sensors (the Zwift controllers have their own card), through the same Bluetooth session as a ride */
function GarageDevices() {
  const { t } = useTranslation()
  // The Ride app's one session (shared-session.ts): what pairs here stays connected for the ride
  const [session] = useState(() => getSharedSession())
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const view = (k: DeviceKind): DeviceView => snap[k]
  const remembered = (kind: DeviceKind) => snap.remembered.find((d) => d.kind === kind && d.name)
  const chooserFail = (kind: DeviceKind) => {
    const d = view(kind)
    return d.link.status === 'failed' && (d.link.reason === 'btOff' || d.link.reason === 'btDenied') ? d.link.reason : null
  }
  const showRow = (k: DeviceKind) => view(k).link.status !== 'idle' && !chooserFail(k)
  const value = (k: DeviceKind): string | null => {
    const d = view(k)
    if ((k === 'trainer' || k === 'power') && !d.powerSeen) return null
    if (k === 'hr') return d.bpm !== undefined ? `${d.bpm} bpm` : null
    if (k === 'cadence') return d.cadenceRpm !== undefined ? `${Math.round(d.cadenceRpm)} rpm` : null
    return d.powerW !== undefined ? `${Math.round(d.powerW)} W` : null
  }
  const row = (k: DeviceKind) => (
    <DeviceRow
      key={k}
      device={view(k)}
      label={t(LABEL_KEY[k])}
      value={value(k)}
      powerSource={snap.powerFrom === k}
      onDisconnect={() => session.disconnect(k)}
      onReconnect={() => { void session.reconnect(k) }}
    />
  )
  const names = snap.remembered.filter((d) => d.name).map((d) => d.name)
  const sensorFail = SENSORS.map(chooserFail).find(Boolean) ?? null

  return (
    <section aria-labelledby="garage-devices-title" data-testid="garage-devices">
      <h2 id="garage-devices-title" className={H2}>{t('rideApp.devicesTitle')}</h2>
      <p className={HINT}>{t('rideApp.devicesHint')}</p>
      {!snap.supported ? (
        <p className={`${EMPTY} mt-4 text-[15px]`} data-testid="garage-unsupported">{t('indoor.unsupported')}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {showRow('trainer') ? row('trainer') : (
            <div className="flex flex-wrap gap-2">
              {remembered('trainer') && (
                <button type="button" className={BUTTON_SECONDARY} onClick={() => { void session.reconnectRemembered('trainer') }}>
                  {t('indoor.reconnect', { name: remembered('trainer')?.name })}
                </button>
              )}
              <button type="button" className={BUTTON_PRIMARY} onClick={() => { void session.connect('trainer') }}>{t('indoor.connectTrainer')}</button>
            </div>
          )}
          {chooserFail('trainer') && <p role="alert" className="text-[14px]">{t(`indoor.${chooserFail('trainer')}`)}</p>}
          {SENSORS.filter(showRow).map(row)}
          <div className="flex flex-wrap gap-2">
            {SENSORS.filter((k) => !showRow(k) && remembered(k)).map((k) => (
              <button key={k} type="button" className={BUTTON_SECONDARY} onClick={() => { void session.reconnectRemembered(k) }}>
                {t('indoor.reconnect', { name: remembered(k)?.name })}
              </button>
            ))}
            {SENSORS.some((k) => !showRow(k)) && (
              <button type="button" className={BUTTON_SECONDARY} onClick={() => { void session.connect('sensor') }}>+ {t('indoor.addSensors')}</button>
            )}
          </div>
          {sensorFail && <p role="alert" className="text-[14px]">{t(`indoor.${sensorFail}`)}</p>}
          {names.length > 0 && <p className="text-[14px] text-text-muted" data-testid="garage-remembered">{t('rideApp.remembered', { names: names.join(', ') })}</p>}
        </div>
      )}
    </section>
  )
}

/** FTP and weight on the account (PUT /auth/me): the AI field, the ghosts and the planner use them */
function GarageRider() {
  const { t } = useTranslation()
  const { isAuthenticated, isLoading, login } = useAuth()
  const user = useRouteStore((s) => s.currentUser)
  const [ftp, setFtp] = useState('')
  const [kg, setKg] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  useEffect(() => {
    if (!isAuthenticated || user) return
    apiClient.getMe().then((u) => useRouteStore.getState().setCurrentUser(u)).catch(() => {})
  }, [isAuthenticated, user])
  // The fields start from the account's values once they arrive (state adjusted during render)
  if (user && loadedFor !== user.id) {
    setLoadedFor(user.id)
    setFtp(user.ftpW ? String(user.ftpW) : '')
    setKg(user.weightKg ? String(user.weightKg) : '')
  }
  const def = riderFrom(null)
  const ftpN = Number(ftp)
  const kgN = Number(kg.replace(',', '.'))
  const ftpOk = ftp === '' || (Number.isInteger(ftpN) && ftpN >= 50 && ftpN <= 700)
  const kgOk = kg === '' || (Number.isFinite(kgN) && kgN >= 30 && kgN <= 200)
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!ftpOk || !kgOk || busy) return
    setBusy(true)
    const addToast = useRouteStore.getState().addToast
    apiClient.updateProfile({ ftpW: ftp === '' ? null : ftpN, weightKg: kg === '' ? null : Math.round(kgN * 10) / 10 })
      .then((u) => {
        useRouteStore.getState().setCurrentUser(u)
        addToast(t('rideApp.profileSaved'), 'success')
      })
      .catch(() => addToast(t('rideApp.profileError'), 'error'))
      .finally(() => setBusy(false))
  }

  return (
    <section aria-labelledby="garage-rider-title" data-testid="garage-rider">
      <h2 id="garage-rider-title" className={H2}>{t('rideApp.riderTitle')}</h2>
      <p className={HINT}>{t('rideApp.riderHint')}</p>
      {isLoading ? null : !isAuthenticated ? (
        <div className={`${EMPTY} mt-4 flex-col`}>
          <p className="text-[15px]">{t('rideApp.riderLogIn')}</p>
          <button type="button" onClick={login} className={BUTTON_PRIMARY}>
            <LogIn size={18} aria-hidden="true" />
            {t('rideApp.logIn')}
          </button>
        </div>
      ) : (
        <form onSubmit={save} className={`${CARD} mt-4 flex flex-col gap-3 p-4`} noValidate>
          <div className="grid grid-cols-2 gap-3">
            <label className={LABEL}>
              {t('rideApp.ftp')}
              <span className="relative mt-1 block">
                <input
                  className={`${INPUT} mt-0 ${ftp !== '' ? 'pr-11' : ''}`}
                  inputMode="numeric"
                  value={ftp}
                  onChange={(e) => setFtp(e.target.value.trim())}
                  aria-invalid={!ftpOk}
                  placeholder={String(Math.round(def.ftpWkg * def.weightKg))}
                />
                {ftp !== '' && (
                  <button
                    type="button"
                    onClick={() => setFtp('')}
                    aria-label={t('rideApp.clearFtp')}
                    title={t('rideApp.clearFtp')}
                    data-testid="garage-ftp-clear"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-lg text-text-muted hover:bg-bg-sunken hover:text-text-main focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </span>
            </label>
            <label className={LABEL}>
              {t('rideApp.weight')}
              <input className={INPUT} inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value.trim())} aria-invalid={!kgOk} placeholder={String(def.weightKg)} />
            </label>
          </div>
          <p className="text-[14px] text-text-muted" data-testid="garage-wkg" aria-live="polite">
            {!ftpOk || !kgOk
              ? t('rideApp.profileRange')
              : ftp !== '' && kg !== ''
                ? t('rideApp.wkg', { wkg: (ftpN / kgN).toFixed(1) })
                : t('rideApp.defaultRider', { ftp: Math.round(def.ftpWkg * def.weightKg), kg: def.weightKg })}
          </p>
          {ftpOk && ftp === '' && (
            <p className="-mt-1 text-[13px] text-text-muted" data-testid="garage-adaptive-hint">
              {t('rideApp.adaptiveRaceHint')}
            </p>
          )}
          <button type="submit" className={`${BUTTON_PRIMARY} self-start`} disabled={!ftpOk || !kgOk || busy}>{t('rideApp.saveProfile')}</button>
        </form>
      )}
    </section>
  )
}

/** The 3D world's defaults on this device: weather, detail level, season, time of day and TV cameras */
function GarageWorld() {
  const { t } = useTranslation()
  const storage = lookStorage()
  const [vegetation, setVegetation] = useState(() => readVegetation(storage))
  const [size, setSize] = useState(() => readRideSize(storage))
  const [detail, setDetail] = useState<DetailPick>(() => readDetailPick(storage))
  const [season, setSeason] = useState<SeasonPick>(() => readSeasonPick(storage))
  const [time, setTime] = useState<TimePickV2>(() => readTimePick(storage))
  const [weather, setWeather] = useState<WeatherPick>(() => readWeatherPick(storage))
  const [raceMode, setRaceMode] = useState(() => readRaceViewMode(storage))
  const [tv, setTv] = useState<TvPick>(() => readTvPick(storage))
  const label = (p: string, key: (p: string) => string) => (p === 'auto' ? t('rideApp.auto') : t(key(p)))
  const detailKey = (p: string) => `world3d.detail${p[0].toUpperCase()}${p.slice(1)}`
  const group = <T extends string>(name: string, picks: readonly T[], value: T, set: (v: T) => void, key: (p: string) => string) => (
    <div role="group" aria-label={name} className="flex flex-col gap-1.5">
      <span className={LABEL}>{name}</span>
      <div className={`grid gap-1.5 max-[380px]:grid-cols-2 ${SEG_COLS[picks.filter((p) => !isDefault(p)).length] ?? 'grid-cols-3'}`}>
        {picks.map((p) => (
          <button key={p} type="button" aria-pressed={value === p} onClick={() => set(p)} className={`${SEG_BTN} ${isDefault(p) ? 'col-span-full' : ''} ${picks.length > 5 ? 'px-1 text-[13px]' : 'px-2 text-[14px]'}`}>{label(p, key)}</button>
        ))}
      </div>
    </div>
  )
  return (
    <section aria-labelledby="garage-world-title" data-testid="garage-world">
      <h2 id="garage-world-title" className={H2}>{t('rideApp.worldTitle')}</h2>
      <p className={HINT}>{t('rideApp.worldHint')}</p>
      <div className={`${CARD} mt-4 flex flex-col gap-4 p-4`}>
        {group(t('world3d.weather'), WEATHER_PICKS, weather, (p) => { setWeather(p); writeWeatherPick(storage, p) }, (p) => weatherKey(p as WeatherPick))}
        {group(t('world3d.detail'), DETAIL_PICKS, detail, (p) => { setDetail(p); writeDetailPick(storage, p) }, detailKey)}
        <ResolutionPicker value={size} onChange={(v) => { setSize(v); writeRideSize(storage, v) }}
          button={SEG_BTN + ' px-2 text-[14px]'} label={LABEL} hint={HINT + ' mt-1.5'} />
        <VegetationSwitch checked={vegetation} onChange={(v) => { setVegetation(v); writeVegetation(storage, v) }} />
        {group(t('world3d.season'), SEASON_PICKS, season, (p) => { setSeason(p); writeSeasonPick(storage, p) }, (p) => `world3d.${p}`)}
        {group(t('world3d.timeOfDay'), !pageNightOff() ? TIME_PICKS_V2 : TIME_PICKS, time, (p) => { setTime(p); writeTimePick(storage, p) }, (p) => `world3d.${p}`)}
        {group(t('world3d.tvCameras'), TV_PICKS, tv, (p) => { setTv(p); writeTvPick(storage, p) }, (p) => tvKey(p as TvPick))}
        <p className="-mt-2 text-[14px] text-text-muted">{t(tv === 'always' ? 'world3d.tvAlwaysHint' : 'world3d.tvHint')}</p>
        {group(t('world3d.raceViewMode'), ['tv', 'data'] as const, raceMode, (p) => { setRaceMode(p); writeRaceViewMode(storage, p) }, (p) => p === 'tv' ? 'world3d.tvMode' : 'world3d.dataMode')}
        <p className="-mt-2 text-[14px] text-text-muted">{t('world3d.raceViewModeHint')}</p>
      </div>
    </section>
  )
}

/** The ambient sound's volumes on this device (lib/audio/sound-settings.ts), the same ones as the 3D view's Light sheet */
function GarageSound() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="garage-sound-title" data-testid="garage-sound">
      <h2 id="garage-sound-title" className={H2}>{t('world3d.soundTitle')}</h2>
      <p className={HINT}>{t('world3d.soundNote')}</p>
      <div className={`${CARD} mt-4 p-4`}>
        <SoundSettings variant="garage" />
      </div>
    </section>
  )
}

function GuestPower() {
  const { t } = useTranslation()
  const [ftp, setFtp] = useState(() => String(readGuestFtpW() ?? ''))
  const [saved, setSaved] = useState<boolean>()
  return <form className={CARD + ' grid gap-3 p-4'} onSubmit={event => {
    event.preventDefault()
    const value = ftp ? Number(ftp) : null
    writeGuestFtpW(value)
    setSaved(readGuestFtpW() === value)
  }}>
    <label>{t('rideApp.ftp')}
      <input className={INPUT} type="number" min={50} max={700} step={1} value={ftp}
        onChange={event => { setFtp(event.target.value); setSaved(undefined) }} />
    </label>
    <button className={BUTTON_PRIMARY}>{t('rideApp.saveProfile')}</button>
    {saved !== undefined && <p role="status">{t(saved ? 'rideApp.profileSaved' : 'rideApp.profileError')}</p>}
  </form>
}
