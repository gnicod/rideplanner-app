import { useEffect, useMemo, useRef } from 'react'
import { toMinimap } from '../../lib/world3d/minimap'
import type { Track } from '@terrae/engine/routes'
import type { MapLines } from '@terrae/engine/sources'

/** Metres per CSS pixel: about 400 m from the rider to the edge */
const M_PER_PX = 6
type Line = { pts: Float32Array; minX: number; minZ: number; maxX: number; maxZ: number }

function line(points: ReadonlyArray<readonly [number, number]>): Line {
  const pts = new Float32Array(points.length * 2)
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
  points.forEach(([x, z], i) => {
    pts[2 * i] = x
    pts[2 * i + 1] = z
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
  })
  return { pts, minX, minZ, maxX, maxZ }
}

/**
 * North-up minimap (canvas 2D), dark like the rest of the HUD: water, nearby roads (the tiles of the chunks streamed in), the
 * whole route in the course colour, the rider's dot and heading. Redrawn when the rider moves (the HUD's 8 Hz)
 */
export function Minimap({ track, lines, x, z, heading, size }: { track: Track; lines: readonly MapLines[]; x: number; z: number; heading: number; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const route = useMemo(() => {
    const t = track
    const pts: Array<[number, number]> = []
    for (let i = 0; i < t.n; i += 5) pts.push([t.x[i], t.z[i]])
    pts.push([t.x[t.n - 1], t.z[t.n - 1]])
    return line(pts)
  }, [track])
  const geo = useMemo(() => ({
    route,
    major: lines.flatMap((l) => l.major.map(line)),
    minor: lines.flatMap((l) => l.minor.map(line)),
    rivers: lines.flatMap((l) => l.rivers.map(line)),
    lakes: lines.flatMap((l) => l.lakes.map(line)),
  }), [route, lines])

  // Cache a north-up patch with 288 m of slack around the visible square.
  // Panning the HUD no longer submits every road and river eight times a second.
  const patch = useRef<{ geo: typeof geo; x: number; z: number; dpr: number; span: number; image: HTMLCanvasElement } | null>(null)
  useEffect(() => {
    const cv = ref.current
    const g = cv?.getContext('2d')
    if (!cv || !g) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (cv.width !== Math.round(size * dpr)) {
      cv.width = Math.round(size * dpr)
      cv.height = Math.round(size * dpr)
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, size, size)
    const margin = 48
    const span = size + 2 * margin
    let cached = patch.current
    if (!cached || cached.geo !== geo || cached.span !== span || cached.dpr !== dpr ||
        Math.max(Math.abs(cached.x - x), Math.abs(cached.z - z)) >= (margin - 1) * M_PER_PX) {
      const image = cached?.image ?? document.createElement('canvas')
      image.width = image.height = Math.ceil(span * dpr)
      const g = image.getContext('2d')
      if (!g) return
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.fillStyle = 'rgba(16, 20, 27, 0.9)'
      g.fillRect(0, 0, span, span)
      const reach = (span / 2) * M_PER_PX
      const visible = (l: Line) => l.maxX > x - reach && l.minX < x + reach && l.maxZ > z - reach && l.minZ < z + reach
      const stroke = (l: Line, close = false) => {
        g.beginPath()
        for (let i = 0; i < l.pts.length; i += 2) {
          const [px, py] = toMinimap(l.pts[i], l.pts[i + 1], x, z, M_PER_PX, span)
          if (i === 0) g.moveTo(px, py)
          else g.lineTo(px, py)
        }
        if (close) g.closePath()
      }
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.fillStyle = '#2f6a80'
      for (const l of geo.lakes) if (visible(l)) { stroke(l, true); g.fill() }
      g.strokeStyle = '#3f86a0'
      g.lineWidth = 2
      for (const l of geo.rivers) if (visible(l)) { stroke(l); g.stroke() }
      g.strokeStyle = '#3b414c'
      g.lineWidth = 1.5
      for (const l of geo.minor) if (visible(l)) { stroke(l); g.stroke() }
      g.strokeStyle = '#5c6370'
      g.lineWidth = 2.5
      for (const l of geo.major) if (visible(l)) { stroke(l); g.stroke() }
      // Resolve the Ride accent only when rebuilding the cached map patch.
      const accent = getComputedStyle(cv).getPropertyValue('--ride-accent').trim()
      stroke(geo.route)
      g.strokeStyle = accent ? '#122d29' : 'rgba(255, 255, 255, 0.9)'
      g.lineWidth = 6
      g.stroke()
      g.strokeStyle = accent || '#e0187a'
      g.lineWidth = 3.5
      g.stroke()
      cached = { image, geo, dpr, span, x, z }
      patch.current = cached
    }
    const sx = margin + (x - cached.x) / M_PER_PX
    const sz = margin + (z - cached.z) / M_PER_PX
    g.drawImage(cached.image, sx * dpr, sz * dpr, size * dpr, size * dpr, 0, 0, size, size)
    // Rider: a dark heading arrow on a white dot
    const c = size / 2
    g.save()
    g.translate(c, c)
    g.rotate(heading)
    g.fillStyle = '#ffffff'
    g.shadowColor = 'rgba(0, 0, 0, 0.6)'
    g.shadowBlur = 4
    g.beginPath()
    g.arc(0, 0, 7.5, 0, Math.PI * 2)
    g.fill()
    g.shadowBlur = 0
    g.fillStyle = '#15181d'
    g.beginPath()
    g.moveTo(0, -6)
    g.lineTo(4.5, 4.5)
    g.lineTo(0, 2)
    g.lineTo(-4.5, 4.5)
    g.closePath()
    g.fill()
    g.restore()
    // North
    g.fillStyle = 'rgba(246, 247, 250, 0.75)'
    g.font = "700 11px 'Barlow Condensed', sans-serif"
    g.textAlign = 'center'
    g.fillText('N', size - 10, 14)
  }, [geo, x, z, heading, size])

  return <canvas ref={ref} data-testid="world3d-minimap" aria-hidden="true" className="block rounded-2xl ring-1 ring-white/15 shadow-[0_4px_18px_rgba(0,0,0,0.35)]" style={{ width: size, height: size }} />
}
