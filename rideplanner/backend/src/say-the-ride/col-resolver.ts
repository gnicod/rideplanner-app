import type { ColDetail } from '../cols/col.types'
import { normalizeName } from '../cols/col-data'
import type { Coordinate } from '../shared/types'
import { metres } from './loop-geometry'
import type { AskedCol } from './loop-receipt'

/**
 * A name the rider typed -> one of our curated cols, never a guess: every distinctive word of
 * the name must be in the col's name ("Tourmalet" -> Col du Tourmalet, "Croix de Fer" -> Col
 * de la Croix de Fer). Several cols match -> the nearest to the start. A town or a col we
 * don't list stays unmatched and the receipt says so
 */

/** Generic words of col names (as in cols/col-data.ts), plus the words riders add around them */
const GENERIC = new Set(
  'col coll colle collado puerto port porte portillo alto pas pass passo cime cima sommet summit mont monte de du des la le les l d del dels els el lo los las sa ses es et y i the of via over up climb by and'.split(
    ' ',
  ),
)

function words(name: string): string[] {
  return normalizeName(name)
    .split(' ')
    .filter((w) => w.length >= 2 && !GENERIC.has(w))
}

/** A col is too far for the ride when going there and back in a straight line needs more than this share of it */
export const COL_REACH_SHARE = 0.9

export function resolveCol(name: string, cols: readonly ColDetail[], start: Coordinate): ColDetail | null {
  const asked = words(name)
  if (asked.length === 0) return null
  let best: ColDetail | null = null
  let bestM = Infinity
  for (const col of cols) {
    const have = new Set(words(col.name))
    if (!asked.every((w) => have.has(w))) continue
    const d = metres(start, { lat: col.lat, lng: col.lon })
    if (d < bestM) {
      best = col
      bestM = d
    }
  }
  return best
}

/** Each asked name with its col; `tooFar` when the col alone needs more than the ride's km */
export function resolveAskedCols(
  names: readonly string[],
  cols: readonly ColDetail[],
  start: Coordinate,
  distanceKm: number,
): AskedCol[] {
  return names.map((asked) => {
    const col = resolveCol(asked, cols, start)
    if (!col) return { asked, col: null }
    const straightKm = (2 * metres(start, { lat: col.lat, lng: col.lon })) / 1000
    return { asked, col, tooFar: straightKm > distanceKm * COL_REACH_SHARE }
  })
}
