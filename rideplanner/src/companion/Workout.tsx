import { cadenceLabel, validCadence } from '../lib/indoor/cadence-target'
import { clock } from './protocol'
import { Pause, Play } from 'lucide-react'
import { WorkoutProfile } from '../components/indoor/WorkoutProfile'
import type { Frame } from './protocol'

const kinds = { warmup: 'Warm-up', cooldown: 'Cool-down', on: 'Effort', off: 'Recovery', steady: 'Steady', ramp: 'Ramp', freeride: 'Free ride' }

export function Workout({ frame, pause }: { frame: Frame; pause(): void }) {
  const w = frame.workout
  return <div className="flex flex-1 flex-col justify-evenly gap-4">
    {!w ? <div className="text-center">
      <h2 className="text-2xl font-bold">{frame.finished ? 'Workout finished' : 'No active workout'}</h2>
      <p className="mt-2 text-text-muted">{frame.finished ? 'Continue riding on the Remote screen.' : 'Choose a workout in Companion or on your PC before starting a ride.'}</p>
    </div> : <>
      <div>
        <h2 className="truncate text-xl font-bold">{w.name}</h2>
        {w.steps.length ? <WorkoutProfile className="my-3 h-[11svh]" steps={w.steps} ftp={w.ftp} scale={w.scale} easedStep={w.easedStep} progress={w.progress} /> :
          <progress className="w-full" value={w.progress} />}
        <div className="flex justify-between text-sm text-text-muted">
          <span>{clock(Math.floor(w.elapsed))} elapsed</span><span>{clock(w.total - w.elapsed)} left</span>
        </div>
      </div>
      <div className="rounded-card border border-border bg-bg-card p-4">
        <div className="flex justify-between">
          <b className="text-accent">{w.kind && kinds[w.kind]} {w.rep ? w.rep.n + ' of ' + w.rep.of : '· Step ' + (w.index + 1)}</b>
          {w.target !== null && w.ftp > 0 && <span>{Math.round(w.target * 100 / w.ftp)}% FTP</span>}
        </div>
        <div className="my-3 flex justify-between">
          <div><small>Target · W</small><b className="block text-5xl">{w.target ?? '–'}</b></div>
          <div className="text-right"><small>Time left</small><b className="block text-5xl">{clock(w.left)}</b></div>
        </div>
        <progress className="h-2 w-full accent-accent" aria-label="Interval progress" value={1 - w.left / (w.duration || 1)} />
        {w.paused && !frame.paused && <p>Pedal to resume the workout</p>}
      </div>
      {w.next ? <div><small>Up next</small>
        <div className="flex flex-wrap justify-between gap-x-2"><b>{kinds[w.next.kind]}</b>
          <span>{clock(w.next.duration)} {w.next.watts !== null && '· ' + w.next.watts + ' W'}
            {validCadence(w.next.cadence) && <b className="whitespace-nowrap text-[#d9ff67]"> · {cadenceLabel(w.next.cadence)}</b>}
          </span>
        </div>
      </div> : <b>Final interval</b>}
    </>}
    <button className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-white font-bold text-accent-foreground" disabled={frame.blocked} onClick={pause}>
      {frame.paused ? <><Play /> Resume ride</> : <><Pause /> Pause ride</>}
    </button>
  </div>
}
