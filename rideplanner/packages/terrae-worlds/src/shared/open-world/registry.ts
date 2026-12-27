import { ARDENNAISE, FLANDRIENNE } from './worlds/classics'
import { ARDENNES } from './worlds/ardennes'
import { addHighRoad } from './worlds/high-roads'
import { crossingMap, isCrossing } from './worlds/crossings'
import { HORIZONS } from './worlds/horizons'
import { LATITUDE_WORLDS } from './worlds/latitudes'
import { SOUTHERN_WORLDS } from './worlds/southern'
// The open worlds, compiled on first use (roads smoothed and profiled, the ground carved to them)
import { expandDistrict } from './worlds/districts'
import { NORWAY, ICELAND, TUSCANY, ROCKIES, UTAH } from './worlds/frontiers'
import { compileWorld, type CompiledWorld, type WorldDef } from './world-map'
import { JAPAN, DOLOMITES, ATLANTIC, PYRENEES, CAPPADOCIA } from './worlds/expeditions'
import { ALPS, CANARIES, DALES, JURA, OUTBACK, PROVENCE } from './worlds/regions'
import { CATALUNYA } from './worlds/catalunya'
import { ASTURIAS, CHINA, MEXICO } from './worlds/highlands'

export const OPEN_WORLDS: Record<string, WorldDef> = Object.fromEntries([CATALUNYA, JURA, ALPS, DALES, OUTBACK, CANARIES, PROVENCE, JAPAN, DOLOMITES, ATLANTIC, PYRENEES, CAPPADOCIA, NORWAY, ICELAND, TUSCANY, ROCKIES, UTAH, ASTURIAS, CHINA, MEXICO, ...SOUTHERN_WORLDS, ...LATITUDE_WORLDS, ...HORIZONS, ARDENNAISE, FLANDRIENNE, ARDENNES].map(expandDistrict).map(addHighRoad).map(w => [w.id, w]))

const cache = new Map<string, CompiledWorld>()
export function compiledWorld(id: string): CompiledWorld {
  let w = cache.get(id)
  if (!w) cache.set(id, (w = compileWorld(isCrossing(id) ? crossingMap(id) : OPEN_WORLDS[id])))
  return w
}
