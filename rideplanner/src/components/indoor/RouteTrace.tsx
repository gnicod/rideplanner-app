import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'

const ActivityMap = lazy(() => import('./ActivityMap'))

export function RouteTrace({ points }: { points: number[][] }) {
  const { t } = useTranslation()
  const [map, show] = useState(false)
  if (points.length < 2) return null
  let left = Infinity
  let bottom = Infinity
  let right = -Infinity
  let top = -Infinity
  for (const [x, y] of points) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)
  }
  const ratio = Math.cos((top + bottom) * Math.PI / 360)
  const scale = Math.min(290 / Math.max(1e-8, (right - left) * ratio), 120 / Math.max(1e-8, top - bottom))
  const coords = points.map(([x, y]) => [160 + (x - (right + left) / 2) * ratio * scale, 72 - (y - (top + bottom) / 2) * scale])
  return <div>
    <button type="button" className="min-h-11 font-medium text-sky-300 underline underline-offset-4" onClick={() => show(!map)}>
      {t(map ? 'rideApp.hub.trace' : 'rideApp.hub.map')}
    </button>
    {map ? <Suspense fallback={<p role="status">{t('rideApp.loading')}</p>}><ActivityMap points={points} /></Suspense> : <svg viewBox="0 0 320 144" role="img" aria-label={t('rideApp.hub.trace')}
    className="h-40 w-full rounded-xl bg-bg-sunken text-accent">
    <g className="stroke-border" strokeWidth=".5">
      {Array.from({ length: 10 }, (_, i) => <path key={i} d={'M' + (i * 32) + ' 0v144M0 ' + (i * 24) + 'h320'} />)}
    </g>
    <polyline fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2.4"
      points={coords.map(p => p.join(',')).join(' ')} />
    <circle cx={coords[0][0]} cy={coords[0][1]} r="4" fill="white" />
    </svg>}
  </div>
}
