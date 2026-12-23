// The opening's honest progress (WorldLoader.tsx). Pure.

import type { LoadProgress } from '@terrae/engine/sources'

/**
 * The fill, 0..1: the corridor data first (12 %), the start's tiles (to 65 %), the chunks built
 * (to 95 %), 100 % only when the world is ready. The caller keeps the highest value seen
 */
export function loaderFill(prep: number, progress: LoadProgress | null, ready: boolean): number {
  if (ready) return 1
  const share = (p: LoadProgress) => (p.total > 0 ? Math.min(1, Math.max(0, p.done / p.total)) : 0)
  const v = !progress ? 0.12 * Math.min(1, Math.max(0, prep))
    : progress.phase === 'build' ? 0.65 + 0.3 * share(progress)
      : 0.12 + 0.53 * share(progress)
  return Math.min(0.97, v)
}

/**
 * The stage in progress, 0..4: climate and land (the corridor data), terrain (the tiles' first
 * part), roads and villages (the map data), trees and fields (the chunks built), light and sky
 * (the first frame). Ready ticks them all
 */
export function loaderStage(prep: number, progress: LoadProgress | null, ready: boolean): number {
  if (ready) return 4
  if (!progress) return prep < 1 ? 0 : 1
  return progress.phase === 'terrain' ? 1 : progress.phase === 'map' ? 2 : 3
}
