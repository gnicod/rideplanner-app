import { useEffect, useState } from 'react'

export interface VisualViewportBox {
  /** Offset of the visible area from the top of the layout viewport, in px */
  top: number
  /** Height of the visible area, in px (shrinks when the on-screen keyboard opens) */
  height: number
}

function read(): VisualViewportBox | null {
  const vv = window.visualViewport
  return vv ? { top: vv.offsetTop, height: vv.height } : null
}

/**
 * The part of the page the rider can actually see. On phones the on-screen keyboard
 * shrinks the visual viewport but not the layout one, so a `fixed inset-0` sheet ends up
 * behind the keyboard. Size fixed overlays with this instead. Null when unsupported.
 */
export function useVisualViewport(): VisualViewportBox | null {
  const [box, setBox] = useState<VisualViewportBox | null>(read)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setBox((prev) => {
      const next = read()
      return prev && next && prev.top === next.top && prev.height === next.height ? prev : next
    })
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  return box
}
