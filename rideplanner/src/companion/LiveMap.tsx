import { lazy, Suspense, useState } from 'react'
import { LocateFixed, Maximize2 } from 'lucide-react'
import type { Course } from './course'
import type { Frame } from './protocol'
import { allowed } from './protocol'
import type { ControllerAction } from '../lib/indoor/controller-map'

const RoadMap = lazy(() => import('./RoadMap'))
const WorldMap = lazy(() => import('./WorldMap'))

export interface MapProps {
  route: Course
  frame: Frame
  follow: boolean
}

export function Trace({ route, frame, follow }: MapProps) {
  const scale = Math.cos(frame.rider[1] * Math.PI / 180)
  const x = (lng: number) => (lng - frame.rider[0]) * scale * 111320
  const y = (lat: number) => (frame.rider[1] - lat) * 111320
  const span = follow ? 850 : 1.08 * Math.max(100, ...route.points.map(([lng, lat]) => Math.max(Math.abs(x(lng)), Math.abs(y(lat)))))
  return <svg className="size-full bg-[#15342e]" viewBox="-110 -110 220 220" aria-label="Course trace">
    <g stroke="#265048" strokeWidth=".5">{Array.from({ length: 11 }, (_, i) =>
      <path key={i} d={'M-110 ' + (20*i-100) + 'h220 M' + (20*i-100) + ' -110v220'} />)}</g>
    {[false, true].map(done => <polyline key={String(done)} fill="none" strokeWidth="3" strokeLinejoin="round" stroke={done ? '#d9ff67' : '#fdb749'}
      points={route.points.filter(p => !done || p[2] <= frame.localM).map(p => [x(p[0])*100/span, y(p[1])*100/span].join(',')).join(' ')} />)}
    <circle r="5" fill="#ce244a" stroke="white" strokeWidth="2" />
  </svg>
}

export function LiveMap({ route, frame, press }: { route: Course | null; frame: Frame; press(a: ControllerAction): void }) {
  const [follow, setFollow] = useState(true)
  if (!route) return <p className="my-auto text-center">Waiting for the course from your PC…</p>
  const props = { route, frame, follow }
  const end = route.points[route.points.length - 1][2]
  const progress = Math.min(1, frame.localM / Math.max(1, end))
  const low = Math.min(...route.points.map(p => p[3]))
  const height = Math.max(1, ...route.points.map(p => p[3] - low))
  const { ahead, climb } = frame
  return <div className="flex flex-1 flex-col gap-3">
    <div className="flex items-center justify-between gap-2">
      <h2 className="truncate text-lg font-bold">{frame.name}</h2>
      <button className="flex min-h-11 shrink-0 items-center gap-1 text-sm text-accent" onClick={() => setFollow(!follow)}>
        {follow ? <><Maximize2 size={17} /> Full route</> : <><LocateFixed size={17} /> Follow</>}
      </button>
    </div>
    <div className="relative min-h-48 flex-1 overflow-hidden rounded-2xl bg-bg-sunken">
      <div className="absolute inset-0">
        <Suspense fallback={<Trace {...props} />}>
          {route.world ? <WorldMap {...props} /> : route.scenic ? <Trace {...props} /> : <RoadMap {...props} />}
        </Suspense>
      </div>
    </div>
    <div className="flex justify-between text-sm">
      <b>{(frame.distance / 1000).toFixed(1)} km ridden</b>
      <span>{frame.grade.toFixed(1)}%</span>
      <span>{(Math.max(0, end - frame.localM) / 1000).toFixed(1)} km {route.open ? 'ahead' : 'left'}</span>
    </div>
    <svg viewBox="0 0 300 48" preserveAspectRatio="none" className="h-[6svh] w-full" aria-label="Elevation and current position">
      <polygon fill="#538b7d" points={'0,48 ' + route.points.map((p,i) => (i*300/(route.points.length-1)) + ',' + (45-42*(p[3]-low)/height)).join(' ') + ' 300,48'} />
      <line x1={progress*300} x2={progress*300} y2="48" stroke="#d9ff67" strokeWidth="3" />
    </svg>
    {climb && <p className="text-sm">{climb.start > frame.localM ? 'Climb in ' + Math.round(climb.start - frame.localM) : 'Summit in ' + Math.round(climb.top - frame.localM)} m · {climb.grade.toFixed(1)}% average</p>}
    {frame.turns && <>
      <p className="text-sm text-white/80">{ahead ? 'Junction in ' + Math.round(ahead.aheadM) + ' m' : 'Choose the next turn'}</p>
      <div className="grid grid-cols-2 gap-3">
        {(['turnLeft','turnRight'] as const).map((action,i) => <button key={action} disabled={!allowed(frame, action)}
          aria-pressed={ahead?.picked === (i ? 'right' : 'left')} onClick={() => press(action)}
          className="min-h-14 rounded-xl bg-bg-card font-bold aria-pressed:bg-accent aria-pressed:text-accent-foreground disabled:opacity-40">{i ? 'Turn right ↱' : '↰ Turn left'}</button>)}
      </div>
    </>}
  </div>
}
