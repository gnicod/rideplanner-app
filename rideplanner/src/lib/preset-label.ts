import type { TFunction } from 'i18next'
import { formatDuration, type Effort, type Position } from './ride-time'

/** "Tempo · hoods": the effort and position preset every ETA is computed with */
export function presetLabel(t: TFunction, effort: Effort, position: Position): string {
  return t('timeline.preset', { effort: t(`timeline.efforts.${effort}`), position: t(`timeline.positionsShort.${position}`) })
}

/**
 * The one label of a climb's time, in three chunks that each stay whole: "climb est. 1h 28m",
 * "Tempo · hoods", "3.5 W/kg". The climb card and the col sheet both use it, so one climb
 * reads the same everywhere. Empty for a zero time
 */
export function climbEstChunks(t: TFunction, seconds: number, effort: Effort, position: Position, ftpWkg: number): string[] {
  const time = formatDuration(seconds)
  if (!time) return []
  return [t('elevation.climbEst', { time }), presetLabel(t, effort, position), `${ftpWkg} W/kg`]
}
