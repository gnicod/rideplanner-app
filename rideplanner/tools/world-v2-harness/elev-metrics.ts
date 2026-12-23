// J13d elevation audit: the rider's road against the DEM and the GPX along the route.
//
// Input rows are the world's elevTrack() dev hook: [s, roadY, gpxY, demY, onRoad, cls], one per 4 m track sample whose cell is
// live. Every series is read on a 10 m grid (linear between samples) over the runs of consecutive samples (a dead cell breaks a
// run), so the three gains count the same metres. gradeMax is the steepest |rise| over one 10 m step, in %.
export type ElevRow = [number, number, number, number, number, string, number?]

export const ELEV_STEP_M = 10

export interface ElevSums {
  /** Metres of route measured */
  m: number
  gainRoad: number
  gainDem: number
  gainGpx: number
  gradeRoad: number
  gradeDem: number
  gradeGpx: number
  /** Largest |road - DEM| on a road sample, metres */
  offMax: number
  /**
   * J13d: the DEM's gain once low-passed like v1's rider profile (local-linear, DEM_LP_M): the relief a rider can feel. The raw DEM
   * gain counts its noise (Nice's flat Promenade: 9.8 m up and 9.0 m down per km on the DEM, 2 m on the GPX), so road/dem rewards a
   * road that copies the noise; road/demLp does not
   */
  gainDemLp: number
  downRoad: number
  downGpx: number
  /** Steepest |grade| over 30 m, road and GPX, % */
  grade30Road: number
  grade30Gpx: number
  /** 30 m road windows that descend more than 1 % where the low-passed DEM climbs more than 2 % (a dip on a climb), and all windows */
  falseDown: number
  windows: number
}

/** Low-pass of the DEM series, metres (v1 fine-profile.ts corrects the planner profile with waves longer than ~200 m) */
export const DEM_LP_M = 200

/** Local-linear triangular low-pass of a 10 m grid series over `length` metres (NaN samples left out) */
function lowPass(y: readonly number[], length: number): number[] {
  const half = length / 2 / ELEV_STEP_M
  const out: number[] = []
  for (let i = 0; i < y.length; i++) {
    let W = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0
    for (let j = Math.max(0, Math.ceil(i - half)); j <= Math.min(y.length - 1, Math.floor(i + half)); j++) {
      if (!Number.isFinite(y[j])) continue
      const dx = j - i
      const w = 1 - Math.abs(dx) / half
      if (w <= 0) continue
      W += w; Sx += w * dx; Sy += w * y[j]; Sxx += w * dx * dx; Sxy += w * dx * y[j]
    }
    const det = W * Sxx - Sx * Sx
    out.push(W <= 0 ? Number.NaN : Math.abs(det) > 1e-9 * W * W ? (Sxx * Sy - Sx * Sxy) / det : Sy / W)
  }
  return out
}

function down(y: readonly number[]): number {
  let d = 0
  for (let i = 1; i < y.length; i++) if (y[i] < y[i - 1]) d += y[i - 1] - y[i]
  return d
}

function grade30(y: readonly number[]): number {
  let mx = 0
  for (let i = 3; i < y.length; i++) if (Number.isFinite(y[i] - y[i - 3])) mx = Math.max(mx, Math.abs(y[i] - y[i - 3]) / 30)
  return 100 * mx
}

/** Runs of consecutive samples (no hole wider than 3 track steps) */
function runs(rows: readonly ElevRow[]): ElevRow[][] {
  const out: ElevRow[][] = []
  let cur: ElevRow[] = []
  for (const r of rows) {
    if (cur.length && r[0] - cur[cur.length - 1][0] > 12.5) {
      out.push(cur)
      cur = []
    }
    cur.push(r)
  }
  if (cur.length) out.push(cur)
  return out
}

/** The series k of a run on the 10 m grid from the first grid point inside it */
function grid(run: readonly ElevRow[], k: 1 | 2 | 3): number[] {
  const o: number[] = []
  let j = 0
  for (let s = Math.ceil(run[0][0] / ELEV_STEP_M) * ELEV_STEP_M; s <= run[run.length - 1][0]; s += ELEV_STEP_M) {
    while (j + 1 < run.length && run[j + 1][0] < s) j++
    const a = run[j]
    const b = run[Math.min(run.length - 1, j + 1)]
    const t = b[0] > a[0] ? Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0]))) : 0
    const y = a[k] + (b[k] - a[k]) * t
    o.push(Number.isFinite(y) ? y : Number.NaN)
  }
  return o
}

function gainGrade(y: readonly number[]): [number, number] {
  let g = 0
  let mx = 0
  for (let i = 1; i < y.length; i++) {
    const d = y[i] - y[i - 1]
    if (!Number.isFinite(d)) continue
    if (d > 0) g += d
    mx = Math.max(mx, Math.abs(d) / ELEV_STEP_M)
  }
  return [g, 100 * mx]
}

/** The sums over the rows with s in [a, b) */
export function elevSums(rows: readonly ElevRow[], a = -Infinity, b = Infinity): ElevSums {
  const o: ElevSums = { m: 0, gainRoad: 0, gainDem: 0, gainGpx: 0, gradeRoad: 0, gradeDem: 0, gradeGpx: 0, offMax: 0, gainDemLp: 0, downRoad: 0, downGpx: 0, grade30Road: 0, grade30Gpx: 0, falseDown: 0, windows: 0 }
  const inRange = rows.filter((r) => r[0] >= a && r[0] < b)
  for (const r of inRange) if (r[4] && Number.isFinite(r[3])) o.offMax = Math.max(o.offMax, Math.abs(r[1] - r[3]))
  for (const run of runs(inRange)) {
    if (run.length < 2) continue
    o.m += run[run.length - 1][0] - run[0][0]
    const road = grid(run, 1)
    const gpx = grid(run, 2)
    const dem = grid(run, 3)
    const lp = lowPass(dem, DEM_LP_M)
    const [gr, kr] = gainGrade(road)
    const [gg, kg] = gainGrade(gpx)
    const [gd, kd] = gainGrade(dem)
    o.gainDemLp += gainGrade(lp)[0]
    o.downRoad += down(road)
    o.downGpx += down(gpx)
    o.grade30Road = Math.max(o.grade30Road, grade30(road))
    o.grade30Gpx = Math.max(o.grade30Gpx, grade30(gpx))
    for (let i = 3; i < road.length; i++) {
      const r = (road[i] - road[i - 3]) / 30
      const l = (lp[i] - lp[i - 3]) / 30
      if (!Number.isFinite(r) || !Number.isFinite(l)) continue
      o.windows++
      // either way of riding: a dip against the relief's climb
      if ((l > 0.02 && r < -0.01) || (l < -0.02 && r > 0.01)) o.falseDown++
    }
    o.gainRoad += gr
    o.gainGpx += gg
    o.gainDem += gd
    o.gradeRoad = Math.max(o.gradeRoad, kr)
    o.gradeGpx = Math.max(o.gradeGpx, kg)
    o.gradeDem = Math.max(o.gradeDem, kd)
  }
  return o
}

/** Per-km cell text: gainRoad/gainDem/gainGpx per km of measured route, then the three grade maxima */
export function elevCell(e: ElevSums): string {
  if (e.m < 50) return '-'
  const k = 1000 / e.m
  return `${(e.gainRoad * k).toFixed(0)}/${(e.gainDem * k).toFixed(0)}/${(e.gainGpx * k).toFixed(0)}`
}

export function gradeCell(e: ElevSums): string {
  if (e.m < 50) return '-'
  return `${e.gradeRoad.toFixed(1)}/${e.gradeDem.toFixed(1)}/${e.gradeGpx.toFixed(1)}`
}

/** J13d gate cell: road gain over the low-passed DEM's, the 30 m grade max road/GPX, the share of false dips */
export function reliefCell(e: ElevSums): string {
  if (e.m < 50) return '-'
  return `${(e.gainRoad / Math.max(0.1, e.gainDemLp)).toFixed(2)} g30 ${e.grade30Road.toFixed(1)}/${e.grade30Gpx.toFixed(1)} dip ${(100 * e.falseDown / Math.max(1, e.windows)).toFixed(0)}%`
}

/** The J13d relief gate of a route: road gain within GAIN_GATE of the low-passed DEM's, no false dip on 2 % of the windows or more */
export const GAIN_GATE: readonly [number, number] = [0.97, 1.1]
export const DIP_GATE = 0.02
export function reliefOk(e: ElevSums): boolean {
  if (e.m < 300) return true
  const k = e.gainRoad / Math.max(0.1, e.gainDemLp)
  // a flat route (under 5 m of relief a km) is judged by its dips only: its gain is noise either way
  // (the GPX decides: Nice's Promenade is flat on the GPX, 12 m in 3.9 km, while the DEM under it still waves 23 m low-passed)
  const flat = Math.min(e.gainDemLp, e.gainGpx) < 5 * (e.m / 1000)
  return (flat || (k >= GAIN_GATE[0] && k <= GAIN_GATE[1])) && e.falseDown / Math.max(1, e.windows) < DIP_GATE
}

/** Merge the dumps of several samples of a route: per track s, the dump whose rider stood nearest behind it wins (the overlay refreshes ahead) */
export function mergeElev(dumps: ReadonlyArray<{ riderS: number; rows: readonly ElevRow[] }>): ElevRow[] {
  const best = new Map<number, { d: number; r: ElevRow }>()
  for (const dmp of dumps) {
    for (const r of dmp.rows) {
      const d = r[0] >= dmp.riderS ? r[0] - dmp.riderS : 10 * (dmp.riderS - r[0])
      const cur = best.get(r[0])
      if (!cur || d < cur.d) best.set(r[0], { d, r })
    }
  }
  return [...best.values()].map((v) => v.r).sort((a, b) => a[0] - b[0])
}

/** The `n` segments of `len` m that lose the most climbing against the DEM (gainDem - gainRoad), with their road classes */
export function worstSegments(rows: readonly ElevRow[], len = 200, n = 10): Array<{ from: number; lost: number; road: number; dem: number; gpx: number; gradeRoad: number; gradeDem: number; cls: string }> {
  if (!rows.length) return []
  const out: Array<{ from: number; lost: number; road: number; dem: number; gpx: number; gradeRoad: number; gradeDem: number; cls: string }> = []
  for (let a = Math.floor(rows[0][0] / len) * len; a < rows[rows.length - 1][0]; a += len) {
    const e = elevSums(rows, a, a + len)
    if (e.m < len * 0.6) continue
    const cls = new Map<string, number>()
    for (const r of rows) if (r[0] >= a && r[0] < a + len) cls.set(r[5] || '-', (cls.get(r[5] || '-') ?? 0) + 1)
    out.push({ from: a, lost: e.gainDem - e.gainRoad, road: e.gainRoad, dem: e.gainDem, gpx: e.gainGpx, gradeRoad: e.gradeRoad, gradeDem: e.gradeDem, cls: [...cls.entries()].sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}:${v}`).join(',') })
  }
  return out.sort((x, y) => Math.abs(y.lost) - Math.abs(x.lost)).slice(0, n)
}
