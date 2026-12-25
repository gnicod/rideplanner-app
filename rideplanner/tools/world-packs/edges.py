"""Audit country packs and fill missing tiles from complete overlapping extracts."""
import argparse
import gzip
import hashlib
import heapq
import json
import sqlite3
import subprocess
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import shapely as sh
from pmtiles.reader import MmapSource, Reader, all_tiles
from pmtiles.writer import write

import build
import country


def intersecting(area):
    """Include partially covered cells. Never use these as a single extract's coverage."""
    w, s, e, n = area.bounds
    left, top = build.xy(w, n)
    right, bottom = build.xy(e, s)
    sh.prepare(area)
    for z, step in [(13, 1), (10, 8)]:
        x, y = np.mgrid[int(left/step):int(right/step)+1, int(top/step):int(bottom/step)+1].reshape(2, -1)

        def lat(v):
            return np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * v * step / build.N))))

        boxes = sh.box(x * step * 360 / build.N - 180, lat(y+1),
                       (x+1) * step * 360 / build.N - 180, lat(y))
        mask = sh.intersects(area, boxes)
        for i, j in zip(x[mask], y[mask]):
            yield z, int(i), int(j)


def catalog(root):
    entries = json.loads((root / 'manifest.json').read_text())['regions']
    regions = {entry['id']: entry for entry in entries}
    if len(regions) != len(entries):
        raise ValueError('Duplicate region in pack catalog')
    return regions


def checked_file(root, entry):
    if Path(entry['file']).name != entry['file'] or not entry['file'].endswith('.pmtiles'):
        raise ValueError('Expected a local archive filename')
    path = root / entry['file']
    with path.open('rb') as f:
        if path.stat().st_size != entry['bytes'] or hashlib.file_digest(f, 'sha256').hexdigest() != entry['sha256']:
            raise ValueError(f'Corrupt archive {path}')
    return path


def audit(root, polygons, admin):
    # An independent outline catches small strips of land beyond extract bounds.
    import shapefile
    extra = defaultdict(list)
    for record in shapefile.Reader(str(admin)).iterShapeRecords():
        name = record.record['ADMIN'].lower()
        if name in ('france', 'spain', 'italy'):
            extra[name].append(sh.make_valid(sh.geometry.shape(record.shape.__geo_interface__)))
    expected = defaultdict(set)
    zones = {c: build.polygon(polygons / (c + '.poly')) for c in country.COUNTRIES}
    outlines = defaultdict(list)
    for nation, regions in [('france', ['france', 'guadeloupe', 'martinique', 'mayotte', 'reunion', 'guyane']),
                            ('spain', ['spain', 'canary-islands']), ('italy', ['italy'])]:
        if not extra[nation]:
            raise ValueError(f'Missing administrative outline for {nation}')
        for part in sh.get_parts(sh.union_all(extra[nation])):
            if part.area:
                probe = part.representative_point()
                nearest = min(regions, key=lambda rid: zones[rid].distance(probe))
                outlines[nearest].append(part)
    for c, area in zones.items():
        targets = set(intersecting(area))
        for part in outlines[c]:
            targets.update(intersecting(part))
        for z, x, y in targets:
            a, b = (x, y) if z == 10 else (x // 8, y // 8)
            lon, lat = build.point(a * 8 + 4, b * 8 + 4)
            region = country.region(c, lon, lat)[0]
            expected[region].add((z, x, y))
    missing = {}
    entries = catalog(root)
    if expected.keys() != entries.keys():
        raise ValueError(f'Unexpected regional coverage: {expected.keys() ^ entries.keys()}')
    for rid, wanted in expected.items():
        with checked_file(root, entries[rid]).open('rb') as f:
            have = {tile for tile, _ in all_tiles(MmapSource(f))}
        missing[rid] = sorted(wanted - have)
        print(rid, len(have), 'present, missing by zoom', dict(Counter(t[0] for t in missing[rid])))
    return missing


def addresses(missing):
    # Assign each tile its own region so supplemental data never references
    # a feature stored in another tile or in a neighbour's archive.
    tiles = sorted({tuple(t) for rows in missing.values() for t in rows})
    return ''.join(f'{country.address(t)} {i} {i // 64}\n' for i, t in enumerate(tiles))


def collect(work, source, name):
    out = work / 'raw' / name
    out.mkdir(parents=True, exist_ok=False)
    with (work / 'cells').open() as cells:
        subprocess.run([(work / 'collect').resolve(), source.resolve()], cwd=out, stdin=cells, check=True)
    (out / 'done').touch()


def index_rows(db, folders):
    # Different extracts can contain the same OSM object. Keep nodes and ways
    # separate, as well as a way's independent road and detail records.
    db.execute('CREATE TABLE features (tile INTEGER, kind TEXT, id INTEGER, data BLOB, PRIMARY KEY(tile,kind,id)) WITHOUT ROWID')
    for folder in folders:
        if not (folder / 'done').exists():
            raise ValueError(f'Incomplete collection in {folder}')
        for bucket in sorted(folder.glob('*.gz')):
            with gzip.open(bucket) as f:
                for line in f:
                    key, row = line.rstrip().split(b' ', 1)
                    kind, ident, _ = row[1:].split(b',', 2)
                    if kind not in (b'"n"', b'"w"', b'"c"', b'"r"'):
                        raise ValueError('Supplemental tiles must have no references')
                    db.execute('INSERT OR IGNORE INTO features VALUES (?,?,?,?)',
                               (int(key), kind.decode()[1], int(ident), row))
        db.commit()


def tile_order(pair):
    return build.zxy_to_tileid(*pair[0])


def extend(original, addition, result, bounds):
    with original.open('rb') as f, addition.open('rb') as g:
        old, new = MmapSource(f), MmapSource(g)
        reader = Reader(old)
        header = reader.header()
        for key, value in zip(('min_lon_e7', 'min_lat_e7', 'max_lon_e7', 'max_lat_e7'), bounds):
            header[key] = round(value * 1e7)

        def merged():
            return heapq.merge(all_tiles(old), all_tiles(new), key=tile_order)

        with write(result) as writer:
            previous = -1
            for tile, data in merged():
                key = build.zxy_to_tileid(*tile)
                if key <= previous:
                    raise ValueError(f'Duplicate or unordered tile {tile}')
                writer.write_tile(key, data)
                previous = key
            writer.finalize(header, reader.metadata())
        with result.open('rb') as written:
            for a, b in zip(merged(), all_tiles(MmapSource(written)), strict=True):
                if a != b:
                    raise ValueError(f'Payload changed at {a[0]}')


def publish(root, work, missing, sources):
    entries = catalog(root)
    with tempfile.TemporaryDirectory(dir=root) as staging:
        tmp = Path(staging)
        worker = build.encoder(tmp)
        updates = []
        db = sqlite3.connect(tmp / 'rows.sqlite')
        try:
            index_rows(db, [work / 'raw' / name for name in sources])
            for rid, tiles in missing.items():
                if not tiles:
                    continue
                entry = entries[rid]
                original = checked_file(root, entry)
                west, south, east, north = entry['bounds']
                for z, x, y in tiles:
                    step = 8 if z == 10 else 1
                    w, s, e, n = build.tile_box(x * step, y * step, step)
                    west, south = min(west, w-1e-8), min(south, s-1e-8)
                    east, north = max(east, e+1e-8), max(north, n+1e-8)
                bounds = [west, south, east, north]

                def rows():
                    for tile in sorted(tiles, key=lambda t: build.zxy_to_tileid(*t)):
                        records = db.execute('SELECT data FROM features WHERE tile=? ORDER BY kind,id',
                                             (country.address(tile),))
                        yield tile, (data for data, in records)

                addition = tmp / 'supplement.pmtiles'
                result = tmp / (rid + '.pmtiles')
                build.archive(addition, rows(), bounds, entry['name'], worker)
                extend(original, addition, result, bounds)
                updated = build.describe(result, rid, entry['name'], bounds)
                print(rid, len(tiles), 'added, bytes', updated['bytes'] - entry['bytes'], flush=True)
                updates.append((result, updated))
        finally:
            db.close()
        if updates:
            build.publish(root, tmp, updates, 5120)


def ensure_covered(tiles, areas, land):
    """Refuse to publish empty or partial roads where a land source is absent."""
    coverage = sh.union_all(areas)
    sh.prepare(coverage)
    sh.prepare(land)
    for z, x, y in tiles:
        step = 8 if z == 10 else 1
        bounds = sh.box(*build.tile_box(x * step, y * step, step))
        if coverage.covers(bounds):
            continue
        outside = bounds - coverage
        if land.intersects(outside) and land.intersection(outside).area > 0:
            raise ValueError(f'Additional source required for land in {z}/{x}/{y}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('packs', type=Path)
    parser.add_argument('polygons', type=Path)
    parser.add_argument('admin', type=Path)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--land', type=Path)
    parser.add_argument('--extracts', type=Path)
    args = parser.parse_args()
    missing = audit(args.packs, args.polygons, args.admin)
    if not any(missing.values()):
        print('All target tiles present')
        return
    if not args.apply:
        raise SystemExit('Missing tiles. Supply complete neighbouring extracts to repair.')
    if not args.land or not args.extracts:
        parser.error('--apply requires --land and --extracts')

    import shapefile
    land = sh.union_all([sh.make_valid(sh.geometry.shape(s.__geo_interface__))
                         for s in shapefile.Reader(str(args.land)).iterShapes()])
    areas = {p.stem: build.polygon(p) for p in args.polygons.glob('*.poly')}
    tiles = {t for targets in missing.values() for t in targets}
    ensure_covered(tiles, list(areas.values()), land)
    sources = {name: args.extracts / (name + '.osm.pbf') for name in sorted(areas)}
    for path in sources.values():
        if not path.is_file():
            raise FileNotFoundError(path)

    with tempfile.TemporaryDirectory(dir=args.packs) as tmp:
        work = Path(tmp)
        (work / 'cells').write_text(addresses(missing))
        country.compile_collector(work)
        for name, path in sources.items():
            collect(work, path, name)
        publish(args.packs, work, missing, sources)


if __name__ == '__main__':
    main()
