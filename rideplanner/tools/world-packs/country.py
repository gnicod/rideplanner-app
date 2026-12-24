"""Build independent regional World v2 packs from a complete, sorted Geofabrik snapshot."""
import argparse
import gzip
import json
import os
from pathlib import Path
import subprocess
import tempfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import build as base
from build import HERE, N, osm, zxy_to_tileid


def selectors():
    """Compile the same OSM selectors as the small-extract builder."""
    def test(k, values):
        tag = 't[' + json.dumps(k) + ']'
        if values is None:
            return tag
        return 'oneOf(' + tag + ', {' + ','.join(map(json.dumps, sorted(values))) + '})'

    def predicate(name, rows):
        clauses = []
        for key, values, more in rows:
            tests = [test(key, values)]
            tests.extend(test(k, None if v is True else [v]) for k, v in more.items())
            clauses.append('(' + ' && '.join(tests) + ')')
        return 'bool ' + name + '(const Tags& t) { return ' + ' || '.join(clauses) + '; }'

    lines = [predicate('highway', [('highway', osm.HIGHWAYS, {})]),
             predicate('marked', [('crossing', osm.CROSSING_KINDS, {})]),
             predicate('nodeExtra', osm.NEAR['n'] + osm.FAR['n']),
             predicate('wayExtra', osm.NEAR['w'] + osm.FAR['w'])]
    for name, keys in [('roadTags', osm.ROAD_TAGS), ('crossingTags', osm.CROSSING_TAGS), ('extraTags', osm.EXTRA_TAGS)]:
        lines.append('initializer_list<const char*> ' + name + ' = {' + ','.join(map(json.dumps, keys)) + '};')
    return '\n'.join(lines) + '\n'


def compile_collector(tmp):
    (tmp / 'selectors.hpp').write_text(selectors())
    subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++17', '-O3', '-I', tmp, HERE / 'collect.cpp',
                    '-o', tmp / 'collect', '-pthread', '-lz'], check=True)


def region(country, lon, lat):
    # Split on z10 parent centres so a landmark and its detail tile travel together.
    if country == 'france':
        if lat < 43.4 and lon > 8.3:
            return 'fr-corse', 'France · Corse'
        side = 'ouest' if lon < 2.5 else 'est'
        zone = 'nord' if lat >= 46.7 else 'sud'
        return f'fr-{zone}-{side}', f'France · {zone.capitalize()}-{side.capitalize()}'
    if country == 'spain':
        if lon > 0.9 and lat < 40.55:
            return 'es-baleares', 'España · Baleares'
        side = 'oeste' if lon < -3.5 else 'este'
        zone = 'norte' if lat >= 40.3 else 'sur'
        label = ('Nor' if zone == 'norte' else 'Sur') + side
        return f'es-{zone}-{side}', f'España · {label}'
    if country == 'italy':
        if lat < 41.45 and lon < 10:
            return 'it-sardegna', 'Italia · Sardegna'
        if lat < 38.35 and lon < 15.7:
            return 'it-sicilia', 'Italia · Sicilia'
        if lat > 44.1:
            return ('it-nord-ovest', 'Italia · Nord-Ovest') if lon < 10.4 else ('it-nord-est', 'Italia · Nord-Est')
        return ('it-centro', 'Italia · Centro') if lat > 41.35 else ('it-sud', 'Italia · Sud')
    if country == 'canary-islands':
        return 'es-canarias', 'España · Canarias'
    return 'fr-' + country, 'France · ' + ('La Réunion' if country == 'reunion' else country.capitalize())


def address(tile):
    z, x, y = tile
    key = y * N + x
    return key if z == 13 else -1 - key


def partition(country, poly, tmp):
    groups = defaultdict(list)
    for z, x, y in base.covered(base.polygon(poly).bounds, poly):
        a, b = (x, y) if z == 10 else (x // 8, y // 8)
        groups[region(country, *base.point(a * 8 + 4, b * 8 + 4))].append((z, x, y))
    if not groups:
        raise ValueError('No complete tiles')
    parts = {}
    bucket = 0
    with (tmp / 'tiles').open('w') as f:
        for i, (name, tiles) in enumerate(groups.items()):
            ordered = sorted(tiles, key=lambda tile: zxy_to_tileid(*tile))
            parts[name] = {}
            for start in range(0, len(tiles), 480):
                chunk = ordered[start:start+480]
                parts[name][bucket] = chunk
                for tile in chunk:
                    print(address(tile), i, bucket, file=f)
                bucket += 1
    print({name[0]: len(tiles) for name, tiles in groups.items()}, flush=True)
    return parts


def groups(tmp, parts):
    for bucket, tiles in parts.items():
        rows = defaultdict(list)
        path = tmp / f'{bucket}.gz'
        if path.exists():
            with gzip.open(path) as f:
                for line in f:
                    key, item = line.split(b' ', 1)
                    rows[int(key)].append(item[:-1])
        for tile in tiles:
            yield tile, rows.pop(address(tile), ())
        if rows:
            raise ValueError('Unexpected tile in bucket')


def encode(tmp, parts, jobs, out, budget):
    worker = base.encoder(tmp)
    tempfile.tempdir = str(tmp.resolve())

    def pack(item):
        (region_id, name), buckets = item
        points = [(x, y) for tiles in buckets.values() for z, x, y in tiles if z == 13]
        left, top = map(min, zip(*points))
        right, bottom = map(max, zip(*points))
        # Round outwards to absorb differences between Python and JS Mercator math.
        west, south = base.point(left, bottom + 1)
        east, north = base.point(right + 1, top)
        bounds = [west - 1e-8, south - 1e-8, east + 1e-8, north + 1e-8]
        path = tmp / (region_id + '.pmtiles')
        base.archive(path, groups(tmp, buckets), bounds, name, worker)
        entry = base.describe(path, region_id, name, bounds)
        print(entry['file'], entry['bytes'], 'bytes', len(points), 'detail tiles', flush=True)
        return path, entry

    with ThreadPoolExecutor(max_workers=jobs) as pool:
        packs = list(pool.map(pack, parts.items()))
    base.publish(out, tmp, packs, budget)


COUNTRIES = ['france', 'guadeloupe', 'martinique', 'guyane', 'mayotte', 'reunion', 'spain', 'canary-islands', 'italy']


def download(country, tmp):
    if country == 'canary-islands':
        path = 'africa/canary-islands'
    elif country in ('italy', 'france', 'spain'):
        path = 'europe/' + country
    else:
        path = 'europe/france/' + country
    for target, suffix in [('.poly', '.poly'), ('.osm.pbf', '-latest.osm.pbf')]:
        url = 'https://download.geofabrik.de/' + path + suffix
        subprocess.run(['curl', '-fsSL', '--retry', '4', url, '-o', tmp / (country + target)], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('countries', choices=COUNTRIES, nargs='+')
    source_group = parser.add_mutually_exclusive_group(required=True)
    source_group.add_argument('--input', type=Path, help='Directory with NAME.osm.pbf and NAME.poly for each extract')
    source_group.add_argument('--download', action='store_true', help='Fetch each extract from Geofabrik in turn')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--jobs', type=int, default=2, help='Concurrent regional encoders')
    parser.add_argument('--budget-mib', type=int, default=5120)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.out) as temp:
        binary = Path(temp).resolve()
        compile_collector(binary)
        for country in args.countries:
            with tempfile.TemporaryDirectory(dir=binary) as staging:
                tmp = Path(staging)
                if args.download:
                    download(country, tmp)
                inputs = args.input or tmp
                parts = partition(country, inputs / (country + '.poly'), tmp)
                source = (inputs / (country + '.osm.pbf')).resolve()
                with (tmp / 'tiles').open() as cells:
                    subprocess.run([binary / 'collect', source], cwd=tmp, stdin=cells, check=True)
                encode(tmp, parts, args.jobs, args.out, args.budget_mib)
