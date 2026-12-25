"""Network-free parity checks for the native country collector. Run with python3 -B."""
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest

import osmium
import build
import country


class CountryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.work = Path(cls.tmp.name)
        cls.pbf = cls.work / 'sample.osm.pbf'
        with osmium.SimpleWriter(str(cls.pbf)) as writer:
            for item in osmium.FileProcessor(str(build.HERE / 'fixtures/sample.osm')):
                writer.add(item)
        country.compile_collector(cls.work)

    def collect(self, tiles):
        addresses = ''.join(f'{country.address(tile)} {pack} 0\n' for tile, pack in tiles.items())
        subprocess.run([self.work / 'collect', self.pbf], cwd=self.work, input=addresses.encode(), check=True)
        return {tile: [json.loads(row) for row in rows] for tile, rows in country.groups(self.work, {0: tiles})}

    def test_selectors_geometry_and_references_match_small_build(self):
        tiles = list(build.covered([0, 0, 0.36, 0.36], None))
        actual = self.collect(dict.fromkeys(tiles, 0))
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        build.collect(self.pbf, db, tiles, self.work)
        for z, x, y in tiles:
            rows = db.execute('SELECT data FROM items WHERE z=? AND tile=? ORDER BY rowid', (z, y * build.N + x))
            self.assertEqual(actual[z, x, y], [json.loads(row[0]) for row in rows])

    def test_landmark_in_missing_parent_without_detail_tile(self):
        parent = (10, 512, 511)
        rows = self.collect({parent: 0})
        self.assertEqual([r[:2] for r in rows[parent]], [['n', 9100000003]])

    def test_cross_region_way_has_a_home_on_both_sides(self):
        left, middle, right = [(13, x, 4095) for x in range(4096, 4099)]
        rows = self.collect({left: 0, middle: 0, right: 1})
        self.assertIn(['R', country.address(left), 5200000001], rows[middle])
        for tile in (left, right):
            self.assertTrue(any(row[:2] == ['r', 5200000001] for row in rows[tile]))
            self.assertTrue(any(row[:2] == ['w', 5200000003] for row in rows[tile]))
            self.assertFalse(any(row[0] in ('R', 'D') for row in rows[tile]))


if __name__ == '__main__':
    unittest.main()
