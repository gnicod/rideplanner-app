import { useEffect, useState } from 'react'
import type { encode as encodeQr } from 'uqr'
import { PRINT } from '../../config/palette'

// Type only: erased from the bundle, the code comes from the dynamic import below
type Encode = typeof encodeQr

// The QR encoder is a lazy chunk: it loads with the first print view that needs a code,
// never with the app
let encoder: Promise<Encode> | null = null
function loadEncoder(): Promise<Encode> {
  encoder ??= import('uqr').then((m) => m.encode)
  return encoder
}

/** Dark modules as one SVG path: a row of runs, each "M x y h n v 1 h -n z" */
function modulesPath(data: boolean[][]): string {
  let d = ''
  data.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) { x++; continue }
      const start = x
      while (x < row.length && row[x]) x++
      d += `M${start} ${y}h${x - start}v1h${start - x}z`
    }
  })
  return d
}

/**
 * A QR code for `value`, drawn as SVG (crisp at any print size). While the encoder loads it
 * holds an empty box of the same size, marked `data-print-pending` so Print all waits for it
 */
export function QrCode({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  const [qr, setQr] = useState<{ value: string; size: number; path: string } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    loadEncoder()
      .then((encode) => {
        if (!live) return
        const { data, size } = encode(value, { ecc: 'M', border: 2 })
        setQr({ value, size, path: modulesPath(data) })
      })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [value])

  const ready = qr !== null && qr.value === value
  return (
    <span
      data-testid="meeting-qr"
      data-print-pending={!ready && !failed ? true : undefined}
      className={`block ${className}`}
    >
      {ready && (
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="block w-full h-full">
          <rect width={qr.size} height={qr.size} fill={PRINT.paper} />
          <path d={qr.path} fill={PRINT.ink} />
        </svg>
      )}
    </span>
  )
}
