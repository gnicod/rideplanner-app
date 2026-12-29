import { isTeamCommand, type Command } from '../lib/race/team-commands'
import { trackDevice } from '../lib/analytics'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_TITLE } from '../components/ui/styles'
import { currentOwner, DEVICE } from '../lib/access'
import { applyScene, type SceneControls } from './scene'
import type { LiveNotices } from '../lib/indoor/live-notices'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { QrCode } from '../components/roadbook/QrCode'
import { CONTROLLER_ACTIONS, type ControllerAction } from '../lib/indoor/controller-map'
import { allowed, workoutFrame, type Frame, type Link } from './protocol'
import type { RaceErgSnapshot } from '../lib/race/race-erg'
import { course } from './course'
import { positionAt } from '../lib/indoor/recorder'
import { climbsFor } from '../lib/climbs'
import { connect } from './link'
import type { IndoorRide } from '../components/indoor/use-indoor-ride'
import type { JunctionAhead } from '../lib/free-ride/turns'
import type { ElevationPoint } from '../types'
import { radioVolume, radioSender, type SendRadio } from './radio'

interface Props {
  onTeamOrder(cmd: Command): void
  phoneRadio: { current: SendRadio | null }
  scene: SceneControls
  notices: LiveNotices
  race: Frame['race']
  raceErg?: {
    snapshot: RaceErgSnapshot | null
    step(delta: number): void
    nudge(deltaW: number): void
    selectPreset(index: number): void
    toggle(): void
  }
  ride: IndoorRide
  name: string
  paused: boolean
  blocked: boolean
  hidden: boolean
  speedKmh?: number
  power: number | null
  distance: number
  grade: number
  points: ElevationPoint[]
  localM: number
  world?: string
  scenic: boolean
  openEnded: boolean
  idle(): void
  turns: boolean
  ahead(): JunctionAhead | null
  open: boolean
  hide(): void
  stop(): void
}

function frame(p: Props): Frame {
  const { ride, name, paused, blocked, hidden, power, distance, grade, points, turns } = p
  const { snap, session, workout } = ride
  const position = positionAt(points, p.localM)
  const climb = climbsFor(points).find(c => c.endDist > p.localM)
  const count = Math.min(points.length, 80)
  const profile = Array.from({ length: count }, (_, i) =>
    Math.round(points[Math.round(i * (points.length - 1) / Math.max(1, count - 1))].elevation))
  return {
    radioVolume: radioVolume(), notice: p.notices.current(), scene: p.scene.state,
    race: p.race, raceErg: p.raceErg?.snapshot ?? null, localM: p.localM, rider: [position.lon, position.lat],
    climb: climb && { start: climb.startDist, top: climb.endDist, grade: climb.avgGrad },
    stamp: Date.now(), name: name.slice(0, 120), paused, blocked, hidden, training: ride.mode === 'trainer',
    erg: session.ergWatts() !== null, power, speedKmh: p.speedKmh, rpm: snap.cadenceRpm, bpm: snap.hr.bpm,
    distance, grade, gear: snap.gear, elapsed: session.elapsedS(), turns,
    ahead: turns ? p.ahead() : null, profile,
    workout: workoutFrame(workout.active), finished: !!workout.result,
  }
}

export default function Host(props: Props) {
  const current = useRef(props)
  useLayoutEffect(() => { current.current = props })
  const [link, setLink] = useState<Link>({ status: 'connecting' })
  // Count the phone once on the ride host. Frame stalls on the phone
  // are not disconnects and no pairing code or phone metadata is needed.
  const pairing = useRef<'idle' | 'pairing' | 'online' | 'waiting'>('idle')
  useEffect(() => {
    if (currentOwner() === DEVICE) return
    const previous = pairing.current
    if (link.status === 'online') {
      if (previous === 'online') return
      const reconnect = previous === 'waiting'
      trackDevice(reconnect ? 'reconnect_success' : 'pair_connected', 'phone',
        previous === 'pairing' ? 'manual' : 'automatic')
      pairing.current = 'online'
    } else if (link.status === 'authError' || link.status === 'ended') {
      if (previous === 'pairing' || previous === 'waiting') {
        trackDevice(previous === 'waiting' ? 'reconnect_failed' : 'pair_failed', 'phone',
          previous === 'waiting' ? 'automatic' : 'manual', undefined, link.status)
      }
      pairing.current = 'idle'
    } else if (previous === 'online') {
      pairing.current = 'waiting'
    } else if (previous === 'idle' && (props.open || link.status === 'confirm')) {
      pairing.current = 'pairing'
      trackDevice('pair_start', 'phone', 'manual')
    } else if (previous === 'pairing' && !props.open && link.status === 'idle') {
      pairing.current = 'idle'
      trackDevice('pair_cancel', 'phone', 'manual')
    }
  }, [link.status, props.open])
  const socket = useRef<ReturnType<typeof connect> | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (currentOwner() === DEVICE) return
    const notices = current.current.notices
    const { phoneRadio } = current.current
    let online = false
    let readyAt = 0
    let sent: ElevationPoint[] | undefined
    const client = connect('host', '', next => {
      readyAt = 0
      online = next.status === 'online'
      notices.setConnected(online)
      sent = undefined
      setLink(next)
      if (next.status === 'idle' && !current.current.open) current.current.idle()
      if (online) current.current.hide()
      if (next.status === 'ended' && !current.current.open) current.current.stop()
    }, { name: current.current.name, getToken: () => current.current.ride.getToken() })
    socket.current = client
    const send = () => {
      if (!online || !client.connected) return
      const p = current.current
      if (sent !== p.points) {
        client.emit('route', course(p.points, p.world, p.scenic, p.openEnded))
        sent = p.points
      }
      client.volatile.emit('state', frame(p))
    }
    const fresh = (stamp: number) => {
      const age = Date.now() - stamp
      return online && age >= 0 && age <= 2500
    }
    client.on('radioReady', (ready: boolean, stamp: number) => {
      if (fresh(stamp)) readyAt = ready ? stamp : 0
    })
    phoneRadio.current = radioSender(
      () => online && client.connected && !!current.current.race && fresh(readyAt),
      cue => client.emit('radio', cue),
    )
    client.on('scene', (key: unknown, value: unknown, stamp: number) => {
      const p = current.current
      if (fresh(stamp) && !p.blocked) applyScene(p.scene, key, value)
    })
    client.on('press', (action: ControllerAction, stamp: number) => {
      if (!fresh(stamp) || !CONTROLLER_ACTIONS.includes(action)) return
      const p = current.current
      const f = frame(p)
      if (!allowed(f, action)) return
      if (p.raceErg?.snapshot?.active && (action === 'harder' || action === 'softer')) {
        p.raceErg.step(action === 'harder' ? 1 : -1)
      } else {
        p.ride.session.controllerAction(action, 'buttons')
      }
    })
    client.on('teamOrder', (cmd: unknown, stamp: number) => {
      const p = current.current
      if (fresh(stamp) && !p.blocked && !p.paused && p.race?.team && !p.race.finished && isTeamCommand(cmd))
        p.onTeamOrder(cmd)
    })
    client.on('raceErg', (cmd: unknown, stamp: number) => {
      const p = current.current
      if (!fresh(stamp) || p.blocked || !p.raceErg?.snapshot?.available) return
      if (cmd === 'toggle') p.raceErg.toggle()
      else if (cmd === 'up5') p.raceErg.nudge(5)
      else if (cmd === 'down5') p.raceErg.nudge(-5)
      else if (typeof cmd === 'number' && Number.isInteger(cmd) && cmd >= 0 && cmd <= 4) p.raceErg.selectPreset(cmd)
    })
    const timer = setInterval(send, 400)
    return () => {
      phoneRadio.current = null
      notices.setConnected(false)
      clearInterval(timer)
      client.off()
      if (client.connected) client.emit('leave')
      client.disconnect()
    }
  }, [])
  useEffect(() => {
    const modal = dialog.current
    if (props.open || link.status === 'confirm') modal?.showModal()
    else modal?.close()
  }, [props.open, link.status])
  const paired = link.status === 'online' || link.status === 'waiting'
  const close = paired ? props.hide : currentOwner() === DEVICE ? props.stop : props.idle
  return <dialog ref={dialog} onKeyDown={e => e.stopPropagation()} onCancel={close} className="m-auto w-[min(90vw,390px)] rounded-sheet bg-bg-card p-6 text-center font-sans text-text-main backdrop:bg-black/70">
    <h2 className={SECTION_TITLE + ' mb-4'}>RidePlanner Companion</h2>
    {currentOwner() === DEVICE ? <p>Sign in on both devices to use Companion.</p> : !paired && <>
      {link.status === 'idle' && <p>Open Companion on your phone and log in with the same account. Your ride will appear automatically.</p>}
      {link.status === 'authError' && <p>Sign in again to connect automatically.</p>}
    </>}
    {link.code && <>
      <p>Scan with your phone camera or enter this code in the Companion app.</p>
      <QrCode label="Pair Companion" className="mx-auto my-4 size-52 rounded-lg bg-white p-3" value={location.origin + '/companion/#' + link.code} />
      <strong className="text-3xl tracking-widest">{link.code}</strong>
      <p className="mt-2 text-sm text-text-muted">Expires in two minutes</p>
      {['localhost','127.0.0.1'].includes(location.hostname) && <p className="mt-2 text-amber-300">Open Ride using an address reachable from your phone. Localhost only works on this computer.</p>}
    </>}
    {link.status === 'connecting' && <p>Connecting to Companion…</p>}
    {link.status === 'ended' && <p>Pairing expired or disconnected. Close and start again.</p>}
    {link.status === 'confirm' && <>
      <p>Only allow control if your phone shows this number. Your phone will see your route, position, workout and heart rate.</p>
      <div className="my-4 text-4xl font-bold tracking-widest">{link.match}</div>
      <button className={BUTTON_PRIMARY + ' w-full'} onClick={() => socket.current?.emit('approve', link.match)}>Allow phone</button>
    </>}
    {paired && <>
      <p>{link.status === 'online' ? 'Phone connected' : 'Waiting for your phone to reconnect…'}</p>
      <button className={BUTTON_SECONDARY + ' mt-4 w-full'} onClick={props.stop}>Disconnect phone</button>
    </>}
    <button className={BUTTON_SECONDARY + ' mt-3 w-full'} onClick={close}>{paired ? 'Back to ride' : 'Close'}</button>
  </dialog>
}
