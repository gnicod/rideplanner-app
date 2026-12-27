import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DeviceKind, DeviceView } from '../../lib/indoor/device-manager'
import { CadenceEditor } from './CadenceTarget'
import { DeviceRow } from './DeviceRow'
import type { IndoorRide } from './use-indoor-ride'
import { BLE_LOG_ON, downloadBleLog } from '../../lib/indoor/ble-log'
import { ShifterFrames } from './ShifterFrames'
import { ModeLabel } from './CoachPlan'
import { clock } from '../../lib/indoor/ghosts'
import { TodayCard } from './TodayCard'

const BTN_ACCENT = 'min-h-14 px-5 rounded-xl bg-accent text-accent-foreground text-[16px] font-semibold hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const BTN_PLAIN = 'min-h-11 px-4 rounded-xl border border-border-strong text-[15px] font-semibold hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent'
const SENSORS: DeviceKind[] = ['hr', 'power', 'cadence']
const LABEL_KEY: Record<DeviceKind, string> = { trainer: 'indoor.trainer', hr: 'indoor.hr', power: 'indoor.power', cadence: 'indoor.cadence' }

/**
 * "Get ready" (UX §1): the trainer slot first, heart rate, power meter and cadence behind
 * "Add sensors", "Ride without a trainer", and a sticky Start that pedalling also triggers.
 * Full screen on phones, a 480 px dialog on desktop. Opened again mid-ride from ⋯ to add a
 * sensor; Esc closes only this sheet. No Ghosts row until B3 (no dead controls). `extra`: the
 * race-mode choice (components/race-mode/RaceSetup.tsx) on top, before a ride starts
 */
export function GetReadySheet({ ride, extra, racing }: { ride: IndoorRide; extra?: ReactNode; racing: boolean }) {
  const { t } = useTranslation()
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { titleRef.current?.focus() }, [])
  const close = ride.closeSetup
  useEffect(() => {
    // Capture: the view's own Esc (close the 3D world) must not see it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [close])

  const { snap } = ride
  const { trainer } = snap
  const view = (k: DeviceKind): DeviceView => snap[k]
  const remembered = (kind: DeviceKind) => snap.remembered.find((d) => d.kind === kind && d.name)
  // A chooser that failed before any pick (Bluetooth off or blocked) has no row: its cause sits under the button
  const chooserFail = (kind: DeviceKind) => {
    const d = view(kind)
    return d.link.status === 'failed' && (d.link.reason === 'btOff' || d.link.reason === 'btDenied') ? d.link.reason : null
  }
  const showRow = (kind: DeviceKind) => view(kind).link.status !== 'idle' && !chooserFail(kind)
  const selected = ride.pick
  const riding = ride.mode === 'trainer'
  const erg = !racing && ride.pick?.mode === 'erg'
  const needsControl = erg && (trainer.control !== 'ok' || trainer.link.status !== 'connected')
  const simulate = t(erg ? 'indoor.wkSimulate' : 'indoor.noTrainer')
  const value = (k: DeviceKind): string | null => {
    const d = view(k)
    // A trainer reports 0 W before anyone pedals: "–" until real watts arrive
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
      note={k === 'trainer' && trainer.control === 'refused' ? t('indoor.noControl', { name: trainer.name || t('indoor.trainer') }) : null}
      onDisconnect={() => ride.disconnect(k)}
      onReconnect={() => ride.reconnect(k)}
    />
  )
  const cadenceDev = snap.cadenceFrom ? view(snap.cadenceFrom) : null
  const sensorFail = SENSORS.map(chooserFail).find(Boolean) ?? null

  return (
    <div className="absolute inset-0 z-10 sm:grid sm:place-items-center sm:bg-scrim/50 sm:p-6" data-testid="indoor-setup-wrap">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="indoor-setup-title"
        data-testid="indoor-setup"
        className="relative flex flex-col h-full w-full bg-bg-main text-text-main sm:h-auto sm:max-h-[90vh] sm:w-[480px] sm:rounded-2xl sm:shadow-2xl overflow-hidden"
      >
        <header className="flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2">
          <h2 id="indoor-setup-title" ref={titleRef} tabIndex={-1} className="font-display text-[22px] font-semibold outline-none">{t('indoor.setupTitle')}</h2>
          <button type="button" onClick={close} aria-label={t('world3d.close')} title={t('world3d.close')} className="w-11 h-11 grid place-items-center rounded-lg hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 pb-4 flex flex-col gap-4">
          {/* Race mode (?ff=world3d,race): Free ride or Race, before the devices */}
          {ride.mode !== 'trainer' && extra}
          {ride.pending && (
            <div className="flex flex-col gap-3 rounded-xl border border-border-strong bg-bg-card p-3" data-testid="indoor-resume">
              <p className="text-[15px]">{t('indoor.resumeAsk')}</p>
              <p className="tabular-nums">{t('indoor.recordedTime', { time: clock(ride.pending.samples.at(-1)!.mt) })}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BTN_PLAIN} onClick={ride.savePending}>{t('indoor.saveRide')}</button>
                <button type="button" className={BTN_ACCENT} onClick={ride.resume}>{t('indoor.resumeRide')}</button>
                <button type="button" className={BTN_PLAIN} onClick={ride.discard}>{t('indoor.deleteRide')}</button>
              </div>
            </div>
          )}
          {!racing && ride.mode === 'preview' && !ride.pending && (selected ? (
            <section className="rounded-xl border border-accent bg-bg-card p-3" data-testid="coach-selected">
              <h3 className="font-semibold">{selected.workout.name}</h3>
              {selected.adapted && <p className="text-sm">{t('indoor.coachApplied', { watts: Math.round(selected.workout.ftp * 0.65) })}</p>}
              <p className="text-sm">{Math.round(selected.workout.totalSeconds / 60)} min</p>
              <div role="group" aria-label={t('indoor.chooseMode')} className="my-2 grid grid-cols-2 gap-2">
                {(['group', 'pacer', 'erg'] as const).map(mode =>
                  mode === 'erg' && selected.workout.source === 'manual' ? null :
                    <button type="button" key={mode} aria-pressed={selected.mode === mode}
                      className={'rounded-xl border border-border p-2 text-sm font-semibold aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent ' +
                        (mode === 'erg' ? 'col-span-2' : '')}
                      data-testid={'mode-' + mode} onClick={() => ride.setPick({ ...selected, mode })}>
                      <ModeLabel mode={mode} explain />
                    </button>)}
              </div>
              <p className="text-sm text-text-muted">{t(selected.mode === 'group' ? 'indoor.wkGroupHint' : selected.mode === 'pacer' ? 'indoor.wkFollow' : 'indoor.wkRideHint')}</p>
              <CadenceEditor key={[selected.workout.id, selected.cadence?.low, selected.cadence?.high].join('-')}
                pick={selected} onPick={ride.setPick} />
              <button className="min-h-11 underline" type="button" onClick={() => ride.setPick(null)}>{t('indoor.wkRemove')}</button>
            </section>
          ) : <TodayCard owner={ride.coachOwner} getToken={ride.getToken} loggedIn={ride.loggedIn} onPick={ride.setPick} />)}
          {!snap.supported ? (
            <div className="flex flex-col gap-4" data-testid="indoor-unsupported">
              <p className="text-[16px] leading-snug">{t('indoor.unsupported')}</p>
              <button type="button" className={BTN_ACCENT} onClick={ride.rideWithout}>{simulate}</button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <h3 className="text-[13px] uppercase tracking-[0.08em] text-text-muted font-semibold">{t('indoor.trainer')}</h3>
                {showRow('trainer') ? row('trainer') : (
                  <div className="flex flex-col gap-2">
                    {remembered('trainer') && (
                      <button type="button" className={BTN_PLAIN} onClick={() => ride.reconnectRemembered('trainer')}>
                        {t('indoor.reconnect', { name: remembered('trainer')?.name })}
                      </button>
                    )}
                    <button type="button" className={BTN_ACCENT} onClick={() => ride.connect('trainer')}>{t('indoor.connectTrainer')}</button>
                    <p className="text-[14px] text-text-muted">{t('indoor.pairIntro')}</p>
                    {chooserFail('trainer') && <p role="alert" className="text-[14px]">{t(`indoor.${chooserFail('trainer')}`)}</p>}
                  </div>
                )}
                {cadenceDev && snap.cadenceRpm !== undefined && (
                  <p className="flex items-baseline gap-2 px-1 text-[14px]" data-testid="indoor-cadence-from">
                    <span className="font-semibold">{t('indoor.cadence')}</span>
                    <span className="text-text-muted truncate">{t('indoor.from', { name: cadenceDev.name || t(LABEL_KEY[cadenceDev.kind]) })}</span>
                    <span className="ml-auto font-display font-bold tabular-nums">{Math.round(snap.cadenceRpm)} rpm</span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {SENSORS.filter(showRow).map(row)}
                <div className="flex flex-wrap gap-2">
                  {SENSORS.filter((k) => !showRow(k) && remembered(k)).map((k) => (
                    <button key={k} type="button" className={`${BTN_PLAIN} flex flex-col items-start py-1.5`} onClick={() => ride.reconnectRemembered(k)} data-testid={`indoor-remembered-${k}`}>
                      <span>{t('indoor.reconnect', { name: remembered(k)?.name })}</span>
                      <span className="text-[13px] font-normal text-text-muted">{t(LABEL_KEY[k])}</span>
                    </button>
                  ))}
                  {SENSORS.some((k) => !showRow(k)) && (
                    <button type="button" className={BTN_PLAIN} onClick={() => ride.connect('sensor')}>+ {t('indoor.addSensors')}</button>
                  )}
                </div>
                {sensorFail && <p role="alert" className="w-full text-[14px]">{t(`indoor.${sensorFail}`)}</p>}
              </div>

              <ShifterSection ride={ride} />

              {!riding && !ride.pick && <GhostsRow ride={ride} />}

              {/* Review aid for real-trainer tests (?w3dble=log): English only */}
              {BLE_LOG_ON && <button type="button" onClick={downloadBleLog} className="self-start min-h-11 px-3 rounded-lg border border-dashed border-border-strong text-[13px]" data-testid="indoor-ble-log">BLE log (JSON)</button>}

              {!riding && (
                <button type="button" onClick={ride.rideWithout} className="self-start min-h-11 px-1 text-[15px] font-semibold text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">
                  {simulate}
                </button>
              )}
            </>
          )}
        </div>

        {snap.supported && (riding || (snap.powerFrom !== null && !ride.pending)) && (
          <footer className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-bg-card px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
            {riding ? (
              <button type="button" className={`${BTN_ACCENT} flex-1`} onClick={close} data-testid="indoor-start">{t('indoor.resume')}</button>
            ) : (
              <>
                <span className="flex-1 text-[15px] text-text-muted">{needsControl ? t('indoor.wkControl') : ride.pick ? t('indoor.wkConfirm') : t('indoor.pedalToStart')}</span>
                <button type="button" className={`${BTN_ACCENT} min-w-32 disabled:opacity-50`} disabled={needsControl} onClick={ride.start} data-testid="indoor-start">{t(racing ? 'raceMode.enter' : 'indoor.start')}</button>
              </>
            )}
          </footer>
        )}
      </section>
    </div>
  )
}

/**
 * The Ghosts row (UX §1, §4, spec D1, D2): Previous ride (Last, or Best when a faster full ride
 * exists) and Estimated you, each switchable; "Ride this route once to race yourself." when
 * there is no previous ride. Estimated you says what it assumes
 */
function GhostsRow({ ride }: { ride: IndoorRide }) {
  const { t } = useTranslation()
  const [note, setNote] = useState(false)
  const g = ride.ghosts
  const e = g.estimate
  const CHECK = 'flex items-center gap-3 min-h-11 text-[15px] font-semibold cursor-pointer'
  const BOX = 'w-5 h-5 accent-[var(--color-accent)]'
  return (
    <div role="group" aria-labelledby="indoor-race-against" className="flex flex-col gap-1 rounded-xl border border-border bg-bg-card px-3 py-2" data-testid="indoor-ghosts-row">
      <h3 id="indoor-race-against" className="text-[13px] uppercase tracking-[0.08em] text-text-muted font-semibold">{t('indoor.raceAgainst')}</h3>
      {g.previous ? (
        <div className="flex flex-wrap items-center gap-x-4">
          <label className={CHECK}>
            <input type="checkbox" className={BOX} checked={g.showPrevious} onChange={(ev) => g.setShowPrevious(ev.target.checked)} />
            <span className="border-l-[6px] border-[#e0187a] pl-2">{t('indoor.previousRide')}</span>
          </label>
          {g.hasBest && (
            <div role="group" aria-label={t('indoor.previousRide')} className="flex rounded-lg border border-border-strong overflow-hidden">
              {(['last', 'best'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={g.mode === m} onClick={() => g.setMode(m)} className="min-h-11 min-w-16 px-3 text-[14px] font-semibold aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-2 focus-visible:outline-accent">
                  {t(`indoor.${m}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="min-h-11 flex items-center text-[15px] text-text-muted" data-testid="indoor-no-ghost">{t('indoor.noGhost')}</p>
      )}
      <label className={CHECK}>
        <input type="checkbox" className={BOX} checked={g.showEstimated} onChange={(ev) => g.setShowEstimated(ev.target.checked)} />
        <span className="border-l-4 border-dotted border-[#0f9e8a] pl-2">{t('indoor.estimatedYou')}</span>
      </label>
      <button type="button" aria-expanded={note} onClick={() => setNote((v) => !v)} className="self-start text-left min-h-11 text-[14px] text-text-muted underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent" data-testid="indoor-estimate-label">
        {e.isDefault ? t('indoor.defaultRider', { wkg: e.wkg, kg: e.kg, cda: e.cda }) : t('indoor.estimateChip', { effort: t(`timeline.efforts.${e.effort}`), pct: e.intentPct })}
      </button>
      {note && <p className="text-[14px]" data-testid="indoor-estimate-note">{t('indoor.estimateNote', { ftp: e.ftpW, intent: e.intentPct, kg: e.kg, cda: e.cda })}</p>}
    </div>
  )
}

/**
 * The Zwift Click (shift remote for the virtual gears): its row once paired, with the gear it
 * set, else Connect (and Reconnect for the remembered one). Without a Click the gears still
 * shift from the bar's buttons or [ and ]
 */
function ShifterSection({ ride }: { ride: IndoorRide }) {
  const { t } = useTranslation()
  const sh = ride.snap.shifter
  const name = sh.name || t('indoor.shifter')
  const chooserFail = sh.link.status === 'failed' && (sh.link.reason === 'btOff' || sh.link.reason === 'btDenied') ? sh.link.reason : null
  const failText = sh.link.status === 'failed' && (sh.link.reason === 'noAnswer' || sh.link.reason === 'reconnectFailed') ? t('indoor.shifterNoAnswer', { name }) : null
  const value = `${t('indoor.gear')} ${ride.snap.gear}`
  const label = sh.battery !== undefined ? `${t('indoor.shifter')} · ${t('indoor.battery', { pct: sh.battery })}` : t('indoor.shifter')
  return (
    <div className="flex flex-col gap-2" data-testid="indoor-shifter-section">
      <h3 className="text-[13px] uppercase tracking-[0.08em] text-text-muted font-semibold">{t('indoor.gears')}</h3>
      {sh.link.status !== 'idle' && !chooserFail ? (
        <DeviceRow device={sh} label={label} value={value} failText={failText} onDisconnect={ride.disconnectShifter} onReconnect={ride.reconnectShifter} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {ride.rememberedShifter && (
            <button type="button" className={BTN_PLAIN} onClick={ride.reconnectRememberedShifter} data-testid="indoor-remembered-shifter">{t('indoor.reconnect', { name: ride.rememberedShifter })}</button>
          )}
          <button type="button" className={BTN_PLAIN} onClick={ride.connectShifter}>+ {t('indoor.connectShifter')}</button>
        </div>
      )}
      {sh.link.status === 'connected' && <ShifterFrames sh={sh} className="text-[14px] font-mono" />}
      <p className="text-[14px] text-text-muted">{t('indoor.shifterIntro')}</p>
      {chooserFail && <p role="alert" className="text-[14px]">{t(`indoor.${chooserFail}`)}</p>}
    </div>
  )
}
