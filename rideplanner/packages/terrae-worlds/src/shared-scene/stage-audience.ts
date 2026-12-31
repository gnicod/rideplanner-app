// Occupied four-metre strips on each verge. Use route distance rather than
// Euclidean distance so the crowd on the next hairpin can't jump the queue.
export interface StageAudience {
  distance: number
  distant: number
  nearby: number
  pan: number
  cue?: { at: number; side: number; clip: 'allez' | 'courage' | 'forza' | 'vai' | 'clang' | 'rattle' }
  cueGain?: number
  cueLeadM?: number
}

type Hand = { at: number; side: number; row: number }
type Call = NonNullable<StageAudience['cue']>
const reach = 10

function preferHand(fan: Hand, old: Hand, cue: Call, target: number) {
  const close = Math.abs(fan.at - target) <= reach
  if (close !== (Math.abs(old.at - target) <= reach)) return close
  if (fan.row !== old.row) return fan.row < old.row
  if (fan.side !== old.side) return fan.side === cue.side
  const delta = Math.abs(fan.at - cue.at) - Math.abs(old.at - cue.at)
  return delta < 0 || (delta === 0 && fan.at < old.at)
}

export function stageAudience(length: number, event?: { pass: boolean; giro: boolean }) {
  const size = 4
  const bins = Math.ceil(length / size) + 1
  const left = new Uint16Array(bins)
  const right = new Uint16Array(bins)
  // Reserve one real occupied bin near each target. The schedule follows
  // road distance, so a parallel hairpin cannot steal the next shout.
  const spacing = event?.pass ? 52 : 88
  const calls = new Map<number, Call>()
  // Race gates arrive and leave independently of the scenery. Keep their
  // voices separate so replacing a gate never moves a bell or a pass caller.
  type Guests = readonly { at: number; side: number }[]
  const stands = new Set<Guests>()
  const cheers = new Map<number, Call>()
  function place(s: number, side: number, bankCalls = calls) {
    if (!event) return
    const id = Math.round(s / spacing)
    const at = Math.floor(s / size) * size + size / 2
    const target = id * spacing
    if (bankCalls === cheers && event.pass && id % 2) return
    const old = bankCalls.get(id)
    const miss = Math.abs(at - target)
    if (miss > reach) return
    const bank = side < 0 ? -1 : 1
    if (old) {
      const best = Math.abs(old.at - target)
      if (miss > best) return
      if (miss === best) {
        // Both banks often have a fan in the nearest strip. Break the tie
        // independently of which side or sector the course built first.
        const preferred = Math.imul(id, 0x9e3779b1) < 0 ? 1 : -1
        if (bank === old.side ? at >= old.at : bank !== preferred) return
      }
    }
    const voice = event.giro ? (id % 3 ? 'forza' : 'vai') : id % 3 ? 'allez' : 'courage'
    const bell = id % 4 === 1 ? 'clang' : 'rattle'
    bankCalls.set(id, { at, side: bank, clip: event.pass && id % 2 ? bell : voice })
  }
  return {
    add(s: number, side: number) {
      if (s < 0 || s > length || !Number.isFinite(s)) return
      const bank = side < 0 ? left : right
      bank[Math.floor(s / size)]++
      place(s, side)
    },
    mount(guests: Guests) {
      // Only count occupied strips. The last few metres of rail can extend
      // beyond the usable route, where there are no audio bins.
      const here = guests.filter(({ at }) => at >= 0 && at <= length)
      stands.add(here)
      for (const { at, side } of here) {
        const bank = side < 0 ? left : right
        bank[Math.floor(at / size)]++
        place(at, side, cheers)
      }
      return () => {
        if (!stands.delete(here)) return
        for (const { at, side } of here) {
          const bank = side < 0 ? left : right
          bank[Math.floor(at / size)]--
        }
        cheers.clear()
        for (const others of stands) for (const { at, side } of others) place(at, side, cheers)
      }
    },
    // Once the last sector is built, attach each bell to a real raised
    // arm. Prefer the front row and the original stereo placement. A gap
    // in the crowd can leave only the other verge or a back row available.
    bindBells<T extends Hand>(fans: readonly T[]): Set<T> {
      if (!event?.pass) return new Set()
      const chosen = new Map<number, T>()
      for (const fan of fans) {
        const id = Math.round(fan.at / spacing)
        const cue = calls.get(id)
        if (!cue || (cue.clip !== 'clang' && cue.clip !== 'rattle')) continue
        const target = id * spacing
        // At the end of a bank, search up to two strips back into the
        // crowd. Even at the outer limit, the rider has 8 m of lead
        // before passing the bell (half the 52 m spacing, less 10 + 8).
        if (Math.abs(fan.at - target) > reach && Math.abs(fan.at - cue.at) > 2 * size) continue
        const occupied = fan.side < 0 ? left : right
        if (!occupied[Math.floor(fan.at / size)]) continue
        const old = chosen.get(id)
        if (!old || preferHand(fan, old, cue, target)) chosen.set(id, fan)
      }
      for (const [id, fan] of chosen) {
        const cue = calls.get(id)!
        calls.set(id, { ...cue, at: fan.at, side: fan.side })
      }
      return new Set(chosen.values())
    },
    at(s: number): StageAudience {
      let distant = 0,
        l = 0,
        r = 0
      const first = Math.max(0, Math.floor((s - 32) / size))
      const last = Math.min(bins - 1, Math.floor((s + 56) / size))
      for (let i = first; i <= last; i++) {
        const d = (i + 0.5) * size - s
        const reach = d < 0 ? 32 : 56
        const w = Math.max(0, 1 - Math.abs(d) / reach)
        distant += (left[i] + right[i]) * w * w
        const near = Math.max(0, 1 - Math.abs(d) / (d < 0 ? 6 : 10))
        l += left[i] * near * near
        r += right[i] * near * near
      }
      const id = Math.round(s / spacing)
      return {
        distance: s,
        cue: calls.get(id) ?? cheers.get(id),
        distant: Math.min(1, Math.sqrt(distant / 152)),
        nearby: Math.min(1, (l + r) / 27),
        pan: (0.78 * (r - l)) / Math.max(3, l + r),
      }
    },
  }
}
