#!/usr/bin/env python3
"""OSM objects the 3D world needs -> PostgreSQL COPY files, streaming, no dependencies.

  world-convert.py filters            osmium tags-filter expressions, one per line
  world-convert.py convert OUTDIR     OPL on stdin (osmium add-locations-to-ways, then
                                      osmium cat -f opl,locations_on_ways=true) -> OUTDIR/{roads,extras,crossings}.tsv

Why a script and not osm2pgsql or `osmium export`: the roads need the OSM node ids of every way
next to the position of each node (the client joins tiles on them), which `osmium export` does not
write, and osm2pgsql would park every node of France and Spain in a slim table inside the
production database first. Here a way and its located nodes are one OPL line.

The selectors come from world-config.json, which backend/src/pois/world-import-config.spec.ts
keeps equal to the Overpass queries of world-roads-query.ts, world-extras-query.ts and
crossings-query.ts: a feature is imported exactly when the Overpass query would have returned it.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, 'world-config.json'), encoding='utf-8') as f:
    CONFIG = json.load(f)

HIGHWAYS = frozenset(CONFIG['highways'])
ROAD_TAGS = tuple(CONFIG['roadTags'])
EXTRA_TAGS = tuple(CONFIG['extraTags'])
CROSSING_TAGS = tuple(CONFIG['crossings']['tags'])
CROSSING_KINDS = frozenset(CONFIG['crossings']['crossing'])

ESCAPE = re.compile(r'%([0-9a-fA-F]+)%')
NODE_REF = re.compile(r'n(-?\d+)x(-?[0-9.]+)y(-?[0-9.]+)')


def unescape(s):
    return ESCAPE.sub(lambda m: chr(int(m.group(1), 16)), s) if '%' in s else s


def parse_tags(field):
    tags = {}
    for part in field.split(','):
        k, eq, v = part.partition('=')
        if eq:
            tags[unescape(k)] = unescape(v)
    return tags


def compile_selectors(rows, kind):
    """Selectors of one object type as (key, values or None, extra tests)"""
    return [(r['k'], frozenset(r['v']) if 'v' in r else None, r.get('and', {})) for r in rows if r['t'] == kind]


def matches(tags, selectors):
    for key, values, more in selectors:
        v = tags.get(key)
        if v is None or (values is not None and v not in values):
            continue
        if all((o in tags) if want is True else (tags.get(o) == want) for o, want in more.items()):
            return True
    return False


NEAR = {t: compile_selectors(CONFIG['near'], t) for t in ('n', 'w')}
FAR = {t: compile_selectors(CONFIG['far'], t) for t in ('n', 'w')}


def road_ok(tags):
    """The Overpass road query of world-roads-query.ts: bikeable highway, no area, no motorroad,
    no private or no access unless bikes are let through; bicycle=no is always out"""
    if tags.get('highway') not in HIGHWAYS or tags.get('area') == 'yes' or tags.get('motorroad') == 'yes':
        return False
    bicycle = tags.get('bicycle')
    if bicycle in ('yes', 'designated', 'permissive'):
        return True
    return tags.get('access') not in ('private', 'no') and bicycle not in ('no', 'dismount', 'private')


def crossing_ok(tags):
    """crossings-query.ts: highway=crossing, marked as zebra/marked/uncontrolled or with markings"""
    if tags.get('highway') != 'crossing':
        return False
    if tags.get('crossing') in CROSSING_KINDS:
        return True
    m = tags.get('crossing:markings')
    return m is not None and m != 'no'


def pick(tags, keys):
    return {k: tags[k] for k in keys if k in tags}


def tsv_text(s):
    return s.replace('\\', '\\\\').replace('\t', '\\t').replace('\n', '\\n').replace('\r', '\\r')


def tsv_json(obj):
    return tsv_text(json.dumps(obj, ensure_ascii=True, separators=(',', ':')))


def filters():
    """osmium tags-filter expressions keeping a superset of everything convert() imports"""
    want = {}  # (type, key) -> set of values, or None for any value

    def add(t, k, v):
        cur = want.setdefault((t, k), set())
        if cur is None:
            return
        if v is None:
            want[(t, k)] = None
        else:
            cur.update(v)

    add('w', 'highway', HIGHWAYS)
    add('n', 'highway', {'crossing'})
    for row in CONFIG['near'] + CONFIG['far']:
        add(row['t'], row['k'], row.get('v'))
    out = []
    for (t, k), vals in sorted(want.items()):
        out.append(f'{t}/{k}' if vals is None else f'{t}/{k}={",".join(sorted(vals))}')
    return out


def convert(outdir, stdin):
    os.makedirs(outdir, exist_ok=True)
    counts = {'roads': 0, 'extras': 0, 'crossings': 0, 'skipped_ways': 0}
    with open(os.path.join(outdir, 'roads.tsv'), 'w', encoding='utf-8') as roads, open(
        os.path.join(outdir, 'extras.tsv'), 'w', encoding='utf-8'
    ) as extras, open(os.path.join(outdir, 'crossings.tsv'), 'w', encoding='utf-8') as crossings:
        for line in stdin:
            t = line[0]
            if t != 'n' and t != 'w':
                continue
            fields = line.rstrip('\n').split(' ')
            oid = int(fields[0][1:])
            tag_field = ''
            x = y = None
            nodes_field = ''
            for f in fields[1:]:
                c = f[:1]
                if c == 'T':
                    tag_field = f[1:]
                elif c == 'x':
                    x = f[1:]
                elif c == 'y':
                    y = f[1:]
                elif c == 'N':
                    nodes_field = f[1:]
            if not tag_field:
                continue
            tags = parse_tags(tag_field)
            if t == 'n':
                if x is None or y is None or x == '' or y == '':
                    continue
                if crossing_ok(tags):
                    crossings.write(
                        f'{oid}\t{tsv_json(pick(tags, CROSSING_TAGS))}\tSRID=4326;POINT({x} {y})\n'
                    )
                    counts['crossings'] += 1
                near = matches(tags, NEAR['n'])
                if near or matches(tags, FAR['n']):
                    extras.write(
                        f'n\t{oid}\t{"f" if not near else "t"}\t{tsv_json(pick(tags, EXTRA_TAGS))}\tSRID=4326;POINT({x} {y})\n'
                    )
                    counts['extras'] += 1
                continue
            road = road_ok(tags)
            near = matches(tags, NEAR['w'])
            far = (not near) and matches(tags, FAR['w'])
            if not (road or near or far):
                continue
            refs = NODE_REF.findall(nodes_field)
            if len(refs) < 2 or any(r[1] == '' or r[2] == '' for r in refs):
                counts['skipped_ways'] += 1
                continue
            wkt = 'SRID=4326;LINESTRING(' + ','.join(f'{r[1]} {r[2]}' for r in refs) + ')'
            if road:
                ids = ','.join(r[0] for r in refs)
                roads.write(f'{oid}\t{{{ids}}}\t{tsv_json(pick(tags, ROAD_TAGS))}\t{wkt}\n')
                counts['roads'] += 1
            if near or far:
                extras.write(f'w\t{oid}\t{"t" if near else "f"}\t{tsv_json(pick(tags, EXTRA_TAGS))}\t{wkt}\n')
                counts['extras'] += 1
    return counts


def main(argv):
    if len(argv) >= 2 and argv[1] == 'filters':
        print('\n'.join(filters()))
        return 0
    if len(argv) == 3 and argv[1] == 'convert':
        counts = convert(argv[2], sys.stdin)
        print(json.dumps(counts), file=sys.stderr)
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
