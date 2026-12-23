import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { IndoorSession } from '../lib/indoor/indoor-session'
import type { ShifterView } from '../lib/indoor/shifter'
import type { ControllerPress, LockPhase, LockTestResult } from '../lib/indoor/controllers'
import { CONTROLLER_ACTIONS, LEARN_STEPS, actionFor, defaultButtons, learnButton, mapStorage, readControllerMap, readLabels, setAction, writeControllerMap, writeLabels, type ControllerAction, type ControllerMap } from '../lib/indoor/controller-map'
import { KNOWN_BITS, type ButtonId, type ControllerVariant } from '../lib/indoor/zwift-click'
import { recentBleLogText } from '../lib/indoor/ble-log'
import { BUTTON_SECONDARY, CARD, H2, HINT } from './ride-ui'

/** A card row with room inside it (CARD has no padding of its own) */
const ROW = `${CARD} flex flex-wrap items-center gap-3 px-4 py-3`
/** Status chips: a tint plus a dot, the words in text-main (status-coloured text alone fails AA in the light theme) */
const CHIP = 'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-semibold text-text-main'

const ACTION_KEY: Record<ControllerAction, string> = {
  harder: 'rideApp.actHarder',
  softer: 'rideApp.actSofter',
  lookBehind: 'rideApp.actLookBehind',
  lookLeft: 'rideApp.actLookLeft',
  lookRight: 'rideApp.actLookRight',
  toggleHud: 'rideApp.actToggleHud',
  lap: 'rideApp.actLap',
  pause: 'rideApp.actPause',
  turnLeft: 'rideApp.actTurnLeft',
  turnRight: 'rideApp.actTurnRight',
  none: 'rideApp.actNone',
}

/**
 * A button's name: the one learned in "Learn buttons" first, else + / − on a Click, the
 * bitmap names (RideKeyPadStatus), "Button n" for the rest. The raw bit number follows the name
 */
function useButtonName(): (id: ButtonId, variant?: ControllerVariant | null, deviceId?: string) => string {
  const { t } = useTranslation()
  return (id, variant, deviceId) => {
    if (id === 'plus') return t('rideApp.btnPlus')
    if (id === 'minus') return t('rideApp.btnMinus')
    const n = Number(id.slice(3))
    const learned = deviceId ? readLabels(mapStorage(), deviceId)[id] : undefined
    if (learned) return `${t(`rideApp.lk_${learned}`)} · ${n}`
    // A Click v2: B is its "−"
    if (variant === 'clickV2' && n === 5) return `${t('rideApp.btnMinus')} · ${t('rideApp.btnBit5')}`
    return KNOWN_BITS.includes(n) ? `${t(`rideApp.btnBit${n}`)} · ${n}` : t('rideApp.btnBitN', { n })
  }
}

function statusOf(v: ShifterView): 'connected' | 'reconnecting' | 'disconnected' {
  if (v.link.status === 'connected') return 'connected'
  if (v.link.status === 'connecting' || v.retrying) return 'reconnecting'
  return 'disconnected'
}

/**
 * The Garage's Controllers card (founder request): every Zwift controller with its name, side,
 * protocol, status and battery; a live "Button clicked" line to test each button; the button
 * mapping per device; Connect for a new one (remembered ones come back by themselves); and
 * "Copy BLE log" for a puck that still misbehaves
 */
export function GarageControllers({ session }: { session: IndoorSession }) {
  const { t } = useTranslation()
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const name = useButtonName()
  const [last, setLast] = useState<ControllerPress | null>(null)
  const [flash, setFlash] = useState(false)
  // Buttons pressed this visit, per device: the mapping lists them beside the defaults
  const [seen, setSeen] = useState<Record<string, ButtonId[]>>({})
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // "Learn buttons": the step being asked (null: off), 'done' once through; the version remounts
  // the mapping lists after a learned + / − changed their action
  const [learn, setLearn] = useState<number | 'done' | null>(null)
  const learnRef = useRef<number | 'done' | null>(null)
  const [version, setVersion] = useState(0)
  const [keepAwake, setKeepAwake] = useState(() => session.controllersKeepAwake())
  const pickKeepAwake = (on: boolean) => {
    setKeepAwake(on)
    session.setControllersKeepAwake(on)
  }
  const goLearn = (step: number | 'done' | null) => {
    learnRef.current = step
    setLearn(step)
  }

  useEffect(() => session.onControllerPressed((p) => {
    const step = learnRef.current
    if (typeof step === 'number') {
      const st = mapStorage()
      const res = learnButton(readLabels(st, p.mapKey), readControllerMap(st, p.mapKey), p.button, LEARN_STEPS[step], p.variant)
      writeLabels(st, p.mapKey, res.labels)
      writeControllerMap(st, p.mapKey, res.map)
      setVersion((x) => x + 1)
      const next = step + 1 < LEARN_STEPS.length ? step + 1 : 'done'
      learnRef.current = next
      setLearn(next)
    }
    setLast(p)
    setFlash(true)
    if (flashTimer.current) clearTimeout(flashTimer.current)
    flashTimer.current = setTimeout(() => setFlash(false), 600)
    setSeen((s) => (s[p.mapKey]?.includes(p.button) ? s : { ...s, [p.mapKey]: [...(s[p.mapKey] ?? []), p.button] }))
  }), [session])
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current) }, [])

  // The Devices section already explains when Bluetooth is unavailable.
  if (!snap.supported) return null
  const views = snap.controllers
  const linked = new Set(views.map((v) => v.id))
  const remembered = session.rememberedControllers().filter((r) => !linked.has(r.id))
  const chooserFail = snap.shifter.link.status === 'failed' && (snap.shifter.link.reason === 'btOff' || snap.shifter.link.reason === 'btDenied') && views.length === 0 ? snap.shifter.link.reason : null

  return (
    <section aria-labelledby="garage-controllers-title" data-testid="garage-controllers">
      <h2 id="garage-controllers-title" className={H2}>{t('rideApp.controllersTitle')}</h2>
      <p className={HINT}>{t('rideApp.controllersHint')}</p>
      <div className="mt-4 flex flex-col gap-3">
        {views.map((v) => <ControllerRow key={v.id ?? v.name ?? 'controller'} v={v} session={session} keepAwake={keepAwake} />)}
        {views.some((v) => v.variant === 'clickV2' || v.locked) && (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 px-1 py-1 text-[15px]" data-testid="garage-keep-awake">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-accent" checked={keepAwake} onChange={(e) => pickKeepAwake(e.target.checked)} />
            <span>
              <span className="font-semibold">{t('rideApp.keepAwake')}</span>
              <span className="block text-[13px] text-text-muted">{t('rideApp.keepAwakeHint')}</span>
            </span>
          </label>
        )}
        {remembered.map((r) => (
          <div key={r.id} className={ROW} data-testid="garage-controller" data-status="disconnected">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.name || t('indoor.shifter')}</p>
              <p className="text-[14px] text-text-muted">{t('rideApp.ctlDisconnected')}</p>
            </div>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => { void session.reconnectRememberedShifter() }}>
              {t('indoor.reconnect', { name: r.name || t('indoor.shifter') })}
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON_SECONDARY} onClick={() => { void session.connectShifter() }} data-testid="garage-connect-controller">+ {t('rideApp.connectController')}</button>
        </div>
        {chooserFail && <p role="alert" className="text-[14px]">{t(`indoor.${chooserFail}`)}</p>}

        <p
          role="status"
          aria-live="polite"
          data-testid="garage-button-clicked"
          className={`rounded-[10px] border px-3 py-2.5 text-[15px] transition-colors ${flash ? 'border-accent bg-accent-soft font-semibold text-text-main' : 'border-transparent bg-bg-sunken text-text-muted'}`}
        >
          {last ? t('rideApp.buttonClicked', { button: name(last.button, last.variant, last.mapKey), name: last.name || t('indoor.shifter') }) : t('rideApp.pressToTest')}
        </p>

        {views.some((v) => v.link.status === 'connected') && (
          <div className={`${CARD} px-4 py-3`} data-testid="garage-learn">
            {typeof learn === 'number' ? (
              <>
                <p className="text-[16px] font-semibold" role="status" aria-live="polite" data-testid="garage-learn-step">
                  {t('rideApp.learnStep', { n: learn + 1, total: LEARN_STEPS.length, button: t(`rideApp.lk_${LEARN_STEPS[learn]}`) })}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={BUTTON_SECONDARY} onClick={() => goLearn(learn + 1 < LEARN_STEPS.length ? learn + 1 : 'done')}>{t('rideApp.learnSkip')}</button>
                  <button type="button" className={BUTTON_SECONDARY} onClick={() => goLearn(null)}>{t('rideApp.learnStop')}</button>
                </div>
              </>
            ) : (
              <>
                <p className="text-[14px] text-text-muted">{learn === 'done' ? t('rideApp.learnDone') : t('rideApp.learnHint')}</p>
                <button type="button" className={`${BUTTON_SECONDARY} mt-2`} onClick={() => goLearn(0)}>{t('rideApp.learnButtons')}</button>
              </>
            )}
          </div>
        )}

        {/* One mapping per controller: a Click v2 pair shares one (its pucks relay each other) */}
        {views.filter((v, i) => v.id && views.findIndex((w) => (w.mapKey ?? w.id) === (v.mapKey ?? v.id)) === i).map((v) => (
          <ControllerMapping key={`map-${v.mapKey ?? v.id}-${version}`} v={v} seen={seen[v.mapKey ?? v.id!] ?? []} pressed={last && flash && last.mapKey === (v.mapKey ?? v.id) ? last.button : null} />
        ))}

        <details data-testid="garage-troubleshoot">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-text-muted hover:text-text-main">{t('rideApp.troubleshoot')}</summary>
          <div className="pt-2"><CopyLog /></div>
        </details>
      </div>
    </section>
  )
}

function ControllerRow({ v, session, keepAwake }: { v: ShifterView; session: IndoorSession; keepAwake: boolean }) {
  const { t } = useTranslation()
  const status = statusOf(v)
  const nm = v.name || t('indoor.shifter')
  // The protocol only when it is a problem (encrypted): "plain" is device jargon
  const meta = [
    v.model ?? null,
    v.side ? t(v.side === 'left' ? 'rideApp.ctlLeft' : 'rideApp.ctlRight') : null,
    v.battery !== undefined ? t('rideApp.ctlBattery', { pct: v.battery }) : null,
    v.refreshes ? t('rideApp.ctlRefreshes', { n: v.refreshes }) : null,
  ].filter(Boolean)
  const chip = status === 'connected' ? 'bg-success/15' : status === 'reconnecting' ? 'bg-warning/15' : 'bg-bg-sunken'
  const dot = status === 'connected' ? 'bg-success' : status === 'reconnecting' ? 'bg-warning' : 'border border-text-muted'
  const [test, setTest] = useState<{ phase: LockPhase; result?: LockTestResult } | null>(null)
  const runTest = () => {
    if (!v.id || (test && test.phase !== 'done')) return
    setTest({ phase: 'baseline' })
    void session.runControllerLockTest(v.id, (phase, result) => setTest({ phase, result }))
  }
  return (
    <div className={ROW} data-testid="garage-controller" data-status={status} data-protocol={status === 'connected' ? (v.encrypted ? 'encrypted' : 'plain') : undefined}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-semibold">{nm}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-text-muted" data-testid="garage-controller-status">
          <span className={`${CHIP} ${chip}`}>
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
            {t(status === 'connected' ? 'rideApp.ctlConnected' : status === 'reconnecting' ? 'rideApp.ctlReconnecting' : 'rideApp.ctlDisconnected')}
          </span>
          {status === 'connected' && v.encrypted && <span className={`${CHIP} bg-warning/15`}>{t('rideApp.ctlEncrypted')}</span>}
          {meta.length > 0 && <span>{meta.join(' · ')}</span>}
        </p>
        {v.locked && <p className="mt-2 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 text-[14px] text-text-main" role="status" data-testid="garage-controller-locked">{t('rideApp.ctlLocked')}</p>}
        {((keepAwake && status === 'connected' && v.variant === 'clickV2') || (test && test.phase !== 'done')) && (
          <div className="mt-2" data-testid="garage-lock-test">
            {test ? (
              <p className="text-[14px] font-semibold" role="status" aria-live="polite">
                {test.phase === 'done' && test.result
                  ? `${t('rideApp.lockPhase_done')} ${t('rideApp.lockResult', { a: test.result.baseline, b: test.result.restart, c: test.result.reconnect, d: test.result.reset })}`
                  : `${t(`rideApp.lockPhase_${test.phase}`)} ${t('rideApp.lockTestHint')}`}
              </p>
            ) : null}
            {(!test || test.phase === 'done') && (
              <button type="button" className={`${BUTTON_SECONDARY} mt-1`} onClick={runTest}>{t('rideApp.lockTest')}</button>
            )}
          </div>
        )}
      </div>
      {v.id && (
        <button type="button" onClick={() => session.disconnectController(v.id!)} aria-label={t('indoor.disconnect', { name: nm })} title={t('indoor.disconnect', { name: nm })} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent">
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/** What each button of one controller does in a ride (controller-map.ts), kept per device */
function ControllerMapping({ v, seen, pressed }: { v: ShifterView; seen: ButtonId[]; pressed: ButtonId | null }) {
  const { t } = useTranslation()
  const name = useButtonName()
  const id = v.mapKey ?? v.id!
  const [map, setMap] = useState<ControllerMap>(() => readControllerMap(mapStorage(), id))
  const learned = Object.keys(readLabels(mapStorage(), id)) as ButtonId[]
  const buttons = [...new Set<ButtonId>([...learned, ...defaultButtons(v.variant, v.side), ...seen, ...(Object.keys(map) as ButtonId[])])]
  const pick = (b: ButtonId, a: ControllerAction) => {
    const next = setAction(map, b, a, v.variant)
    setMap(next)
    writeControllerMap(mapStorage(), id, next)
  }
  return (
    <fieldset className={`${CARD} px-4 pb-3 pt-1`} data-testid="garage-mapping">
      <legend className="px-1 text-[15px] font-semibold">{t('rideApp.mappingTitle', { name: v.name || t('indoor.shifter') })}</legend>
      <p className="text-[14px] text-text-muted">{t('rideApp.mappingHint')}</p>
      <div className="mt-2 flex flex-col divide-y divide-border">
        {buttons.map((b) => {
          const label = name(b, v.variant, id)
          const current = actionFor(b, map, v.variant)
          return (
            <label key={b} data-pressed={pressed === b ? 'true' : undefined} className={`-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 text-[15px] transition-colors ${pressed === b ? 'bg-accent-soft' : ''}`}>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <select
                value={current}
                onChange={(e) => pick(b, e.target.value as ControllerAction)}
                aria-label={label}
                data-button={b}
                className="min-h-11 max-w-[55%] shrink-0 rounded-[10px] border border-border-strong bg-bg-main px-2 text-[15px] focus-visible:outline-2 focus-visible:outline-accent"
              >
                {CONTROLLER_ACTIONS.map((a) => <option key={a} value={a}>{t(ACTION_KEY[a])}</option>)}
              </select>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** The last 200 BLE events to the clipboard (or shown to copy by hand) */
function CopyLog() {
  const { t } = useTranslation()
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [text, setText] = useState('')
  const copy = async () => {
    const log = recentBleLogText()
    setText(log)
    try {
      await navigator.clipboard.writeText(log)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <div className="flex flex-col gap-2" data-testid="garage-ble-log">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BUTTON_SECONDARY} onClick={() => { void copy() }}>{t('rideApp.copyLog')}</button>
        {state === 'copied' && <span role="status" className="text-[14px]">{t('rideApp.copied')}</span>}
      </div>
      <p className="text-[13px] text-text-muted">{t('rideApp.copyLogHint')}</p>
      {state === 'failed' && (
        <>
          <p role="alert" className="text-[14px]">{t('rideApp.copyFailed')}</p>
          <textarea readOnly value={text} rows={6} className="w-full rounded-[10px] border border-border-strong bg-bg-main p-2 font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} data-testid="garage-ble-log-text" />
        </>
      )}
    </div>
  )
}
