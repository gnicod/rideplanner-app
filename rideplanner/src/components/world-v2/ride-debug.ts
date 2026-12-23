// The ride app's side of the engine's switches (E8e): the page URL, the dev storage flag and the build mode go in here and
// come out as an EngineDebug (lib/world-engine/debug.ts), the dev globals (window.__worldV2Dev) and the hide
// list's storage as options. The engine itself reads none of them. Each switch keeps the gate it had when the engine read
// the URL itself: dev hooks (a dev build, ?w3ddev or the storage flag), dev look (a dev build or ?w3ddev), or review (any).
import { NO_DEBUG, type EngineDebug, type EngineDevHooks, type HideSource } from '@terrae/engine/core'
import {
  regionOverride, dietCapsOffIn, dietOffIn, popOffIn, banksOffIn, grovesOffIn, HIDE_EVENT,
  HIDE_STORAGE_KEY, parseHide,
} from '@terrae/engine/network'
import { readHide } from '../../lib/world-v2/hide-storage'
import { REGIONS, parseBiomeParam, parseSurfaceOverride } from '@terrae/engine/environment'
import { reviewRegion } from '@terrae/engine/scene'
import { linesOffIn, smudgesOffIn, facadeOffIn, water2OffIn } from '@terrae/engine/graphics'
import { BUILD_DEV, DEV_FLAG } from './ride-gates'

export { devHookEnabled } from './ride-gates'

type FlagStore = Pick<Storage, 'getItem'> | null

function pageStorage(): FlagStore {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function pageSearch(): string {
  return typeof window === 'undefined' ? '' : window.location.search
}

export interface W3dQueryOptions {
  /** A dev build (default: Vite's dev mode) */
  dev?: boolean
  /** Where the dev flag is read (default: the page's localStorage) */
  storage?: FlagStore
}

/**
 * The page's `?w3d…` switches as the engine's EngineDebug. Outside a browser (no window) the engine's defaults (NO_DEBUG),
 * as the engine's own reads gave there. A search string can be passed (a test, a tool)
 */
export function readW3dQuery(search?: string, o: W3dQueryOptions = {}): EngineDebug {
  if (search === undefined && typeof window === 'undefined') return NO_DEBUG
  const s = search ?? pageSearch()
  const q = new URLSearchParams(s)
  const dev = o.dev ?? BUILD_DEV
  let hooks = dev || q.has('w3ddev')
  if (!hooks) {
    try {
      hooks = (o.storage === undefined ? pageStorage() : o.storage)?.getItem(DEV_FLAG) === '1'
    } catch {
      hooks = false
    }
  }
  const look = dev || q.has('w3ddev')
  const lookOff = (name: string) => look && q.get(name) === 'off'
  const hookOff = (name: string) => hooks && q.get(name) === 'off'
  const ground = q.get('w3dground')
  const wind = q.get('w3dwind')?.split(',').map(Number)
  return {
    hooks,
    km: hooks ? Number(q.get('w3dkm')) : 0,
    view: hooks ? q.get('w3dview') : null,
    lookahead: !hooks || q.get('w3dlookahead') !== 'off',
    cpuScale: hooks ? Math.max(1, Number(q.get('w3dcpu')) || 1) : 1,
    netDelayMs: hooks && Number(q.get('w3dnetdelay')) > 0 ? Number(q.get('w3dnetdelay')) : 0,
    netAll: hooks && q.get('w3dnetall') === '1',
    bodyMs: hooks ? q.get('w3dbody') : null,
    streamFixed: hooks && q.get('w3dstream') === 'fixed',
    streamPredict: q.get('w3dstream') !== 'off',
    misfitLocal: q.get('w3dmisfit') !== 'off',
    r0Near: q.get('w3dr0near') !== 'off',
    blobsFallback: hooks && q.get('w3dfall') === '1',
    smoothOff: hookOff('w3dsmooth'),
    region: hooks ? regionOverride(s, REGIONS) : null,
    budgetOff: hookOff('w3dbudget'),
    extrasOff: hookOff('w3dextras'),
    conformOff: hookOff('w3dconform'),
    refineOff: hookOff('w3drefine'),
    waterOff: hookOff('w3dwater'),
    buildingsOff: hookOff('w3dbuildings'),
    treesOff: hookOff('w3dtrees'),
    introOff: hooks && q.get('w3dintro') === '0',
    nan: hooks ? q.get('w3dnan') : null,
    autoProbe: hooks && q.get('w3dautoprobe') !== 'off',
    dietOff: dietOffIn(s, dev),
    dietCapsOff: dietCapsOffIn(s, dev),
    popOff: popOffIn(s, dev),
    banksOff: banksOffIn(s, dev),
    linesOff: linesOffIn(s, dev),
    smudgesOff: smudgesOffIn(s, dev),
    facadeOff: facadeOffIn(s, dev),
    water2Off: water2OffIn(s, dev),
    grovesOff: grovesOffIn(s, dev),
    vergeOff: lookOff('w3dverge'),
    farWinOff: lookOff('w3dfarwin'),
    airOff: lookOff('w3dair'),
    gradeOff: lookOff('w3dgrade'),
    nightOff: lookOff('w3dnight'),
    weather2Off: lookOff('w3dweather2'),
    backdropOff: lookOff('w3dbackdrop'),
    facetsOff: lookOff('w3dfacets'),
    fieldsOff: lookOff('w3dfields'),
    mountOff: lookOff('w3dmount'),
    road2Off: lookOff('w3droad2'),
    life2Off: lookOff('w3dlife2'),
    sky2Off: lookOff('w3dsky2'),
    windWavesOff: lookOff('w3dwind'),
    marksOff: q.get('w3dmarks') !== 'on',
    shadeOff: lookOff('w3dshade'),
    castOff: lookOff('w3dcast'),
    longViewOn: q.get('w3dlongview') === 'on',
    denseTerrain: q.get('w3dterrain') === 'dense',
    softShade: q.get('w3dsoft') === 'on',
    paintedRelief: !lookOff('w3dpaint'),
    farCarve: q.get('w3dcarve') === 'on',
    urbanFar: q.get('w3dcities') === 'on',
    clearAir: q.get('w3dair') === 'on',
    cityGrain: q.get('w3dgrain') === 'on',
    geomorph: q.get('w3dmorph') === 'on',
    ground: look && (ground === 'off' || ground === 'noise') ? ground : null,
    blobs: q.get('w3dblobs'),
    weather: q.get('w3dweather'),
    wind: wind && wind.length === 2 && wind.every(Number.isFinite) ? [wind[0], wind[1]] : null,
    crops: q.get('w3dcrops') !== '0',
    pheno: q.get('w3dpheno') !== '0',
    sat: q.get('w3dsat'),
    biome: parseBiomeParam(s),
    place: reviewRegion(s),
    surface: parseSurfaceOverride(s),
    warmOff: q.get('w3dwarm') === 'off' || q.get('w3dperf') === 'off',
    staticOff: q.get('w3dstatic') === 'off' || q.get('w3dperf') === 'off',
    gpuOff: q.get('w3dgpu') === 'off' || q.get('w3dperf') === 'off',
  }
}

/** The ride app's dev globals: window.__worldV2Dev (the review tool, the harness, e2e) */
export function rideDevHooks(): EngineDevHooks {
  return {
    world: (api) => {
      if (typeof window === 'undefined') return
      if (api) (window as unknown as { __worldV2Dev?: unknown }).__worldV2Dev = api
      else delete (window as unknown as { __worldV2Dev?: unknown }).__worldV2Dev
    },
  }
}

/** The hide list (BB1) from the page: ?w3dhide pins it for the render tool, else the stored list, live on its change events */
export function rideHideSource(search?: string): HideSource {
  const pinned = typeof window === 'undefined' && search === undefined ? null : new URLSearchParams(search ?? pageSearch()).get('w3dhide')
  return {
    read: () => (pinned !== null ? parseHide(pinned) : readHide()),
    subscribe: (onChange) => {
      // as the engine did it itself: a pinned list never changes; a storage event counts only for the list's own key
      if (typeof window === 'undefined' || pinned !== null) return () => {}
      const on = (e: Event) => {
        if (e.type === 'storage' && (e as StorageEvent).key !== HIDE_STORAGE_KEY) return
        onChange()
      }
      window.addEventListener(HIDE_EVENT, on)
      window.addEventListener('storage', on)
      return () => {
        window.removeEventListener(HIDE_EVENT, on)
        window.removeEventListener('storage', on)
      }
    },
  }
}
