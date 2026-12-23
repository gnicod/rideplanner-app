import { livingPlan, type programmes, type LivingRegion, type CompiledWorld, type LandmarkStamp } from '../../../packages/terrae-worlds'
import type { Exploration } from './world-exploration'

type RareKind = (typeof programmes)[LivingRegion][3]
const seals: Record<RareKind, LandmarkStamp> = {
  migration: 'antlers',
  whale: 'whale',
  steam: 'locomotive',
  eclipse: 'corona',
  balloons: 'balloon',
  pagoda: 'gompa',
  crater: 'plume',
  monarchs: 'wings',
}
const stamps: Record<RareKind, [string, string, string]> = {
  migration: ['The great migration', 'Grande migration', 'La gran migración'],
  whale: ['Whale watching', 'Baleine au large', 'Avistamiento de ballenas'],
  steam: ['Steam express', 'Express à vapeur', 'Expreso de vapor'],
  eclipse: ['Solar eclipse', 'Éclipse solaire', 'Eclipse solar'],
  balloons: ['Balloon flight', 'Vol en montgolfière', 'Viaje en globo'],
  pagoda: ['Hidden pagoda', 'Pagode cachée', 'Pagoda escondida'],
  crater: ['Volcanic plume', 'Panache volcanique', 'Columna volcánica'],
  monarchs: ['Monarch flight', 'Envol des monarques', 'Vuelo de monarcas'],
}

export function encounter(world: CompiledWorld, language: string) {
  const site = livingPlan(world, 0).find((p) => p.scale === 'rare')
  if (!site) return null
  const kind = site.kind as RareKind
  const lang = language?.startsWith('fr') ? 1 : language?.startsWith('es') ? 2 : 0
  return {
    road: site.road,
    seal: seals[kind],
    label: stamps[kind][lang],
    earned: (progress: Exploration) => progress.roads.some((l) => l.road === site.road && l.s0 <= site.s && l.s1 >= site.s),
  }
}
