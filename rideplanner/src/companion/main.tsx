import { TeamCall } from './TeamCall'
import type { Command } from '../lib/race/team-commands'
import { track } from '../lib/analytics'
import { CadenceGuide } from '../components/indoor/CadenceTarget'
import { validCadence } from '../lib/indoor/cadence-target'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, SEGMENT, SEGMENT_TRACK, TAB_TITLE } from '../components/ui/styles'
import { accountsEnabled } from '../lib/access'
import { Scene } from './Scene'
import type { SceneKey } from './scene'
import { AccessProvider } from '../AccessProvider'
import { useAuth0 } from '@auth0/auth0-react'
import { LiveMap } from './LiveMap'
import { validCourse, type Course } from './course'
import { RideMenu } from './RideMenu'
import { Race } from './Race'
import { usePhoneRadio } from './use-phone-radio'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Monitor, SlidersHorizontal, Trophy } from 'lucide-react'
import '../index.css'
import { useScreenWakeLock } from '../hooks/use-screen-wake-lock'
import type { ControllerAction } from '../lib/indoor/controller-map'
import { registerIndoorStrings } from '../components/indoor/strings'
import { clearSession, connect } from './link'
import { allowed, clock, type Frame, type Link, type RaceErgCommand } from './protocol'
import { Editor, Remote } from './Remote'
import { Workout } from './Workout'

registerIndoorStrings()
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/companion/sw.js', { scope: '/companion/' }).catch(() => {})
}

const invite = /^#(\d{8})$/.exec(location.hash)?.[1]
if (invite) history.replaceState(null, '', location.pathname)
const primary = BUTTON_PRIMARY + ' py-4'

export function Companion() {
  const { isAuthenticated, isLoading, getAccessTokenSilently, loginWithRedirect, logout, error, user } = useAuth0()
  const [automatic, setAutomatic] = useState(true)
  const [route, setRoute] = useState<Course | null>(null)
  const account = automatic && isAuthenticated && !!user?.sub
  const [link, setLink] = useState<Link>({ status: 'connecting' })
  const [frame, setFrame] = useState<Frame | null>(null)
  const [tab, setTab] = useState<'Remote' | 'Map' | 'Workout' | 'Race' | 'Scene' | 'Edit' | 'Connection'>(invite ? 'Remote' : 'Map')
  const connected = link.status === 'online' && !!frame
  useEffect(() => { if (connected) track('companion_connected') }, [connected])
  useEffect(() => { if (connected) track('companion_tab', { tab }) }, [connected, tab])
  const [pending, setPending] = useState('')
  const [launchError, setLaunchError] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => {
      setPending('')
      setLaunchError(true)
    }, 120000)
    return () => clearTimeout(timer)
  }, [pending])
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(''), 1800)
    return () => clearTimeout(timer)
  }, [feedback])
  const socket = useRef<ReturnType<typeof connect> | null>(null)
  const received = useRef(0)
  useScreenWakeLock(true)
  const radioReady = usePhoneRadio(socket.current, frame)

  useEffect(() => {
    if (!account) return
    let active = true
    let firstFrame = true
    const client = connect('phone', '', status => {
      if (!active) return
      setLink(status)
      if (status.status === 'online' || status.launchers?.some(pc => pc.phase === 'ready')) {
        setPending('')
        setLaunchError(false)
      }
      if (status.status !== 'online') {
        firstFrame = true
        setFrame(null)
        setRoute(null)
      }
      if (status.status === 'idle') setTab('Map')
      if (status.status === 'ended') {
        setAutomatic(false)
        setTab('Remote')
      }
    }, account ? { getToken: () => getAccessTokenSilently() } : undefined)
    socket.current = client
    client.on('route', (course: Course) => setRoute(validCourse(course) ? course : null))
    client.on('state', (data: Frame) => {
      if (firstFrame && data.workout) setTab('Workout')
      firstFrame = false
      received.current = Date.now()
      setFrame(data)
    })
    const timer = setInterval(() => {
      if (Date.now() - received.current > 3000) setFrame(null)
    }, 1000)
    return () => {
      active = false
      clearInterval(timer)
      client.off()
      client.disconnect()
    }
  }, [account, user?.sub, getAccessTokenSilently])

  function leave() {
    const client = socket.current
    if (client?.connected) client.emit('leave')
    client?.disconnect()
    clearSession()
    setAutomatic(false)
    setRoute(null)
    setFrame(null)
    setTab('Remote')
    setLink({ status: 'connecting' })
  }

  function changeScene(key: SceneKey, value: string | number) {
    if (!frame?.scene || frame.blocked || !socket.current?.connected || Date.now() - received.current > 2000) return
    socket.current.emit('scene', key, value, frame.stamp)
  }

  function press(action: ControllerAction) {
    if (!frame || !allowed(frame, action) || !socket.current?.connected || Date.now() - received.current > 2000) return
    socket.current.emit('press', action, frame.stamp)
    setFeedback(action === 'lap' ? 'Lap requested' : action.startsWith('turn') ? 'Turn requested' : '')
  }

  function sendOrder(cmd: Command) {
    if (!frame?.race?.team || frame.blocked || frame.paused || !socket.current?.connected || Date.now() - received.current > 2000) return
    socket.current.emit('teamOrder', cmd, frame.stamp)
  }

  function sendRaceErg(cmd: RaceErgCommand) {
    if (!frame || frame.blocked || !frame.raceErg?.available || !socket.current?.connected || Date.now() - received.current > 2000) return
    socket.current.emit('raceErg', cmd, frame.stamp)
  }

  const login = () => loginWithRedirect({ appState: { returnTo: '/companion/' } })
  const signOut = () => {
    leave()
    void logout({ logoutParams: { returnTo: location.origin } })
  }
  if (!accountsEnabled) return <section className={CARD + ' my-auto space-y-2 p-5'}>
    <h1 className={TAB_TITLE}>RidePlanner Companion</h1>
    <p className="text-text-muted">Companion needs an installation with accounts enabled.</p>
  </section>
  if (!isLoading && !isAuthenticated) return <button className={primary} onClick={login}>Sign in to connect Companion</button>
  if (isLoading) return <p className="my-auto text-center">Checking your account…</p>
  const browsing = link.status === 'idle' && !pending && !link.rides?.length && !!link.launchers?.length
  if (account && (link.status === 'idle' || link.status === 'authError')) return <div className={browsing ? 'ride-home -mx-4 -my-1 grid min-h-full shrink-0 content-start gap-4 bg-bg-main px-4 py-3' : 'my-auto flex flex-col gap-5'}>
    {!browsing && <><img className="size-16 rounded-2xl border border-white/15" src="/companion/icon.svg" alt="" />
    <p className="truncate text-sm text-text-muted">{user?.name || user?.email || 'Signed in'}</p></>}
    {link.status === 'authError' ? <>
      <h1 className={TAB_TITLE}>Couldn’t connect to your account</h1>
      <button className={primary} onClick={login}>Log in again</button>
    </> : pending ? <>
      <h1 className={TAB_TITLE} role="status">{pending}</h1>
      <p>Keep Ride visible on your PC. If prompted, finish setup there.</p>
      <button className={BUTTON_SECONDARY} onClick={() => setPending('')}>Back to connection</button>
    </> : link.rides?.length ? <>
      <h1 className={TAB_TITLE}>Choose your ride</h1>
      {link.rides.map((ride, i) => <button key={ride.id} className={primary}
        onClick={() => socket.current?.emit('selectRide', ride.id)}>PC {i+1} · {ride.name}</button>)}
    </> : link.launchers?.length ? <>
      {link.launchers.some(pc => pc.phase === 'ready') && <h1 className={TAB_TITLE}>Ready on PC</h1>}
      {link.launchers.map(pc => <RideMenu key={pc.id} pc={pc} launch={(index, workout) => {
        if (!socket.current?.connected) return
        setLaunchError(false)
        if (workout) {
          setPending('Loading workout on PC…')
          socket.current.volatile.emit('launchWorkout', pc.id, index, workout.session, workout.mode)
        } else {
          setPending(pc.cards?.[index]?.kind === 'today' ? 'Starting today’s workout…' : pc.phase === 'choose' ? 'Loading course on PC…' : 'Updating Ride on PC…')
          socket.current.volatile.emit('launchRace', pc.id, index)
        }
      }} />)}
    </> : <>
      <h1 className={TAB_TITLE}>Waiting for your PC</h1>
      <p>Open Ride home on your PC with this account to choose a race, free ride or workout here. Keep the tab visible. The live map opens when you start riding.</p>
    </>}
    {launchError && <p role="alert">No response yet. Check the race screen on your PC.</p>}
    <button className="min-h-12" onClick={signOut}>Log out</button>
  </div>
  if (!account) return <div className="my-auto flex flex-col gap-5">
    {error && <p role="alert">Login was unsuccessful. Try again.</p>}
    <button className={primary} onClick={() => {
      setTab('Map')
      setLink({ status: 'connecting' })
      setAutomatic(true)
    }}>Connect to my ride</button>
    <button className="min-h-12" onClick={signOut}>Log out</button>
  </div>

  if (!frame || link.status !== 'online') return <div className="my-auto space-y-5 text-center">
    <h1 className={TAB_TITLE}>{link.match ? 'Confirm on your PC' : link.status === 'waiting' ? 'Waiting for your PC' : 'Connecting to your ride…'}</h1>
    {link.match && <><p className="text-5xl font-bold tracking-widest text-accent">{link.match}</p><p>Choose Allow phone only if the numbers match.</p></>}
    <button className="min-h-12 underline" onClick={leave}>Cancel pairing</button>
  </div>
  if (tab === 'Edit') return <Editor close={() => setTab('Remote')} />
  if (tab === 'Connection') return <div className="my-auto flex flex-col gap-5">
    <h1 className={TAB_TITLE}>Connected to RidePlanner</h1>
    <p>Disconnecting your phone leaves the PC ride running.</p>
    <button className={primary} onClick={() => setTab('Remote')}>Back to ride</button>
    <button className="min-h-12" onClick={leave}>Disconnect phone</button>
    {account && <button className="min-h-12" onClick={signOut}>Log out</button>}
  </div>
  const f = frame
  const cadence = f.workout?.cadence
  const active = (tab === 'Race' && !f.race) || (tab === 'Scene' && !f.scene) ? 'Remote' : tab
  return <>
    <div role="status" aria-atomic="true" className="pointer-events-none fixed inset-x-0 top-[max(6px,env(safe-area-inset-top))] z-20 mx-auto max-w-md px-3">
      {f.notice && <div data-testid="companion-award" className="flex min-h-14 items-center gap-3 rounded-2xl border border-amber-300/50 bg-bg-card px-4 py-2 shadow-lg">
        <Trophy aria-hidden className="shrink-0 text-amber-300" size={26} />
        <div className="min-w-0 text-sm font-semibold text-amber-100">
          {f.notice.title}
          {f.notice.detail && <strong className="block text-lg leading-tight text-white">{f.notice.detail}</strong>}
        </div>
      </div>}
    </div>
    <header className="flex items-center justify-between gap-2 text-sm">
      <button className="flex min-h-11 items-center gap-2" onClick={() => setTab('Connection')}><Monitor size={18} className="text-accent" />PC linked</button>
      <span>{f.training ? clock(f.elapsed) : 'Practice'}</span>
      <button className="flex min-h-11 items-center gap-1 font-semibold text-accent" onClick={() => setTab('Edit')}><SlidersHorizontal size={16}/> Edit buttons</button>
    </header>
    {f.race?.team && !f.race.finished && <TeamCall key={f.race.team.serial} team={f.race.team}
      raceTab={active === 'Race'} disabled={f.blocked || f.paused} send={sendOrder} />}
    {f.race && (f.radioVolume ?? 0) > 0 && !radioReady && <button className="min-h-11 text-sm font-semibold text-accent">Tap for Race Radio on phone</button>}
    <nav className={SEGMENT_TRACK + ' flex'}>
      {(['Remote','Map','Workout','Race','Scene'] as const).filter(name => (name !== 'Race' || f.race) && (name !== 'Scene' || f.scene)).map(name => <button key={name} onClick={() => setTab(name)}
        aria-pressed={active === name} className={SEGMENT + ' flex-auto text-sm'}>{name}</button>)}
    </nav>
    <div className="grid grid-cols-4 divide-x divide-white/15 text-center">
      {([
        ['Power', 'W', f.power],
        ['Cadence', 'rpm', f.rpm],
        ['Heart', 'bpm', f.bpm],
        ['Est. speed', 'km/h', f.speedKmh],
      ] as const).map(([label, unit, value]) =>
        <div key={label}>
          <b className="block text-[clamp(22px,7vw,32px)] leading-tight">
            {value != null && Number.isFinite(value) ? value.toFixed(unit === 'km/h' ? 1 : 0) : '–'}
          </b>
          <span className="block text-xs text-white/80">{label}</span>
          <span className="block text-xs text-white/65">{unit}</span>
        </div>)}
    </div>
    {validCadence(cadence) && <CadenceGuide key={f.workout?.index} range={cadence} showReading={false}
      rpm={f.paused || f.blocked || f.workout?.paused || f.workout?.held ? undefined : f.rpm} />}
    {active === 'Scene' && f.scene ? <Scene scene={f.scene} blocked={f.blocked} change={changeScene} /> :
      active === 'Map' ? <LiveMap route={route} frame={f} press={press} /> : active === 'Race' && f.race ? <Race race={f.race} /> : active === 'Remote' ? <Remote frame={f} press={press} onRaceErg={sendRaceErg} /> : <Workout frame={f} pause={() => press('pause')} />}
    <div role="status" className="text-center text-sm text-text-muted">{f.blocked ? 'Continue on PC' : f.paused ? 'Ride paused' : f.raceErg?.active ? 'Race ERG · Step effort with − / +' : f.erg ? 'ERG active · Shifting disabled' : feedback || 'Connected to RidePlanner'}</div>
  </>
}

createRoot(document.getElementById('root')!).render(
  <main className="mx-auto flex bg-[#102523] text-white h-dvh overflow-y-auto max-w-md select-none flex-col gap-[clamp(8px,1.8svh,16px)] px-4 pt-[max(6px,env(safe-area-inset-top))] pb-[max(10px,env(safe-area-inset-bottom))] tabular-nums">
    <AccessProvider domain={import.meta.env.VITE_AUTH0_DOMAIN || 'placeholder.auth0.com'}
      clientId={import.meta.env.VITE_AUTH0_CLIENT_ID || 'placeholder-client-id'}
      authorizationParams={{ redirect_uri: location.origin, audience: import.meta.env.VITE_AUTH0_AUDIENCE }}
      cacheLocation="localstorage" useRefreshTokens useRefreshTokensFallback>
      <Companion />
      {import.meta.env.VITE_SOURCE_URL && (
        <a className="shrink-0 self-center py-2 text-xs text-text-muted underline hover:text-accent"
          href={import.meta.env.VITE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>
      )}
    </AccessProvider>
  </main>
)
