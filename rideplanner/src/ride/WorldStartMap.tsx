import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, Bike, Focus, MapPinned, Maximize, Minus, Plus, X } from 'lucide-react'
import { WorldGraph, type CompiledWorld, type Heading } from '../../packages/terrae-worlds'
import { OpenWorldMap } from '../components/world3d/OpenWorldMap'
import type { Exploration } from '../lib/free-ride/world-exploration'
import { hrefFor } from './use-hash-route'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './ride-ui'

type Props = { world: CompiledWorld; routeId: string; progress: Exploration }
type Point = { x: number; z: number }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

export function WorldStartMap({ preview, ...props }: Props & { preview?: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const title = t('rideApp.hub.pickStart')
  const trigger = <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
    className="inline-flex min-h-11 items-center gap-2 rounded-control border border-white/50 bg-black/70 px-4 text-sm font-semibold text-white hover:bg-black/90 focus-visible:outline-accent">
    <MapPinned size={18} aria-hidden="true" />{title}
  </button>
  return <>
    {trigger}
    {preview && <button type="button" aria-label={t('rideApp.worldMap')} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="absolute inset-y-4 right-4 hidden w-[33%] overflow-hidden rounded-xl border border-white/40 hover:border-accent focus-visible:outline-accent md:block">
      <OpenWorldMap world={props.world} progress={props.progress} />
      <Maximize className="absolute right-2 top-2 rounded-lg bg-black/75 p-2 text-white" size={36} />
    </button>}
    {open && <StartDialog {...props} key={props.world.def.id} close={() => setOpen(false)} />}
  </>
}

function StartDialog({ world, routeId, progress, close }: Props & { close: () => void }) {
  const { t } = useTranslation()
  const modal = useRef<HTMLDialogElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const graph = useMemo(() => new WorldGraph(world), [world])
  const [start, setStart] = useState<Heading | null>(null)
  const { x0, x1, z0, z1 } = world.def.bounds
  const home = useMemo(() => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, zoom: 1 }), [x0, x1, z0, z1])
  const [view, setView] = useState(home)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const baseScale = Math.min(size.width / (x1 - x0), size.height / (z1 - z0))
  const scale = baseScale * view.zoom
  const pointers = useRef(new Map<number, Point>())
  const dragged = useRef(false)
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(viewport.current!)
    return () => { observer.disconnect(); dialog.close() }
  }, [])

  // Keep the road beneath the pointer or pinch midpoint in place as the scale changes.
  const move = useCallback((factor: number, dx = 0, dz = 0, anchorX = 0, anchorZ = 0) => {
    setView(prev => {
      const zoom = clamp(prev.zoom * factor, 1, 10)
      if (zoom === 1) return home
      const oldScale = baseScale * prev.zoom
      const nextScale = baseScale * zoom
      return {
        zoom,
        x: clamp(prev.x + anchorX / oldScale - (anchorX + dx) / nextScale, x0, x1),
        z: clamp(prev.z + anchorZ / oldScale - (anchorZ + dz) / nextScale, z0, z1),
      }
    })
  }, [baseScale, home, x0, x1, z0, z1])

  useEffect(() => {
    const el = viewport.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const box = el.getBoundingClientRect()
      move(Math.exp(-event.deltaY * 0.002), 0, 0, event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [move])

  function drag(e: PointerEvent<HTMLDivElement>) {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.x, dz = e.clientY - prev.z
    if (!dragged.current && Math.hypot(dx, dz) < 5) return
    dragged.current = true
    const other = [...pointers.current.values()].find(p => p !== prev)
    if (other) {
      const box = e.currentTarget.getBoundingClientRect()
      const ratio = Math.hypot(e.clientX - other.x, e.clientY - other.z) / Math.max(1, Math.hypot(prev.x - other.x, prev.z - other.z))
      move(ratio, dx / 2, dz / 2, (prev.x + other.x - box.width) / 2 - box.left, (prev.z + other.z - box.height) / 2 - box.top)
    } else move(1, dx, dz)
    pointers.current.set(e.pointerId, { x: e.clientX, z: e.clientY })
  }

  function choose(x: number, z: number, centre = false) {
    const port = graph.nearest(x, z)
    const track = world.roads.get(port.road)!.track
    // At a road end, move one sample inward so both directions are rideable.
    const i = clamp(track.s.indexOf(port.s), 1, track.n - 2)
    setStart({ road: port.road, s: track.s[i], dir: start?.dir ?? 1 })
    if (centre) setView({ x: track.x[i], z: track.z[i], zoom: Math.max(2, view.zoom) })
  }

  const road = start && world.roads.get(start.road)!
  const index = start && road ? road.track.s.indexOf(start.s) : 0
  function zoomBy(factor: number) {
    if (!road) return move(factor)
    const zoom = clamp(view.zoom * factor, 1, 10)
    setView(zoom === 1 ? home : { x: road.track.x[index], z: road.track.z[index], zoom })
  }
  const angle = start ? graph.bearing(start.road, start.s, start.dir) * 180 / Math.PI : 0
  const control = 'grid size-11 place-items-center rounded-lg border border-white/30 bg-black/80 text-white disabled:opacity-50 hover:text-accent focus-visible:outline-accent'
  const stops = world.def.stops.filter(s => !s.secret || progress.visited.has(s.name))

  return <dialog ref={modal} aria-label={t('rideApp.hub.pickStart')} onCancel={close}
    className="m-auto w-[min(96vw,960px)] max-w-none max-h-[96dvh] overflow-auto rounded-2xl border border-border bg-bg-card text-text-main backdrop:bg-black/75">
    <header className="flex items-center justify-between gap-2 px-4 py-2">
      <div>
        <h2 className="font-display text-xl font-semibold">{world.def.title} · {t('rideApp.hub.pickStart')}</h2>
        <p className="text-sm text-text-muted">{t('rideApp.hub.startHint')}</p>
      </div>
      <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label={t('rideApp.plan.cancel')} onClick={close}><X /></button>
    </header>
    <div className="relative">
      <div ref={viewport} tabIndex={0} role="group" aria-label={t('rideApp.worldMap')}
        style={{ aspectRatio: (x1 - x0) / (z1 - z0) }}
        className="relative w-full min-h-60 max-h-[max(240px,55dvh)] touch-none select-none overflow-hidden bg-bg-sunken focus-visible:outline-accent"
        onPointerDown={e => {
          if (e.button !== 0) return
          dragged.current = pointers.current.size > 0
          pointers.current.set(e.pointerId, { x: e.clientX, z: e.clientY })
          // Capture on the original element to preserve taps on landmarks.
          if (e.target instanceof Element) e.target.setPointerCapture(e.pointerId)
        }}
        onPointerMove={drag}
        onLostPointerCapture={e => pointers.current.delete(e.pointerId)}
        onClickCapture={e => { if (dragged.current) e.stopPropagation() }}
        onKeyDown={e => {
          switch (e.key) {
            case '+': case '=': zoomBy(1.5); break
            case '-': zoomBy(1 / 1.5); break
            case 'ArrowRight': move(1, -60); break
            case 'ArrowLeft': move(1, 60); break
            case 'ArrowUp': move(1, 0, 60); break
            case 'ArrowDown': move(1, 0, -60); break
            case 'Enter': choose(view.x, view.z); break
            default: return
          }
          e.preventDefault()
        }}>
        <div className="absolute" style={{
          width: (x1 - x0) * scale, height: (z1 - z0) * scale,
          left: size.width / 2 + (x0 - view.x) * scale, top: size.height / 2 + (z0 - view.z) * scale,
        }}>
          <OpenWorldMap world={world} progress={progress} choose={(x, z) => choose(x, z)} zoom={view.zoom} />
        </div>
        {road && <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{
          left: size.width / 2 + (road.track.x[index] - view.x) * scale,
          top: size.height / 2 + (road.track.z[index] - view.z) * scale,
        }}>
          <svg width="48" height="48" viewBox="-24 -24 48 48" style={{ transform: 'rotate(' + angle + 'deg)' }} aria-hidden="true">
            <circle r="17" fill="#12161b" stroke="white" strokeWidth="2" />
            <path d="M21 0 L-9 -10 L-4 0 L-9 10 Z" fill="var(--color-accent)" stroke="#12161b" strokeWidth="2" />
          </svg>
        </div>}
      </div>
      <div className="absolute right-2 top-2 grid gap-1">
        <button type="button" className={control} disabled={view.zoom >= 10} aria-label={t('rideApp.hub.zoomIn')} onClick={() => zoomBy(1.6)}><Plus /></button>
        <button type="button" className={control} disabled={view.zoom <= 1} aria-label={t('rideApp.hub.zoomOut')} onClick={() => zoomBy(1 / 1.6)}><Minus /></button>
        <button type="button" className={control} aria-label={t('rideApp.hub.fitMap')} onClick={() => setView(home)}><Maximize size={19} /></button>
        {road && <button type="button" className={control} aria-label={t('rideApp.hub.centreStart')}
          onClick={() => setView({ x: road.track.x[index], z: road.track.z[index], zoom: Math.max(view.zoom, 2) })}><Focus size={19} /></button>}
      </div>
    </div>
    <footer className="sticky bottom-0 flex flex-wrap bg-bg-card items-center gap-2 p-3 sm:p-4">
      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
        <select aria-label={t('rideApp.hub.landmark')} className="min-h-11 w-full rounded-control border border-border bg-bg-main px-2 text-sm" value=""
          onChange={e => { const p = stops[Number(e.target.value)]; choose(p.x, p.z, true) }}>
          <option value="" disabled>{t('rideApp.hub.landmark')}</option>
          {stops.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
        </select>
        <p className="mt-1 min-h-5 text-sm" role="status">{road && <>{road.def.name} · {Math.round(road.track.y[index])} m · {Math.round((angle + 450) % 360) % 360}°</>}</p>
      </div>
      <button type="button" className={BUTTON_SECONDARY + ' flex-1 text-sm sm:flex-none'} disabled={!start}
        onClick={() => start && setStart({ ...start, dir: start.dir === 1 ? -1 : 1 })}>
        <ArrowLeftRight size={18} />{t('rideApp.hub.reverseStart')}
      </button>
      {start ? <a className={BUTTON_PRIMARY + ' flex-1 sm:flex-none'} href={hrefFor({ name: 'route', id: routeId, start })}>
        <Bike size={18} />{t('rideApp.hub.startHere')}
      </a> : <button type="button" className={BUTTON_PRIMARY + ' flex-1 sm:flex-none'} disabled><Bike size={18} />{t('rideApp.hub.startHere')}</button>}
    </footer>
  </dialog>
}
