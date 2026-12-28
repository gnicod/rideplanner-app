// Distances are monotonic within a race. Check the field only at the two
// crossings, and leave the actual finish to the final classification.
export function finaleCall(before: number, remaining: number, distance: number,
  riders: readonly { d: number }[], timeTrial: boolean) {
  if (remaining <= 0) return null
  const launch = before > 180 && remaining <= 180
  if (!launch && !(before > 1000 && remaining <= 1000)) return null
  // A wheel close enough to chase in the sprint, or a small gap at the bell.
  const inReach = !timeTrial && !riders.some(r => r.d - distance > (launch ? 15 : 45))
  if (launch) return inReach ? 'launch' : null
  return inReach ? 'fight' : 'flammeRouge'
}
