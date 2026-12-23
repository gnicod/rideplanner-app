import { useEffect, useState } from 'react'

/** A TV or laptop (the trainer HUD's 'tv' layout, IndoorOverlay.tsx): room for the race panel open */
export function roomyView(width: number, height: number): boolean {
  return width >= 1024 && height >= 600
}

/**
 * Where the race panel goes: the top left corner, in every ride mode and on every screen. The
 * numbers live in the bottom strip and the ghost chips are off in a race, so the corner is free
 * (the close button is top right). The folded panel is one 44 px row; open it grows downward
 */
export function racePanelPlace(): string {
  return 'left-3 top-3'
}

/** The window size, kept current on resize */
export function useViewSize(): { width: number; height: number } {
  const read = () => ({ width: typeof window === 'undefined' ? 390 : window.innerWidth, height: typeof window === 'undefined' ? 844 : window.innerHeight })
  const [size, setSize] = useState(read)
  useEffect(() => {
    const on = () => setSize(read())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}
