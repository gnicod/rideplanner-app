import type { RacerPosition } from '../world3d/ghost-riders'

// The renderer samples this field until the podium takes over. Keep the
// timing snapshot untouched and reuse one visual pose per rider. Derive
// distance from absolute time so a delayed frame never costs a bike length.
export function finishField(field: readonly RacerPosition[], line: number, winner: number, team: number, riders: readonly { team: number }[]) {
  const poses: RacerPosition[] = []
  const motion = field.map(p => {
    const speed = p.speedMs ?? 0
    const left = line - p.distanceM
    const crossed = left <= 0 ? 0 : left < speed ? -Math.log1p(-left / speed) : Infinity
    const reaction = team < 0 || !Number.isFinite(crossed) ? undefined
      : { seconds: 0, won: p.id === winner, teamWin: riders[p.id]?.team === team }
    const pose = { ...p }
    poses.push(pose)
    return { pose, start: p.distanceM, speed, crossed, reaction }
  })
  return (elapsed: number): readonly RacerPosition[] => {
    const rolling = Math.exp(-elapsed)
    for (const { pose, start, speed, crossed, reaction } of motion) {
      pose.distanceM = start + speed * (1 - rolling)
      pose.speedMs = speed * rolling
      if (reaction && elapsed >= crossed) {
        reaction.seconds = elapsed - crossed
        pose.reaction = reaction
      } else if (pose.reaction) delete pose.reaction
    }
    return poses
  }
}
