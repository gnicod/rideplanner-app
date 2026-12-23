import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Exploration, WorldExploration } from '../../lib/free-ride/world-exploration'
import { Check, Map as MapIcon, Navigation, RefreshCw, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { type CompiledWorld, districtLake, WorldGraph, legsXZ, type Port, isLatitude, isSouthern } from '../../../packages/terrae-worlds'
import { worldLabels, worldLabelSize } from '../../lib/free-ride/world-labels'
import { suggestLoop } from '../../lib/free-ride/ride-loops'
import { reliefPixels } from './world-relief'
import { LandmarkSeal } from './LandmarkSeal'
import { WorldRide } from '../../lib/free-ride/world-ride'

// Scan the same elevations the rider sees. Coalesce equal colours in
// each row into runs so the relief map needs one SVG path per colour.
function relief(world: CompiledWorld) {
  const { bounds: { x0, x1, z0, z1 }, terrain, palette, waterLevel } = world.def
  const cols = 152
  const step = (x1 - x0) / cols
  const rows = Math.ceil((z1 - z0) / step)
  const heights = Array.from({ length: rows * cols }, (_, k) =>
    terrain(x0 + (k % cols + 0.5) * step, z0 + (Math.floor(k / cols) + 0.5) * step))
  const dry = heights.filter(h => waterLevel === undefined || h > waterLevel).sort((a, b) => a - b)
  const breaks = palette.slice(1).map((_, i) => dry[Math.floor((i + 1) * dry.length / palette.length)])
  const paths = [...palette, '#227ea4'].map(fill => ({ fill, d: '' }))
  const lake = districtLake(world.def)
  const band = heights.map((h, k) => {
    if (waterLevel !== undefined && h <= waterLevel) return palette.length
    if (lake && lake.radius(x0 + (k % cols + .5)*step, z0 + (Math.floor(k/cols)+.5)*step) < 1) return palette.length
    return breaks.filter(v => h > v).length
  })
  for (let k = 0; k < band.length;) {
    let n = 1
    while ((k + n) % cols && band[k + n] === band[k]) n++
    paths[band[k]].d += 'M' + (k % cols) + ' ' + Math.floor(k / cols) + 'h' + n + 'v1h-' + n + 'Z'
    k += n
  }
  return <g transform={`translate(${x0} ${z0}) scale(${step})`} shapeRendering="crispEdges">
    {paths.map(({ fill, d }) => <path key={fill} fill={fill} d={d} />)}
  </g>
}

const reliefCache = new WeakMap<CompiledWorld, string>()

function ShadedRelief({ world }: { world: CompiledWorld }) {
  const [image, setImage] = useState(() => reliefCache.get(world))
  useEffect(() => {
    if (image) return
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const build = reliefPixels(world)
    const paint = () => {
      const end = performance.now() + 4
      do {
        const row = build.next()
        if (row.done) {
          const { width, height, pixels } = row.value
          canvas.width = width
          canvas.height = height
          ctx.putImageData(new ImageData(pixels, width, height), 0, 0)
          const src = canvas.toDataURL()
          reliefCache.set(world, src)
          setImage(src)
          return
        }
      } while (performance.now() < end)
      frame = requestAnimationFrame(paint)
    }
    let frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  }, [world, image])
  const { x0, z0, x1, z1 } = world.def.bounds
  return image
    ? <image x={x0} y={z0} width={x1-x0} height={z1-z0} href={image} preserveAspectRatio="none" />
    : relief(world)
}

const Basemap = memo(function Basemap({ world }: { world: CompiledWorld }) {
  const roads = Array.from(world.roads.values(), ({ track }) => {
    const path = []
    for (let i = 0; i < track.n; i += 5) path.push(Math.round(track.x[i]) + ',' + Math.round(track.z[i]))
    path.push(track.x[track.n - 1] + ',' + track.z[track.n - 1])
    return path.join(' ')
  })
  return <>
    {isSouthern(world.def.id) || isLatitude(world.def.id) ? <ShadedRelief key={world.def.id} world={world} /> : relief(world)}
    {['#294740', '#fff4d8'].map((stroke, j) => <g key={stroke} stroke={stroke} strokeWidth={j ? 60 : 130} fill="none" strokeLinejoin="round" strokeLinecap="round">
      {roads.map((points, i) => <polyline key={i} points={points} />)}
    </g>)}
  </>
})

function ExploredRoads({ world, progress }: { world: CompiledWorld; progress: Exploration }) {
  return <g fill="none" stroke="#bdfa78" strokeWidth="95" strokeLinejoin="round" strokeLinecap="round" pointerEvents="none">
    {progress.roads.map(leg => {
      const pts = legsXZ(world, [leg])
      const line = pts.filter((_, i) => i % 4 === 0 || i === pts.length - 1).map(p => Math.round(p.x) + ',' + Math.round(p.z)).join(' ')
      return <polyline key={leg.road + '-' + leg.s0} points={line} />
    })}
  </g>
}

export function OpenWorldMap({ world, rider, choose, line, target, progress, compact, ridden, follow, zoom }: {
  zoom?: number
  ridden?: string
  follow?: boolean
  compact?: boolean
  progress?: Exploration
  world: CompiledWorld
  rider?: { x: number; z: number }
  choose?: (x: number, z: number, name?: string) => void
  line?: string
  target?: { x: number; z: number }
}) {
  const { t } = useTranslation()
  const font = worldLabelSize(world.def)
  const markers = useMemo(() => {
    const graph = new WorldGraph(world)
    const pins = world.def.stops.filter(p => !p.secret || progress?.visited.has(p.name)).map(p => {
      const port = graph.nearest(p.x, p.z)
      const t = world.roads.get(port.road)!.track
      const i = t.s.indexOf(port.s)
      return { name: p.name, x: t.x[i], z: t.z[i], stamp: p.stamp }
    })
    return worldLabels(pins, world.def.bounds, font)
  }, [world, font, progress?.visited])
  const { x0, x1, z0, z1 } = world.def.bounds
  return <svg viewBox={follow && rider ? [rider.x - 2400, rider.z - 2400, 4800, 4800].join(' ') : [x0, z0, x1 - x0, z1 - z0].join(' ')} role="img" aria-label={t('rideApp.worldMap')}
    className={zoom ? 'block size-full cursor-crosshair' : compact ? 'mx-auto block max-h-[clamp(170px,94dvh-420px,430px)] w-full rounded-xl'
      : choose ? 'mx-auto max-h-[50dvh] w-full cursor-crosshair rounded-xl' : 'h-full w-full object-cover'}
    preserveAspectRatio="xMidYMid meet"
    onClick={e => {
      const matrix = e.currentTarget.getScreenCTM()
      if (!matrix || !choose) return
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
      if (pt.x >= x0 && pt.x <= x1 && pt.y >= z0 && pt.y <= z1) choose(pt.x, pt.y)
    }}>
    <Basemap world={world} />
    {progress && <ExploredRoads world={world} progress={progress} />}
    {line && <polyline points={line} fill="none" stroke="#ffb632" strokeWidth="124" strokeLinejoin="round" />}
    {ridden && <polyline points={ridden} fill="none" stroke="#d9ff67" strokeWidth="110" strokeLinejoin="round" />}
    {markers.map(p => <g key={p.name} transform={zoom ? `translate(${p.x} ${p.z}) scale(${1 / Math.sqrt(zoom)}) translate(${-p.x} ${-p.z})` : undefined} onClick={e => { e.stopPropagation(); choose?.(p.x, p.z, p.name) }}>
      {Math.hypot(p.labelX - p.x, p.labelZ - p.z) > font * 1.6 &&
        <line x1={p.x} y1={p.z} x2={p.labelX} y2={p.labelZ} stroke="#183835" strokeWidth="38" />}
      {p.stamp
        ? <rect x={p.x-135} y={p.z-135} width={270} height={270} rx={42}
          transform={`rotate(45 ${p.x} ${p.z})`} stroke="#1b403e" strokeWidth="44"
          fill={progress?.visited.has(p.name) ? '#bdfa78' : '#ffdb87'} />
        : <circle cx={p.x} cy={p.z} r={p.radius} fill={progress?.visited.has(p.name) ? '#bdfa78' : 'white'} stroke="#1b403e" strokeWidth="44" />}
      <text x={p.labelX} y={p.labelZ + font * .34} fill="white" stroke="#1b403e" paintOrder="stroke" strokeWidth="74" textAnchor="middle" fontSize={font} fontWeight="700">{p.name}</text>
    </g>)}
    {target && <circle pointerEvents="none" cx={target.x} cy={target.z} r="168" stroke="#fff" strokeWidth="60" fill="#fc9022" />}
    {rider && <circle pointerEvents="none" cx={rider.x} cy={rider.z} r="170" fill="#ce244a" stroke="white" strokeWidth="74" />}
  </svg>
}

type Goal = { name: string; port: Port }

export function WorldMapButton({ nav, riderM, x, z, sync, discovery }: {
  discovery: WorldExploration | null
  nav: WorldRide; riderM: number; x: number; z: number; sync: (nav: WorldRide) => boolean
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [loops, setLoops] = useState(false)
  const [minutes, setMinutes] = useState(0)
  const [ascent, setAscent] = useState(0)
  const [goal, setGoal] = useState<Goal | null>(null)
  const [error, setError] = useState(false)
  const world = nav.graph.w
  const { target } = nav.plan
  const step = Math.floor(riderM / 10) * 10
  const { progress, suggestions } = useMemo(() => {
    const progress = open ? discovery?.snapshot() : null
    const suggestions = open && loops ? nav.loops(step, progress?.roads ?? []) : []
    return { progress, suggestions }
  }, [nav, open, loops, step, discovery])
  const loop = suggestLoop(suggestions, minutes || Infinity, ascent || Infinity)
  const stamps = useMemo(() => !loop ? [] : world.def.stops.filter(stop => {
    if (!stop.stamp || stop.secret || progress?.visited.has(stop.name)) return false
    const pin = nav.graph.nearest(stop.x, stop.z)
    return loop.path.some(l => l.road === pin.road && (l.s0 - pin.s) * (l.s1 - pin.s) <= 0)
  }), [loop, nav, progress, world])
  const percent = progress ? Math.floor(1000 * progress.covered / progress.total + 1e-6) / 10 : 0
  const preview = useMemo(() => {
    if (!open) return null
    const plan = loops ? loop : goal ? nav.directions(step, goal.port)
      : target?.loop && target.atM > step ? { path: nav.travelled(step, target.atM), distance: target.atM - step } : null
    if (!plan) return null
    const pts = legsXZ(world, plan.path)
    const line = pts.filter((_, i) => i % 8 === 0 || i === pts.length - 1).map(p => Math.round(p.x) + ',' + Math.round(p.z)).join(' ')
    if (!pts.length) return null
    let gain = 0
    for (let i = 1; i < pts.length; i++) gain += Math.max(0, pts[i].y - pts[i - 1].y)
    return { line, end: pts[pts.length - 1], distance: plan.distance, gain: Math.round(gain) }
  }, [nav, world, step, goal, open, loop, loops, target])
  const choose = (px: number, pz: number, name?: string) => {
    const port = nav.graph.nearest(px, pz)
    setLoops(false)
    setGoal({ name: name ?? world.roads.get(port.road)!.def.name, port })
    setError(false)
  }
  const startLoop = () => {
    if (!loop || !nav.followLoop(riderM, loop, t('rideApp.loopHome')) || !sync(nav)) return setError(true)
    ref.current?.close()
  }
  const apply = (destination: Goal | null) => {
    if (destination) {
      if (!nav.goTo(riderM, destination.port, destination.name)) return setError(true)
    } else nav.resume(riderM)
    if (!sync(nav)) return setError(true)
    ref.current?.close()
  }
  const km = (m: number) => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'
  const remaining = target ? target.atM - riderM : 0
  return <>
    <button data-keep data-testid="world-map-open" type="button" className="absolute left-3 top-3 z-10 flex min-h-11 max-w-[62%] sm:left-1/2 sm:top-16 sm:max-w-[42%] sm:-translate-x-1/2 items-center gap-2 rounded-full bg-[#11262b]/90 px-4 text-sm font-bold text-white shadow-lg"
      onClick={() => { setOpen(true); setError(false); setLoops(false); setGoal(remaining > 8 && !target?.loop ? target ?? null : null); ref.current?.showModal() }}>
      <MapIcon size={17} className="shrink-0" />
      <span className="truncate">{target && remaining > -80 ? target.name + ' · ' + (remaining > 8 ? km(remaining) : t('rideApp.arrived')) : t('rideApp.worldMap')}</span>
    </button>
    <dialog ref={ref} data-keep onClose={() => setOpen(false)} onKeyDown={e => e.stopPropagation()}
      className="m-auto max-h-[94dvh] w-[min(94vw,680px)] overflow-auto rounded-3xl bg-[#102528] p-4 text-white shadow-2xl backdrop:bg-black/50 sm:p-6" aria-label={t('rideApp.worldMap')}>
      {open && <>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div><h2 className="text-xl font-bold">{world.def.title}</h2><p className="text-sm text-white/75">{t(loops ? 'rideApp.loopHint' : 'rideApp.pickRoad')}</p></div>
          <button type="button" className="rounded-full bg-white/10 p-3" aria-label={t('world3d.close')} onClick={() => ref.current?.close()}><X size={20} /></button>
        </div>
        {progress && <div data-testid="world-coverage" className="mb-3 rounded-xl bg-black/20 px-3 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm tabular-nums">
            <strong className="text-[#bdfa78]">{t('rideApp.explored', { percent })}</strong>
            <span>{km(progress.covered)} / {km(progress.total)}</span>
            <span className="text-xs text-white/70">{t(progress.savedLocally ? 'rideApp.localOnly' : 'rideApp.sessionOnly')}</span>
          </div>
          <div className="mt-2 h-1 rounded-full bg-white/15">
            <div className="h-full rounded-full bg-[#bdfa78]" style={{ width: percent + '%' }} />
          </div>
        </div>}
        <div className="mb-2 flex rounded-xl bg-black/25 p-1 text-sm font-semibold">
          <button type="button" className="flex-1 rounded-lg py-2 aria-pressed:bg-white/15" aria-pressed={!loops}
            onClick={() => { setLoops(false); setError(false) }}>{t('rideApp.goTo')}</button>
          <button type="button" data-testid="world-loop" className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2 aria-pressed:bg-white/15" aria-pressed={loops}
            onClick={() => { setGoal(null); setLoops(true); setError(false) }}><RefreshCw size={15} />{t('rideApp.loopPick')}</button>
        </div>
        {loops && <div className="mb-3 grid grid-cols-2 gap-3 text-xs font-medium text-white/80">
          <label>{t('rideApp.loopTime')}
            <select className="mt-1 block w-full rounded-lg bg-[#214144] px-2 py-2 text-sm text-white" data-testid="world-loop-time" value={minutes}
              onChange={e => { setMinutes(Number(e.target.value)); setError(false) }}>
              {[0, 30, 45, 60, 90, 120].map(v => <option key={v} value={v}>{v ? v + ' min' : t('rideApp.loopAny')}</option>)}
            </select>
          </label>
          <label>{t('rideApp.loopAscent')}
            <select className="mt-1 block w-full rounded-lg bg-[#214144] px-2 py-2 text-sm text-white" data-testid="world-loop-gain" value={ascent}
              onChange={e => { setAscent(Number(e.target.value)); setError(false) }}>
              {[0, 100, 250, 500, 750, 1000].map(v => <option key={v} value={v}>{v ? v + ' m' : t('rideApp.loopAny')}</option>)}
            </select>
          </label>
        </div>}
        <OpenWorldMap world={world} progress={progress ?? undefined} rider={{ x: nav.origin.x + x, z: nav.origin.z + z }} compact={loops} choose={loops ? undefined : choose} line={preview?.line} target={preview?.end} />
        {loops ? <div className="mt-3" aria-live="polite">
          {loop ? <>
            <div className="flex flex-wrap justify-between gap-1 text-sm font-semibold tabular-nums">
              <span>{km(loop.distance)} · {t('rideApp.gain', { m: loop.gain })} · ≈ {loop.minutes} min</span>
              <span className="text-[#bdfa78]">{t('rideApp.loopNew', { distance: km(loop.fresh) })}</span>
            </div>
            {stamps.length > 0 && <div className="mt-2 flex flex-wrap gap-2 text-xs text-[#bdfa78]">
              {stamps.map(stop => <span key={stop.name} className="flex items-center gap-1">
                {stop.stamp && <LandmarkSeal size={21} stamp={stop.stamp} />}{stop.name}
              </span>)}
            </div>}
            <p className="my-2 text-xs text-white/70">{t('rideApp.loopPace')}</p>
            <button type="button" data-testid="world-loop-start" onClick={startLoop} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e6f798] px-3 font-semibold text-[#163233]">
              <Navigation size={17} /> {t('rideApp.loopStart')}
            </button>
          </> : <p data-testid="world-loop-empty" className="rounded-xl bg-white/10 p-3 text-sm">{t(suggestions.length ? 'rideApp.loopBudget' : 'rideApp.loopMissing')}</p>}
        </div> : <div className="my-3 flex flex-wrap gap-1.5">
          {world.def.stops.filter(p => !p.secret || progress?.visited.has(p.name)).map(p => <button key={p.name} type="button" onClick={() => choose(p.x, p.z, p.name)} aria-pressed={p.name === goal?.name} className="flex items-center gap-1.5 rounded-full border border-white/30 px-3 py-2 text-sm aria-pressed:bg-white aria-pressed:text-[#102528]">
            {progress?.visited.has(p.name) && <Check size={15} strokeWidth={3} className="rounded-full bg-[#bdfa78] p-0.5 text-[#102528]" />}
            {p.stamp && <LandmarkSeal size={21} stamp={p.stamp} />}
            {p.name}
          </button>)}
        </div>}
        {goal && <button type="button" data-testid="world-go-to" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e6f798] px-3 font-semibold text-[#163233] disabled:opacity-70" disabled={!preview} onClick={() => apply(goal)}>
          <Navigation size={17} className="shrink-0" />
          <span>{t('rideApp.goTo')} · {goal.name} · {preview ? km(preview.distance) : t('rideApp.arrived')}
            {preview && preview.gain > 0 && ' · ' + t('rideApp.gain', { m: preview.gain })}
          </span>
        </button>}
        {target && <button type="button" className="mt-2 min-h-11 w-full text-sm font-semibold" onClick={() => apply(null)}>{t('rideApp.freeRide')}</button>}
        {error && <p role="alert">{t('rideApp.routeError')}</p>}
      </>}
    </dialog>
  </>
}
