import { useEffect } from 'react'
import { create } from 'zustand'
import type { Coordinate } from '../types'
import { ApiError, apiClient } from '../services/api-client'
import {
  outcomeOf,
  POLL_INTERVAL_MS,
  POLL_MAX_MS,
  problemOfError,
  problemOfJob,
  progressOf,
  sameProgress,
  type PlannedLoop,
  type PlanProgress,
  type SayProblem,
} from '../lib/say-the-ride'

/**
 * "Say the ride" (R42 beta): a sentence -> a queued job on the backend -> up to 3 loops, each
 * with its receipt. Shown only when the backend says it is on (GET /say-the-ride/status;
 * a 404 = off, so prod shows nothing until the founder switches it on).
 *
 * Dev and e2e can force it on without the probe: localStorage `rideplanner:say-the-ride` =
 * 'on', or VITE_SAY_THE_RIDE=on at build. A submit then still goes to the backend, and a 404
 * there reads "not switched on" (the honest empty state)
 */

export const FORCE_KEY = 'rideplanner:say-the-ride'

export type SayAvailability = 'unknown' | 'on' | 'off'

export type SayPhase =
  /** The box. `awaitingStart`: the rider asked before setting a start: it runs once one is set */
  | { kind: 'compose'; awaitingStart: boolean }
  /**
   * Sent ('sending'), in the queue, or being built: what the server says, never a fake bar.
   * `progress`: what the running job reports (reading the sentence, loops routed so far)
   */
  | { kind: 'waiting'; state: 'sending' | 'queued' | 'running'; since: number; progress?: PlanProgress | null }
  | { kind: 'done'; loops: PlannedLoop[] }
  | { kind: 'problem'; problem: SayProblem }

interface SayStore {
  availability: SayAvailability
  /** Sentences per rider and day (the status, then each submit's answer) */
  dailyLimit: number | null
  usedToday: number | null
  /** The panel is on screen (closing it keeps a running job and its loops) */
  open: boolean
  sentence: string
  phase: SayPhase
  /** The loop highlighted on the map (index in the done loops) */
  selected: number
  probe: () => void
  setSentence: (sentence: string) => void
  /** Open the panel: on the box unless a job or loops are there to come back to */
  openPanel: () => void
  close: () => void
  /** The rider pressed "Build loops" without a start: the panel asks for one, then sends */
  askForStart: () => void
  submit: (start: Coordinate) => Promise<void>
  /** Back to the box, sentence kept (also stops waiting for a job still running) */
  edit: () => void
  select: (index: number) => void
  /** The picked loop is the plan now: the panel and the loops go */
  finish: () => void
}

function forcedOn(): boolean {
  try {
    if (import.meta.env.VITE_SAY_THE_RIDE === 'on') return true
    return localStorage.getItem(FORCE_KEY) === 'on'
  } catch {
    return false
  }
}

/** Each submit gets a run number: a newer submit, Edit or Close-and-finish drops older polls */
let run = 0
let probed = false

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function errorParts(err: unknown): [number | null, string | null] {
  if (err instanceof ApiError) return [err.status, err.code]
  return [null, null]
}

export const useSayTheRide = create<SayStore>((set, get) => ({
  availability: 'unknown',
  dailyLimit: null,
  usedToday: null,
  open: false,
  sentence: '',
  phase: { kind: 'compose', awaitingStart: false },
  selected: 0,

  probe: () => {
    if (probed) return
    probed = true
    if (forcedOn()) { set({ availability: 'on' }); return }
    apiClient.getSayTheRideStatus()
      .then((s) => set({ availability: s.enabled ? 'on' : 'off', dailyLimit: Number.isFinite(s.dailyLimit) ? s.dailyLimit : null }))
      // 404 (off), or the backend unreachable: nothing shown, nothing promised
      .catch(() => set({ availability: 'off' }))
  },

  setSentence: (sentence) => set({ sentence }),

  openPanel: () => set((s) => ({
    open: true,
    phase: s.phase.kind === 'problem' ? { kind: 'compose', awaitingStart: false } : s.phase,
  })),

  close: () => set((s) => ({
    open: false,
    // A rider who closes the "set a start" prompt has stopped asking
    phase: s.phase.kind === 'compose' ? { kind: 'compose', awaitingStart: false } : s.phase,
  })),

  askForStart: () => set({ open: true, phase: { kind: 'compose', awaitingStart: true } }),

  submit: async (start) => {
    const sentence = get().sentence.trim()
    const my = ++run
    const since = Date.now()
    set({ open: true, selected: 0, phase: { kind: 'waiting', state: 'sending', since } })
    let jobId: string
    try {
      const sent = await apiClient.submitSayTheRide(sentence, start)
      jobId = sent.jobId
      if (my !== run) return
      set({ usedToday: sent.usedToday, dailyLimit: sent.dailyLimit, phase: { kind: 'waiting', state: 'queued', since } })
    } catch (err) {
      if (my !== run) return
      const [status, code] = errorParts(err)
      const problem = problemOfError(status, code, 'submit')
      // Switched off since the page loaded (or forced on against a backend without it)
      set({ phase: { kind: 'problem', problem }, ...(problem === 'off' && !forcedOn() ? { availability: 'off' as const } : {}) })
      return
    }
    while (my === run) {
      await sleep(POLL_INTERVAL_MS)
      if (my !== run) return
      if (Date.now() - since > POLL_MAX_MS) { set({ phase: { kind: 'problem', problem: 'timeout' } }); return }
      try {
        const job = await apiClient.getSayTheRideJob(jobId)
        if (my !== run) return
        if (job.state === 'done') {
          const outcome = outcomeOf(job.result)
          set({ phase: 'loops' in outcome ? { kind: 'done', loops: outcome.loops } : { kind: 'problem', problem: outcome.problem } })
          return
        }
        if (job.state === 'failed') { set({ phase: { kind: 'problem', problem: problemOfJob(job.error) } }); return }
        const state = job.state === 'running' ? 'running' : 'queued'
        const progress = progressOf(job)
        const phase = get().phase
        if (phase.kind !== 'waiting' || phase.state !== state || !sameProgress(phase.progress ?? null, progress)) {
          set({ phase: { kind: 'waiting', state, since, progress } })
        }
      } catch (err) {
        if (my !== run) return
        const [status, code] = errorParts(err)
        // One lost look (the network blinked) is not a failure: the next one decides
        if (status === null) continue
        set({ phase: { kind: 'problem', problem: problemOfError(status, code, 'poll') } })
        return
      }
    }
  },

  edit: () => {
    run++
    set({ phase: { kind: 'compose', awaitingStart: false }, open: true })
  },

  select: (selected) => set({ selected }),

  finish: () => {
    run++
    set({ open: false, phase: { kind: 'compose', awaitingStart: false }, selected: 0 })
  },
}))

/** Whether it is on (asks the backend once per page, whichever entry mounts first) */
export function useSayAvailability(): SayAvailability {
  const availability = useSayTheRide((s) => s.availability)
  const probe = useSayTheRide((s) => s.probe)
  useEffect(() => { probe() }, [probe])
  return availability
}

/** Tests only: forget the probe and any running poll */
export function resetSayTheRideForTests() {
  run++
  probed = false
  useSayTheRide.setState({ availability: 'unknown', dailyLimit: null, usedToday: null, open: false, sentence: '', phase: { kind: 'compose', awaitingStart: false }, selected: 0 })
}
