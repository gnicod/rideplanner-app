"""Build a versioned RidePlanner regional archive off-server. See README.md."""
import argparse
import base64
import gzip
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile

import osmium
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import write
from shapely import box, Polygon, prepare

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
spec = importlib.util.spec_from_file_location("world_convert", ROOT / "poi-import/world-convert.py")
osm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(osm)
N = 8192


def xy(lon, lat):
    return ((lon + 180) * N / 360,
            (1 - math.asinh(math.tan(math.radians(max(-85.051128, min(85.051128, lat))))) / math.pi) * N / 2)


def point(x, y):
    return x * 360 / N - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / N))))


def tile_box(x, y, step):
    return (*point(x, y + step), *point(x + step, y))


def polygon(path):
    # Osmosis .poly rings. Each exclusion applies to the preceding outer polygons.
    lines = iter(path.read_text().splitlines()[1:])
    area = Polygon()
    for name in lines:
        if name.strip() == "END":
            break
        coords = []
        for line in lines:
            if line.strip() == "END":
                break
            coords.append(tuple(map(float, line.split())))
        ring = Polygon(coords).buffer(0)
        area = area.difference(ring) if name.strip().startswith("!") else area.union(ring)
    return area


def covered(bounds, poly):
    west, south, east, north = bounds
    if not (-180 <= west < east <= 180 and -85.051129 <= south < north <= 85.051129):
        raise ValueError("Invalid bounds. Split regions at the antimeridian.")
    area = box(*bounds)
    if poly:
        area = area.intersection(polygon(poly))
    prepare(area)
    left, top = xy(west, north)
    right, bottom = xy(east, south)
    for step in (8, 1):
        for x in range(math.floor(left / step) * step, math.ceil(right), step):
            for y in range(math.floor(top / step) * step, math.ceil(bottom), step):
                if area.covers(box(*tile_box(x, y, step))):
                    yield (10 if step == 8 else 13, x // step, y // step)


def touched(points):
    """Include every tile a segment crosses, even if it has no node in the tile."""
    cells = set()

    def add(x, y):
        cells.add(math.floor(y) * N + math.floor(x) % N)

    a = b = None
    for _, lon, lat in points:
        x, y = xy(lon, lat)
        add(x, y)
        if a is not None:
            if abs(x - a) > N / 2:
                a += N if x > a else -N
            for j in range(math.floor(min(a, x)) + 1, math.floor(max(a, x)) + 1):
                row = b + (j - a) / (x - a) * (y - b)
                add(j - 1, row)
                add(j, row)
            for j in range(math.floor(min(b, y)) + 1, math.floor(max(b, y)) + 1):
                col = a + (j - b) / (y - b) * (x - a)
                add(col, j - 1)
                add(col, j)
        a, b = x, y
    return cells


def collect(source, db, tiles, tmp):
    # Each complete object lives in one tile. A reference never crosses an archive boundary.
    near = {y * N + x for z, x, y in tiles if z == 13}
    far = {y * N + x for z, x, y in tiles if z == 10}
    db.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        CREATE TABLE items (z INTEGER, tile INTEGER, data TEXT);
        CREATE INDEX by_tile ON items(z, tile);
    """)

    def put(z, tile, obj):
        db.execute("INSERT INTO items VALUES(?,?,?)", (z, tile, json.dumps(obj, separators=(',', ':'), ensure_ascii=False)))

    keys = sorted({"highway"} | {e["k"] for e in osm.CONFIG["near"] + osm.CONFIG["far"]})
    stream = (osmium.FileProcessor(str(source), osmium.osm.NODE | osmium.osm.WAY)
              .with_locations("sparse_file_array," + str(tmp / "locations"))
              .with_filter(osmium.filter.KeyFilter(*keys)))
    counts = dict(roads=0, extras=0, crossings=0)
    for item in stream:
        kind = 'n' if item.is_node() else 'w'
        tags = dict(item.tags)
        road = kind == 'w' and osm.road_ok(tags)
        cross = kind == 'n' and osm.crossing_ok(tags)
        extra = osm.matches(tags, osm.NEAR[kind]) or osm.matches(tags, osm.FAR[kind])
        if not (road or cross or extra):
            continue
        if kind == 'n':
            pts = [(item.id, item.location.lon, item.location.lat)]
        else:
            pts = [(n.ref, n.lon, n.lat) for n in item.nodes]
            if len(pts) < 2:
                continue
        match = touched(pts) & near
        if not match:
            continue
        home = min(match)
        if road:
            put(13, home, ['r', item.id, osm.pick(tags, osm.ROAD_TAGS), pts])
            counts["roads"] += 1
        if cross:
            put(13, home, ['c', item.id, osm.pick(tags, osm.CROSSING_TAGS), pts])
            counts["crossings"] += 1
        if extra:
            obj = [kind, item.id, osm.pick(tags, osm.EXTRA_TAGS), pts]
            put(13, home, obj)
            counts["extras"] += 1
            if (tags.get('power') == 'tower' or tags.get('generator:source') == 'wind' or
                    tags.get('man_made') in ('tower', 'mast', 'water_tower', 'lighthouse') or 'aerialway' in tags):
                for tile in {(k // N // 8) * N + (k % N // 8) for k in match} & far:
                    put(10, tile, obj)
        for key in match - {home}:
            if road:
                put(13, key, ['R', home, item.id])
            if extra:
                put(13, key, ['D', home, 2 * item.id + (kind == 'w')])
    db.commit()
    if not counts['roads']:
        raise ValueError("No bikeable roads found. Check the coverage and extract.")
    return counts


def encoder(tmp):
    worker = tmp / 'encode.mjs'
    subprocess.run([ROOT / 'node_modules/.bin/esbuild', HERE / 'encode.ts', '--bundle', '--platform=node',
                    '--format=esm', '--outfile=' + str(worker)], check=True)
    return worker


def archive(out, groups, bounds, name, worker):
    with write(out) as writer, subprocess.Popen(['node', worker], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
        try:
            for (z, x, y), rows in groups:
                step = 8 if z == 10 else 1
                header = [z, x, y, tile_box(x * step, y * step, step)]
                line = b'[' + json.dumps(header).encode() + b',[' + b','.join(rows) + b']]\n'
                proc.stdin.write(line)
                proc.stdin.flush()
                encoded = proc.stdout.readline()
                if not encoded:
                    raise RuntimeError(f"Tile encoder failed for {z}/{x}/{y}")
                data = base64.b64decode(encoded.strip(), validate=True)
                writer.write_tile(zxy_to_tileid(z, x, y), gzip.compress(data, compresslevel=6, mtime=0))
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError("Encoder failed")
        finally:
            if proc.poll() is None:
                proc.kill()
        west, south, east, north = bounds
        writer.finalize(dict(tile_type=TileType.UNKNOWN, tile_compression=Compression.GZIP,
                             min_lon_e7=round(west * 1e7), max_lon_e7=round(east * 1e7),
                             min_lat_e7=round(south * 1e7), max_lat_e7=round(north * 1e7)),
                        dict(name=name, encoding='ride-world-v1',
                             attribution='© OpenStreetMap contributors (ODbL) https://www.openstreetmap.org/copyright'))


def build(args):
    if not re.fullmatch('[a-z0-9][a-z0-9-]{0,62}', args.id):
        raise ValueError("Invalid region id")
    tiles = list(covered(args.bounds, args.poly))
    if not tiles:
        raise ValueError("No fully covered z13 tiles")
    args.out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.out) as temp:
        tmp = Path(temp)
        tempfile.tempdir = str(tmp.resolve())
        db = sqlite3.connect(tmp / 'features.sqlite')
        try:
            counts = collect(args.source, db, tiles, tmp.resolve())
            path = tmp / 'pack.pmtiles'
            def groups():
                for z, x, y in sorted(tiles, key=lambda tile: zxy_to_tileid(*tile)):
                    rows = db.execute('SELECT data FROM items WHERE z=? AND tile=? ORDER BY rowid', (z, y * N + x))
                    yield (z, x, y), (row[0].encode() for row in rows)
            archive(path, groups(), args.bounds, args.name, encoder(tmp))
        finally:
            db.close()
        entry = describe(path, args.id, args.name, args.bounds)
        publish(args.out, tmp, [(path, entry)], args.budget_mib)
        print(entry['file'], entry['bytes'], 'bytes', len(tiles), 'tiles', counts)


def describe(path, region_id, name, bounds):
    with path.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    filename = f'{region_id}-{digest[:16]}.pmtiles'
    entry = dict(id=region_id, name=name, bounds=bounds, file=filename, bytes=path.stat().st_size, sha256=digest)
    return entry


def publish(out, tmp, packs, budget_mib):
    manifest = out / 'manifest.json'
    catalog = json.loads(manifest.read_text()) if manifest.exists() else {'version': 1, 'regions': []}
    if catalog['version'] != 1:
        raise ValueError('Unknown manifest version')
    entries = [e for _, e in packs]
    ids = {e['id'] for e in entries}
    regions = [r for r in catalog['regions'] if r['id'] not in ids] + entries
    catalog['regions'] = sorted(regions, key=lambda r: r['id'])
    if sum(r['bytes'] for r in regions) > budget_mib * 1024**2:
        raise ValueError("Active regional packs exceed the storage budget")
    (tmp / 'manifest.json').write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + '\n')
    for path, entry in packs:
        os.replace(path, out / entry['file'])
    os.replace(tmp / 'manifest.json', manifest)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Complete regional .osm.pbf with node locations')
    parser.add_argument('--id', required=True)
    parser.add_argument('--name', required=True)
    parser.add_argument('--bounds', type=float, nargs=4, required=True, metavar=('WEST', 'SOUTH', 'EAST', 'NORTH'))
    parser.add_argument('--poly', type=Path, help='Limit coverage to complete tiles inside this Geofabrik .poly')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--budget-mib', type=int, default=5120)
    build(parser.parse_args())
