"""Fill missing complete Stelvio tiles from a buffered, cross-border OSM extract."""
import argparse
import hashlib
import heapq
import sqlite3
import json
from pathlib import Path
import tempfile

from pmtiles.reader import MmapSource, Reader, all_tiles
from pmtiles.tile import zxy_to_tileid
from pmtiles.writer import write

import build

REGION = 'it-nord-ovest'
# Inside the buffered source box, including both sides of the Swiss border.
BOUNDS = (10.35, 46.512, 10.52, 46.604)
TARGET = {(13, x, y) for x in range(4332, 4335) for y in (2895, 2896)}


def repair(source, out):
    catalog = json.loads((out / 'manifest.json').read_text())
    entry = next(r for r in catalog['regions'] if r['id'] == REGION)
    with (out / entry['file']).open('rb') as original, tempfile.TemporaryDirectory(dir=out) as work:
        if hashlib.file_digest(original, 'sha256').hexdigest() != entry['sha256']:
            raise ValueError('Northwest Italy archive checksum mismatch')
        old = MmapSource(original)
        reader = Reader(old)
        missing = {t for t in TARGET if reader.get(*t) is None}
        if not missing:
            print('Stelvio already covered')
            return
        # Encode the missing group independently so references cannot point
        # at a home tile whose original payload must be preserved.
        tmp = Path(work)
        db = sqlite3.connect(':memory:')
        try:
            print(build.collect(source, db, missing, tmp.resolve()))
            if (13, 4334, 2896) in missing:
                key = 2896 * build.N + 4334
                if not db.execute("SELECT 1 FROM items WHERE tile=? AND data LIKE '%SS38%'", (key,)).fetchone():
                    raise ValueError('Missing SS38 on the upper Stelvio climb')

            def groups():
                for tile in sorted(missing, key=lambda t: zxy_to_tileid(*t)):
                    _, x, y = tile
                    rows = db.execute('SELECT data FROM items WHERE z=13 AND tile=? ORDER BY rowid',
                                      (y * build.N + x,))
                    yield tile, (row[0].encode() for row in rows)
            build.archive(tmp / 'new.pmtiles', groups(), BOUNDS, REGION, build.encoder(tmp))
        finally:
            db.close()
        result = tmp / 'result.pmtiles'
        with (tmp / 'new.pmtiles').open('rb') as f, write(result) as writer:
            extra = dict(all_tiles(MmapSource(f)))
            if extra.keys() != missing:
                raise ValueError('Unexpected supplemental coverage')
            for tile, data in heapq.merge(all_tiles(old), sorted(extra.items(), key=order), key=order):
                writer.write_tile(zxy_to_tileid(*tile), data)
            writer.finalize(reader.header(), reader.metadata())
        # Walk once. Reader.get would reparse the directory for every tile.
        with result.open('rb') as f:
            expected = heapq.merge(all_tiles(old), sorted(extra.items(), key=order), key=order)
            for original_item, written_item in zip(expected, all_tiles(MmapSource(f)), strict=True):
                if original_item != written_item:
                    raise ValueError(f'Payload changed at {original_item[0]}')
        updated = build.describe(result, REGION, entry['name'], entry['bounds'])
        build.publish(out, tmp, [(result, updated)], 2048)
        print(updated['file'], sorted(missing))


def order(item):
    return zxy_to_tileid(*item[0])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    repair(args.source, args.out)
