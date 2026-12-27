import type { TTLiveRider } from './tt-live'

/** Numeric views are zero-based checkpoint indices. */
export type TTClassification = 'stage' | 'gc' | 'power' | 'finish' | number

export function orderedTT(rows: TTLiveRider[], panel: TTClassification) {
  if (typeof panel === 'number') {
    return rows.filter(r => r.splits[panel] != null).sort((a, b) => a.splits[panel]! - b.splits[panel]!)
  }
  if (panel === 'stage' || panel === 'gc') {
    return rows.filter(r => r[panel]).sort((a, b) => a[panel]!.place - b[panel]!.place)
  }
  if (panel === 'finish') {
    return rows.filter(r => r.finished).sort((a, b) => a.elapsedS - b.elapsedS || a.id - b.id)
  }
  return rows.filter(r => !r.finished).sort((a, b) => b.watts! - a.watts!)
}

export function ttClassification(live: TTLiveRider[], panel: TTClassification) {
  const rows = orderedTT(live, panel)
  let place = 0
  return rows.map((rider, i) => {
    if (typeof panel !== 'number' || !i || rider.splits[panel] !== rows[i - 1].splits[panel]) place = i + 1
    const timeS = typeof panel === 'number' ? rider.splits[panel]
      : panel === 'finish' ? rider.elapsedS : panel === 'stage' ? rider.stage!.timeS : null
    const gapS = typeof panel === 'number' ? rider.splits[panel]! - rows[0].splits[panel]!
      : panel === 'finish' ? rider.elapsedS - rows[0].elapsedS
      : panel === 'power' ? null : rider[panel]!.gapS
    return { rider, place, timeS, gapS }
  })
}
