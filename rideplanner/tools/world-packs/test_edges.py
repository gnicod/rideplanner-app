"""Small offline regression cases for the regional gap audit."""
import gzip
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

import shapely as sh
from pmtiles.reader import MmapSource, all_tiles

import build
import edges


class EdgeTest(unittest.TestCase):
    def test_invalid_archive_paths_and_duplicate_regions_are_rejected(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            with self.assertRaisesRegex(ValueError, 'local archive'):
                edges.checked_file(root, {'file': '../test.pmtiles'})
            (root / 'manifest.json').write_text(json.dumps({'regions': [{'id': 'a'}] * 2}))
            with self.assertRaisesRegex(ValueError, 'Duplicate region'):
                edges.catalog(root)

    def test_partial_cell_has_a_landmark_parent_and_requires_both_sides(self):
        west, south, east, north = build.tile_box(4096, 4095, 1)
        mid = (west + east) / 2
        left = sh.box(west, south, mid, north)
        right = sh.box(mid, south, east, north)
        cells = set(edges.intersecting(sh.box(mid, .01, east-.001, .02)))
        self.assertEqual(cells, {(13, 4096, 4095), (10, 512, 511)})
        with self.assertRaisesRegex(ValueError, 'Additional source'):
            edges.ensure_covered(cells, [left], right)
        edges.ensure_covered(cells, [left, right], right)

    def test_merge_is_additive_and_empty_tiles_are_real_payloads(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            old, new = (13, 4096, 4095), (13, 4097, 4095)
            bounds = list(build.tile_box(4096, 4095, 1))
            path = root / 'original.pmtiles'
            worker = build.encoder(root)
            build.archive(path, [(old, [])], bounds, 'test', worker)
            entry = build.describe(path, 'test', 'test', bounds)
            path.rename(root / entry['file'])
            catalog = root / 'manifest.json'
            catalog.write_text(json.dumps({'version': 1, 'regions': [entry]}))
            self.assertRaises(ValueError, edges.publish, root, root, {'test': [new]}, ['missing'])
            self.assertEqual(edges.catalog(root)['test'], entry)
            folder = root / 'raw' / 'complete'
            folder.mkdir(parents=True)
            (folder / 'done').touch()
            edges.publish(root, root, {'test': [new]}, ['complete'])
            updated = edges.catalog(root)['test']
            self.assertGreater(updated['bounds'][2], bounds[2])
            with edges.checked_file(root, updated).open('rb') as f:
                contents = dict(all_tiles(MmapSource(f)))
            self.assertEqual(set(contents), {old, new})
            self.assertTrue(contents[new])
            self.assertTrue((root / entry['file']).exists())

    def test_shared_id_deduplication_preserves_kind_and_tile(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            (root / 'done').touch()
            with gzip.open(root / '1.gz', 'wb') as f:
                for key, kind in [(1, 'n'), (1, 'w'), (1, 'r'), (2, 'r')]:
                    f.write(f'{key} ["{kind}",12,{{}},[]]\n'.encode())
            db = sqlite3.connect(':memory:')
            self.addCleanup(db.close)
            edges.index_rows(db, [root, root])
            self.assertEqual(db.execute('SELECT count(*) FROM features').fetchone()[0], 4)


if __name__ == '__main__':
    unittest.main()
