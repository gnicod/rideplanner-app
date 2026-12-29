import { savePreference } from '../progress-events'
import { scopedKey } from '../access'
import type { RiderKit } from '../../../packages/terrae-cycling/riders'
import { signatureMission } from './signature-mission'
import { regionProgress } from './region-progress'
import { type CompiledWorld, OPEN_WORLDS, compiledWorld } from '../../../packages/terrae-worlds'
import type { ClimbMark } from '../../../packages/terrae-cycling/riding'
import { WorldExploration, type Exploration } from './world-exploration'
import { WorldRide } from './world-ride'
import { wornEquipment } from './rider-locker'

type StorageLike = Pick<Storage,'getItem'|'setItem'>
const PAINT = 'rideplanner:passport:paint:v1'
const WORN = 'rideplanner:passport:jersey:v1'

export function passportStorage() {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

// Use the exploration record as the only source of truth. No separate stamp
// counts to migrate or fall out of sync after a turn, a retry or a second tab.
export function passport(world: CompiledWorld, storage: StorageLike | null) {
  return new WorldExploration(new WorldRide(world),storage).snapshot()
}

export function challenge(progress: Exploration) {
  const km = Math.min(12, Math.ceil((progress.challengeTotal ?? progress.total) / 4000))
  const stamps = 3
  return { km, stamps, earned:progress.covered >= km*1000 && progress.visited.size >= stamps }
}

// Distinct regional colours. The jersey is available for any subsequent ride,
// while the race classification always takes precedence.
const jerseys:Record<string,[string,string]> = {
  catalunya:['#efb521','#b92032'], jura:['#337362','#ffeab1'], alps:['#3b70b4','#fff1d2'],
  dales:['#673b86','#d4e867'], outback:['#b75326','#ffce63'], canaries:['#283552','#eccc3c'],
  provence:['#955abc','#fff0ad'], japan:['#eee6da','#d62f4e'], dolomites:['#bd4164','#f2c487'],
  atlantic:['#295899','#6ed2d3'], pyrenees:['#7c293e','#ffc471'], cappadocia:['#dc8248','#563b6b'],
  norway:['#ad2636','#224882'], iceland:['#334869','#9bedd9'], tuscany:['#ed952a','#65502d'],
  rockies:['#a6163b','#fff5dc'], utah:['#d46434','#432f4a'], asturias:['#3c87ce','#f7ce27'],
  china:['#14664f','#ffd253'], mexico:['#e52d79','#53e0bd'], peru:['#aa2340','#ffb434'],
  bali:['#008b87','#ffbd5b'], patagonia:['#2a4168','#98deff'], newzealand:['#202627','#caf5da'],
  lapland:['#284070','#4dffbf'], jordan:['#9e3026','#ffd293'], egypt:['#115675','#ffbb2a'],
  sweden:['#0667ab','#ffcf16'], scotland:['#493170','#9de1bd'],
  vietnam:['#487940','#f5e333'], nepal:['#ca2443','#2842aa'], greece:['#2158cb','#fcfeff'],
  ardennaise:['#235c42','#e95835'], flandrienne:['#f5cb13','#27252b'],
  cape:['#006a54','#ffa81d'], rio:['#ffce17','#11834e'],
}

export function jerseyColours(id:string, champion=false) {
  const [body,band]=jerseys[id] ?? ['#c72f42','#ffffff']
  return champion ? {body:band,band:'#ffc743'} : {body,band}
}

function award(id:string,storage:StorageLike|null){
  if(!Object.hasOwn(OPEN_WORLDS,id))return
  const w=compiledWorld(id),progress=passport(w,storage)
  const champion=regionProgress(w,progress).earned
  if(champion||challenge(progress).earned)return jerseyColours(id,champion)
}

export function equippedWorld(storage:StorageLike|null) {
  try {
    const id = storage?.getItem(scopedKey(WORN))
    if (id && award(id,storage)) return id
  } catch { /* The default jersey remains usable without device storage. */ }
  return null
}

export function wearJersey(id:string|null,storage:StorageLike|null) {
  if (!storage || (id && !award(id,storage))) return false
  try {
    savePreference(storage, scopedKey(WORN),id ?? '')
    return true
  } catch { return false }
}

function livery(id: string, storage: StorageLike | null) {
  if (!Object.hasOwn(OPEN_WORLDS, id)) return
  const w = compiledWorld(id)
  const mission = signatureMission(w, passport(w, storage))
  if (mission.earned) return { frame: mission.spec.paint, helmet: jerseyColours(id).band }
}

export function paintWorld(storage: StorageLike | null) {
  try {
    const id = storage?.getItem(scopedKey(PAINT))
    return id && livery(id, storage) ? id : null
  } catch {
    return null
  }
}

export function wearPaint(id: string | null, storage: StorageLike | null) {
  if (!storage) return false
  try {
    if (id && !livery(id, storage)) return false
    savePreference(storage, scopedKey(PAINT), id ?? '')
    return true
  } catch {
    return false
  }
}

export function savedKit(storage: StorageLike | null, champion = false, nation?: import('../race/jerseys').Nation): RiderKit | undefined {
  try {
    const id = storage?.getItem(scopedKey(WORN))
    const jersey = id ? award(id, storage) : undefined
    const paint = storage?.getItem(scopedKey(PAINT))
    const finish = paint && livery(paint, storage)
    const equipment = wornEquipment(storage, champion, nation)
    if (!finish && !Object.keys(equipment).length) return jersey
    return {
      ...(jersey ?? { body: '#ec372a', band: '#f2f1ec' }),
      ...(finish || {}),
      ...(Object.keys(equipment).length ? { equipment } : {}),
    }
  } catch {
    return undefined
  }
}

export function nameClimbs(path:WorldRide|null, marks:ClimbMark[]) {
  if(!path) return marks
  return marks.map(mark=>{
    if(mark.name)return mark
    const road=path.travelled(Math.max(mark.startS,mark.endS-10),mark.endS).at(-1)?.road
    return road ? {...mark,name:path.graph.w.roads.get(road)?.def.name ?? null} : mark
  })
}
