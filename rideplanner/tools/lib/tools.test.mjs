import { describe, expect, it } from 'vitest'
import { expand, parseArgs, parseShotList, shotId, shotListFromFlags } from './shot-list.mjs'
import { tileCacheKey, guessType } from './tile-cache.mjs'
import { formatSummary, pixelDiff, rankDiffs } from './diff.mjs'
import { compareHtml, sheetHtml } from './sheet.mjs'

describe('shot list', () => {
  it('fills the review defaults and names each shot', () => {
    const [r] = parseShotList({ routes: [{ source: 'sample' }], shots: [{ km: 3 }] })
    expect(r.name).toBe('alpe')
    expect(r.device).toBe('desktop')
    expect(r.shots).toEqual([{ km: 3, cams: ['chase', 'drone'], light: 'midday', season: 'summer', q: 'full', life: true, ui: false, id: 'alpe-km3-midday-summer-full' }])
  })

  it('lets defaults, route defaults and the shot override in that order', () => {
    const [r] = parseShotList({ routes: [{ gpx: '/x/brittany.gpx', defaults: { season: 'winter' } }], defaults: { light: 'dusk', season: 'spring' }, shots: [{ km: 1, cam: 'drone' }, { km: 2, light: 'dawn', life: false }] })
    expect(r.name).toBe('brittany')
    expect(r.source).toBe('gpx')
    expect(r.shots.map((s) => [s.light, s.season, s.cams.join('+'), s.life])).toEqual([['dusk', 'winter', 'drone', true], ['dawn', 'winter', 'chase+drone', false]])
    expect(r.shots[1].id).toBe('brittany-km2-dawn-winter-full-nolife')
  })

  it('expands list fields into every combination, but keeps cam a list', () => {
    expect(expand({ km: [1, 2], light: ['dawn', 'dusk'], cam: ['chase', 'drone'] })).toHaveLength(4)
    const [r] = parseShotList({ routes: [{ source: 'fixture' }], shots: [{ km: [1, 2], season: ['spring', 'winter'] }] })
    expect(r.shots.map((s) => s.id)).toEqual(['fixture-km1-midday-spring-full', 'fixture-km1-midday-winter-full', 'fixture-km2-midday-spring-full', 'fixture-km2-midday-winter-full'])
  })

  it('a route\'s own shots replace the top-level ones; twin shots get a suffix', () => {
    const lists = parseShotList({ routes: [{ source: 'sample' }, { share: 'abc', shots: [{ km: 5 }, { km: 5 }] }], shots: [{ km: 1 }] })
    expect(lists[0].shots).toHaveLength(1)
    expect(lists[1].name).toBe('share-abc')
    expect(lists[1].shots.map((s) => s.id)).toEqual(['share-abc-km5-midday-summer-full', 'share-abc-km5-midday-summer-full-2'])
  })

  it('rejects what the dev hook would not understand', () => {
    expect(() => parseShotList({ routes: [{ source: 'sample' }], shots: [{ km: -1 }] })).toThrow(/km/)
    expect(() => parseShotList({ routes: [{ source: 'sample' }], shots: [{ km: 1, cam: 'orbit' }] })).toThrow(/cam/)
    expect(() => parseShotList({ routes: [{ source: 'sample' }], shots: [{ km: 1, light: 'noon' }] })).toThrow(/light/)
    expect(() => parseShotList({ routes: [{ source: 'sample' }], shots: [{ km: 1, q: 'ultra' }] })).toThrow(/q must/)
    expect(() => parseShotList({ routes: [{ source: 'mars' }], shots: [{ km: 1 }] })).toThrow(/gpx, share/)
    expect(() => parseShotList({ routes: [{ source: 'sample' }, { source: 'sample' }], shots: [{ km: 1 }] })).toThrow(/twice/)
    expect(() => parseShotList({ routes: [] })).toThrow(/no routes/)
  })

  it('builds the same list from CLI flags', () => {
    const { flags, rest } = parseArgs(['list.json', '--route', 'sample,share:7bfd,a.gpx', '--km=1,4', '--cam', 'drone', '--life', '0', '--ui'])
    expect(rest).toEqual(['list.json'])
    const lists = parseShotList(shotListFromFlags(flags))
    expect(lists.map((l) => l.source)).toEqual(['sample', 'share', 'gpx'])
    expect(lists[0].shots.map((s) => [s.km, s.cams.join(), s.life, s.ui])).toEqual([[1, 'drone', false, true], [4, 'drone', false, true]])
    expect(() => shotListFromFlags({ route: 'nowhere' })).toThrow(/--route/)
  })

  it('shot ids are file-name safe', () => {
    expect(shotId('Col du Galibier', { km: 1.5, light: 'dusk', season: 'auto', q: 'light', life: true, ui: true })).toBe('col-du-galibier-km1.5-dusk-auto-light-ui')
  })
})

describe('tile cache key', () => {
  it('keeps Terrarium and OpenFreeMap paths, one file per URL', () => {
    expect(tileCacheKey('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4250/2950.png')).toBe('s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4250/2950.png.bin')
    expect(tileCacheKey('https://tiles.openfreemap.org/planet/20250924_001001_pt/14/8500/5900.pbf')).toBe('tiles.openfreemap.org/planet/20250924_001001_pt/14/8500/5900.pbf.bin')
  })

  it('never makes a file where a directory must go (the TileJSON vs its tiles)', () => {
    const tilejson = tileCacheKey('https://tiles.openfreemap.org/planet')
    const tile = tileCacheKey('https://tiles.openfreemap.org/planet/v1/14/1/2.pbf')
    expect(tilejson).toBe('tiles.openfreemap.org/planet.bin')
    expect(tile?.startsWith(tilejson ?? '')).toBe(false)
  })

  it('hashes a query string and sanitises odd characters', () => {
    const a = tileCacheKey('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf?v=1')
    const b = tileCacheKey('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf?v=2')
    expect(a).toMatch(/^tiles\.openfreemap\.org\/fonts\/Noto_Sans_Regular\/0-255\.pbf~[0-9a-f]{10}\.bin$/)
    expect(a).not.toBe(b)
    expect(tileCacheKey('https://tiles.openfreemap.org/../../etc/passwd')).not.toContain('..')
  })

  it('leaves other hosts and other buckets alone', () => {
    expect(tileCacheKey('https://api.open-meteo.com/v1/forecast')).toBeNull()
    expect(tileCacheKey('https://s3.amazonaws.com/other-bucket/x.png')).toBeNull()
    expect(tileCacheKey('http://tiles.openfreemap.org/planet')).toBeNull()
    expect(tileCacheKey('not a url')).toBeNull()
  })

  it('guesses the content type from the extension', () => {
    expect(guessType('https://x/1/2/3.png')).toBe('image/png')
    expect(guessType('https://x/1/2/3.pbf')).toBe('application/x-protobuf')
    expect(guessType('https://tiles.openfreemap.org/planet')).toBe('application/json')
  })
})

describe('pixel diff', () => {
  const img = (...px) => new Uint8ClampedArray(px.flat())

  it('counts pixels whose largest channel change passes the threshold', () => {
    const a = img([0, 0, 0, 255], [100, 100, 100, 255], [10, 10, 10, 255], [200, 0, 0, 255])
    const b = img([0, 0, 0, 255], [100, 130, 100, 255], [20, 10, 10, 255], [0, 0, 0, 255])
    const d = pixelDiff(a, b, 24)
    expect(d.changed).toBe(2)
    expect(d.total).toBe(4)
    expect(d.pct).toBe(50)
    expect(d.maxDelta).toBe(200)
    expect(d.meanDelta).toBe((0 + 30 + 10 + 200) / 4)
  })

  it('ignores alpha and paints the heat mask', () => {
    const a = img([5, 5, 5, 0], [0, 0, 0, 255])
    const b = img([5, 5, 5, 255], [255, 255, 255, 255])
    const mask = new Uint8ClampedArray(8)
    const d = pixelDiff(a, b, 24, mask)
    expect(d.changed).toBe(1)
    expect([...mask.slice(4, 8)]).toEqual([230, 20, 120, 255])
    expect(mask[3]).toBe(255)
    expect(mask[0]).toBe(mask[1])
  })

  it('refuses images of different sizes, and two empty images are equal', () => {
    expect(() => pixelDiff(new Uint8ClampedArray(4), new Uint8ClampedArray(8), 0)).toThrow(/size/)
    expect(pixelDiff([], [], 0).pct).toBe(0)
  })

  it('stays self-contained so the sheet page can run it from its source', () => {
    const again = new Function(`${pixelDiff.toString()}; return pixelDiff`)()
    expect(again(img([0, 0, 0, 255]), img([99, 0, 0, 255]), 24).changed).toBe(1)
  })

  it('ranks biggest change first (missing counts as 100 %) and writes the summary', () => {
    const entries = [{ name: 'a', pct: 0.4 }, { name: 'b', pct: null, note: 'no baseline' }, { name: 'c', pct: 12.5 }]
    expect(rankDiffs(entries).map((e) => e.name)).toEqual(['b', 'c', 'a'])
    const txt = formatSummary(entries, { baseline: '/base', flagPct: 2 })
    expect(txt.split('\n').slice(0, 2)).toEqual(['baseline: /base', '3 viewpoints, 2 changed by 2% or more'])
    expect(txt).toContain('!    n/a  b  (no baseline)')
    expect(txt).toContain('!  12.50%  c')
    expect(txt).toContain('    0.40%  a')
  })
})

describe('sheet html', () => {
  it('escapes labels and lays the grid out', () => {
    const html = sheetHtml({ title: 'a<b', cols: 2, cellW: 300, cells: [{ src: 'data:x', label: 'km 1 & "2"' }, { src: null, label: 'gone' }] })
    expect(html).toContain('a&lt;b')
    expect(html).toContain('km 1 &amp; &quot;2&quot;')
    expect(html).toContain('repeat(2,300px)')
    expect(html).toContain('missing')
  })

  it('flags big changes in the compare rows', () => {
    const html = compareHtml({ title: 't', cellW: 200, rows: [{ name: 'x', before: 'data:a', after: 'data:b', heat: null, label: '9 %', flag: true }] })
    expect(html).toContain('class="flag"')
    expect(html).toContain('no diff')
  })
})

describe('crossings proxy', () => {
  it('decodes the polyline the 3D world sends', async () => {
    const { decodePolyline } = await import('./tile-cache.mjs')
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]])
  })
})
