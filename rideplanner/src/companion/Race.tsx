import { Flag, Mountain } from 'lucide-react'
import type { RaceHud } from '../lib/race/race-view'
import { clock } from './protocol'

function gap(seconds: number) {
  return '+' + clock(Math.round(seconds))
}

export function Race({ race }: { race: RaceHud }) {
  const { tt, position, field, nextLine, near, battery } = race
  const charge = Math.round(100 * Math.max(0, Math.min(1, battery)))
  const place = tt ? tt.lastCheck?.place : position
  const Icon = nextLine?.kind === 'kom' ? Mountain : Flag
  return <div className="flex flex-1 flex-col justify-evenly gap-4">
    <div className="rounded-card border border-border bg-bg-card p-4">
      <div className="flex justify-between gap-2">
        <div><small>{tt ? 'Last check' : 'Position'}</small>
          <div className="text-xl text-text-muted"><b className="text-5xl text-accent">{place ?? '–'}</b>{!tt && ' / ' + field}</div>
        </div>
        <div className="text-right"><small>Distance left</small>
          <div className="text-xl"><b className="text-4xl">{race.kmToGo.toFixed(1)}</b> km</div>
        </div>
      </div>
      <div className="mt-4 flex justify-between text-sm"><span>{race.blown ? 'Recover' : 'Race battery'}</span><b>{charge}%</b></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/15">
        <div className={'h-full ' + (charge > 20 ? 'bg-accent' : 'bg-orange-400')} style={{ width: charge + '%' }} />
      </div>
    </div>
    {tt ? <>
      <div className="flex justify-between"><span>Time trial</span><b>{clock(Math.floor(tt.elapsedS))}</b></div>
      {tt.lastCheck && <div className="flex justify-between"><span>Check {tt.lastCheck.n} · Gap to best</span><b>{gap(tt.lastCheck.gapBestS)}</b></div>}
      <b>{tt.nextCheck ? 'Check ' + tt.nextCheck.n + ' in ' + tt.nextCheck.km.toFixed(1) + ' km' : 'Next up · Finish'}</b>
    </> : <>
      <div className="grid grid-cols-2 gap-3 text-sm text-text-muted">
        {[
          ['Gap to front', race.gapToFrontS > 0 ? gap(race.gapToFrontS) : 'Front group'],
          ['Gap behind', race.gapBehindS === null ? '–' : clock(Math.round(race.gapBehindS))],
          ['Your group', race.groupSize + (race.groupSize === 1 ? ' rider' : ' riders')],
          ['Draft saving', Math.max(0, Math.round(100 * (1 - race.draft))) + '%'],
        ].map(([label, value]) => <div key={label}>{label}<b className="block text-xl text-white">{value}</b></div>)}
      </div>
      {near.length > 0 && <div>
        <small>Nearby riders</small>
        {near.slice(0, 4).map(rider => <div key={rider.id} className="flex items-center gap-2 py-1 text-sm">
          <span className="size-3 rounded-full" style={{ backgroundColor: rider.colour }} />
          <span className="flex-1 truncate">{rider.name}</span>
          <b>{Math.abs(Math.round(rider.deltaM))} m {rider.deltaM >= 0 ? 'ahead' : 'behind'}</b>
        </div>)}
      </div>}
      <div className="flex items-center gap-2 font-semibold text-accent"><Icon size={20} />
        {race.finished ? 'Finished' : race.yourTurn ? 'Your turn to pull' : nextLine ?
          (nextLine.kind === 'kom' ? 'KOM' : 'Sprint') + ' in ' + nextLine.km.toFixed(1) + ' km' : 'Next up · Finish'}
      </div>
    </>}
  </div>
}
