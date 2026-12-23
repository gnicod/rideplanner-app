import { useState } from 'react'
import { ArrowLeft, ArrowRight, CornerUpLeft, CornerUpRight, Flag, Minus, Monitor, Pause, Play, Plus, Redo2, X } from 'lucide-react'
import { CONTROLLER_ACTIONS, type ControllerAction } from '../lib/indoor/controller-map'
import { GEAR_COUNT } from '../lib/indoor/gears'
import { allowed, type Frame } from './protocol'

const actions = {
  harder: ['Harder', Plus], softer: ['Easier', Minus], turnLeft: ['Turn left', CornerUpLeft],
  turnRight: ['Turn right', CornerUpRight], lookLeft: ['Look left', ArrowLeft],
  lookRight: ['Look right', ArrowRight], lookBehind: ['Look behind', Redo2],
  toggleHud: ['Toggle HUD', Monitor], pause: ['Pause', Pause], lap: ['Lap', Flag], none: ['Unassigned', X],
} as const
const positions = ['Top left', 'Top right', 'Large left', 'Large right', 'Middle left', 'Middle center', 'Middle right', 'Bottom left', 'Bottom center', 'Bottom right']
const defaults: ControllerAction[] = ['turnLeft','turnRight','softer','harder','lookLeft','lookBehind','lookRight','lap','toggleHud','pause']
const key = 'rideplanner:companion-layout-v1'

function readLayout(): ControllerAction[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Array.isArray(saved) && saved.length === positions.length && saved.every(a => CONTROLLER_ACTIONS.includes(a))) return saved
  } catch { /* Optional, including in private browsing */ }
  return defaults
}

export function Editor({ close }: { close(): void }) {
  const [layout, setLayout] = useState(readLayout)
  const [error, setError] = useState(false)
  return <div className="flex flex-1 flex-col justify-center gap-2">
    <h1 className="text-2xl font-bold">Edit buttons</h1>
    <p className="text-sm text-text-muted">These settings apply only to this phone.</p>
    {positions.map((name, i) => <label key={name} className="grid grid-cols-[42%_58%] items-center text-sm">
      {name}
      <select className="min-h-11 rounded-xl bg-bg-card px-3" value={layout[i]} onChange={e =>
        setLayout(layout.map((action, j) => i === j ? e.target.value as ControllerAction : action))}>
        {CONTROLLER_ACTIONS.map(a => <option key={a} value={a}>{actions[a][0]}</option>)}
      </select>
    </label>)}
    {error && <p role="alert">Allow local storage to save buttons.</p>}
    <div className="mt-2 flex justify-between gap-2">
      <button onClick={close}>Cancel</button>
      <button onClick={() => setLayout(defaults)}>Reset defaults</button>
      <button className="min-h-12 rounded-control bg-accent px-4 font-bold text-accent-foreground" onClick={() => {
        try { localStorage.setItem(key, JSON.stringify(layout)) } catch { setError(true); return }
        close()
      }}>Save</button>
    </div>
  </div>
}

export function Remote({ frame: f, press }: { frame: Frame; press(a: ControllerAction): void }) {
  const [layout] = useState(readLayout)
  const button = (i: number) => {
    const action = layout[i]
    const [label, Symbol] = actions[action]
    const resume = action === 'pause' && f.paused
    const Icon = resume ? Play : Symbol
    const big = i === 2 || i === 3
    const selected = f.ahead?.picked && action === (f.ahead.picked === 'left' ? 'turnLeft' : 'turnRight')
    const color = big ? 'bg-accent text-accent-foreground' : action === 'pause' ? 'bg-white text-accent-foreground' : 'bg-bg-card'
    return <button key={i} disabled={!allowed(f, action)} onClick={() => press(action)}
      className={'flex touch-manipulation flex-col items-center justify-center gap-1 rounded-2xl font-semibold active:scale-95 disabled:opacity-40 ' +
        color + (selected ? ' ring-2 ring-white' : '') + (big ? ' min-h-[clamp(82px,15svh,148px)]' : ' min-h-[clamp(52px,8svh,78px)] text-sm')}>
      <Icon size={big ? 44 : 24} aria-hidden />
      {resume ? 'Resume' : action === 'toggleHud' ? (f.hidden ? 'Show HUD' : 'Hide HUD') : label}
    </button>
  }
  const low = Math.min(...f.profile)
  const range = Math.max(1, Math.max(...f.profile) - low)
  return <div className="flex flex-1 flex-col justify-between gap-3">
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <b className="truncate">{f.name}</b>
        <span className="shrink-0">{(f.distance / 1000).toFixed(1)} km · {f.grade.toFixed(1)}%</span>
      </div>
      {f.profile.length > 1 && <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-2 h-[7svh] w-full [@media(max-height:700px)]:hidden" aria-label="Route elevation">
        <polygon fill="#82c5b866" points={'0,30 ' + f.profile.map((h,i) => (100*i/(f.profile.length-1)) + ',' + (28-26*(h-low)/range)).join(' ') + ' 100,30'} />
      </svg>}
    </div>
    <div>
      <p className="mb-2 text-sm text-text-muted">{f.ahead ? 'Junction in ' + Math.round(f.ahead.aheadM) + ' m' : f.turns ? 'Next turn' : 'Fixed course'}</p>
      <div className="grid grid-cols-2 gap-2">{button(0)}{button(1)}</div>
    </div>
    <div className="grid grid-cols-[1fr_23%_1fr] items-center gap-2 text-center">
      {button(2)}
      {f.erg ? <b>ERG</b> : <div><small>Gear</small><b className="block text-5xl">{f.gear}</b><small>of {GEAR_COUNT}</small></div>}
      {button(3)}
    </div>
    <div className="grid grid-cols-3 gap-2">{[4,5,6,7,8,9].map(button)}</div>
  </div>
}
