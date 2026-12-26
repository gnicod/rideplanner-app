"""Trees and verge plants of the ride worlds. Run: blender -b -P tools/ride-trees.py

Crowns are voxel-merged leaf masses (broadleaf) or drooping whorls (conifers).
Everything painted ffffff takes the colour of the instance. Heights are metres,
the pivot is at the ground and trunks reach one metre below it.
Each species is exported twice: in full, and simplified for past 100 m.
"""
import json
import random
from math import cos, sin, tau, pi
from pathlib import Path

import bpy
from mathutils import Matrix, Vector, noise

ROOT = Path(__file__).resolve().parent
LEAF = 'ffffff'
bpy.ops.wm.read_factory_settings(use_empty=True)
library = {}


class Tree:
    def __init__(self):
        self.p, self.f, self.c = [], [], []

    def ink(self, colour):
        if colour not in self.c:
            self.c.append(colour)
        return self.c.index(colour)

    def add(self, verts, tris, colour):
        k, i = len(self.p), self.ink(colour)
        self.p += [tuple(v) for v in verts]
        self.f += [(a + k, b + k, c + k, i) for a, b, c in tris]


def limb(t, rows, colour, sides=5):
    """A tapered tube through (point, radius) rows."""
    verts, tris = [], []
    for v, r in rows:
        verts += [Vector(v) + Vector((cos(tau * i / sides) * r, sin(tau * i / sides) * r, 0)) for i in range(sides)]
    for j in range(len(rows) - 1):
        for i in range(sides):
            a, b = j * sides + i, j * sides + (i + 1) % sides
            tris += [(a, b, a + sides), (b, b + sides, a + sides)]
    t.add(verts, tris, colour)


def evaluated(obj):
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    mesh.calc_loop_triangles()
    return [v.co.copy() for v in mesh.vertices], [tuple(x.vertices) for x in mesh.loop_triangles]


def crown(blobs, target, rough, seed, voxel=0.3):
    """Merge overlapping leaf masses into one skin, ruffle it, then simplify."""
    verts, faces = [], []
    for x, y, z, r, squash in blobs:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r)
        o = bpy.context.object
        k = len(verts)
        verts += [Vector((v.co.x + x, v.co.y + y, v.co.z * squash + z)) for v in o.data.vertices]
        faces += [tuple(i + k for i in f.vertices) for f in o.data.polygons]
        bpy.data.objects.remove(o)
    mesh = bpy.data.meshes.new('crown')
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new('crown', mesh)
    bpy.context.collection.objects.link(obj)
    skin = obj.modifiers.new('merge', 'REMESH')
    skin.mode = 'VOXEL'
    skin.voxel_size = voxel
    verts, tris = evaluated(obj)
    bpy.data.objects.remove(obj)
    mesh = bpy.data.meshes.new('skin')
    mesh.from_pydata(verts, [], tris)
    mesh.update()
    off = Vector((seed * 3.7, seed * 1.9, 0))
    for v in mesh.vertices:
        # Billows: rounded lobes with creases between them, never spikes.
        lobe = 1 - 2.2 * abs(noise.noise(v.co * 0.62 + off))
        v.co += v.normal * rough * lobe
    obj = bpy.data.objects.new('skin', mesh)
    bpy.context.collection.objects.link(obj)
    ease = obj.modifiers.new('ease', 'SMOOTH')
    ease.factor, ease.iterations = 0.5, 3
    cut = obj.modifiers.new('simplify', 'DECIMATE')
    cut.ratio = min(1, target / len(tris))
    out = evaluated(obj)
    bpy.data.objects.remove(obj)
    return out


def sprigs(t, verts, tris, count, size, rnd):
    """Small leaf tufts lying along the skin, so the outline reads as foliage."""
    middle = sum(verts, Vector()) / len(verts)
    picks = [f for f in tris if (verts[f[0]] - middle).z > -1.2]
    rnd.shuffle(picks)
    for f in picks[:count]:
        a, b, c = (verts[i] for i in f)
        n = (b - a).cross(c - a).normalized()
        m = (a + b + c) / 3
        s = size * rnd.uniform(0.75, 1.25)
        side = n.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))).normalized()
        up = n.cross(side)
        rim = [m - n * s * 0.2 + side * cos(tau * i / 4) * s + up * sin(tau * i / 4) * s * 0.7 for i in range(4)]
        t.add(rim + [m + n * s * 0.55 + side * s * 0.3], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], LEAF)


def broadleaf(name, blobs, trunk, bark, full, low, rough=0.5, tuft=(54, 0.60), seed=1, fork=0.45, reach=0.5, voxel=0.3):
    for far in (False, True):
        rnd = random.Random(seed)
        t = Tree()
        top = max(blobs, key=lambda b: b[3])
        x, y, z = top[0] * reach, top[1] * reach, top[2]
        h = z * 0.86
        if far:
            limb(t, [((0, 0, -1), trunk), ((x, y, h), trunk * 0.5)], bark, 3)
        else:
            limb(t, [((0, 0, -1), trunk * 1.35), ((0, 0, 0.35), trunk), ((x * 0.5, y * 0.5, h * fork), trunk * 0.72), ((x, y, h), trunk * 0.4)], bark)
            for b in sorted(blobs, key=lambda b: b[2])[:4]:
                limb(t, [((x * 0.4, y * 0.4, h * (fork - 0.06)), trunk * 0.42), ((b[0] * 0.75, b[1] * 0.75, b[2] - b[3] * 0.25), trunk * 0.18)], bark, 3)
        verts, tris = crown(blobs, low if far else full, rough, seed, voxel)
        t.add(verts, tris, LEAF)
        if not far:
            sprigs(t, verts, tris, tuft[0], tuft[1], rnd)
        save(name + ('-far' if far else ''), t)


def conifer(name, height, radius, tiers, points, bark, low, clear=0.12, droop=0.34, power=0.9, gap=0.0, lean=0.0, trunk=0.2, seed=1):
    """Whorls of pointed boughs. Tips hang below the notches between them."""
    for far in (False, True):
        rnd = random.Random(seed)
        t = Tree()
        n_tiers, n_points = (low if far else (tiers, points))
        bend = lambda z: lean * (max(z, 0) / height) ** 2
        limb(t, [((0, 0, -1), trunk * 1.3), ((bend(height * 0.5), 0, height * 0.5), trunk * 0.7), ((bend(height * 0.9), 0, height * 0.9), trunk * 0.15)], bark, 3 if far else 5)
        foot = height * clear
        for j in range(n_tiers):
            f = j / n_tiers
            z = foot + (height - foot) * f
            depth = (height - foot) / n_tiers * (1.75 - gap)
            r = radius * (1 - f) ** power * rnd.uniform(0.88, 1.08) + 0.12
            cap = min(height, z + depth)
            cx, cy = bend(z) + rnd.uniform(-0.05, 0.05) * r, rnd.uniform(-0.05, 0.05) * r
            count = n_points if far else max(5, round(n_points * (1 - 0.42 * f)))
            spin = rnd.uniform(0, tau)
            verts = [(bend(cap), 0, cap)]
            for i in range(count * 2):
                a = spin + pi * i / count + rnd.uniform(-0.09, 0.09)
                tip = i % 2 == 0
                k = r * (rnd.uniform(0.9, 1.16) if tip else rnd.uniform(0.6, 0.72))
                dz = -droop * r * rnd.uniform(0.8, 1.2) if tip else droop * r * 0.22
                verts.append((cx + cos(a) * k, cy + sin(a) * k, z + dz))
            verts.append((cx, cy, z + depth * 0.2))
            m = count * 2
            tris = []
            for i in range(m):
                a, b = 1 + i, 1 + (i + 1) % m
                tris.append((0, a, b))
                tris.append((m + 1, b, a))
            t.add(verts, tris, LEAF)
        save(name + ('-far' if far else ''), t)


def save(name, t):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(t.p, [], [f[:3] for f in t.f])
    for c in t.c:
        mat = bpy.data.materials.get(c) or bpy.data.materials.new(c)
        rgb = [((int(c[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4)]
        mat.diffuse_color = (*((.09, .3, .07) if c == LEAF else rgb), 1)
        mesh.materials.append(mat)
    for poly, f in zip(mesh.polygons, t.f):
        poly.material_index = f[3]
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (len(library) // 2 * 11, 14 if name.endswith('-far') else 0, 0)
    # Ride space is x, height, -y.
    library[name] = dict(p=[round(v, 2) for x, y, z in t.p for v in (x, z, -y)],
                         f=[v for f in t.f for v in f], c=t.c)
    print(name, len(t.f), 'triangles')


BROWN, GREY, RED = '6b4a38', '8b7f74', '86492f'

broadleaf('oak', [(0, 0, 6.6, 2.7, .82), (2.5, .6, 5.6, 2.0, .8), (-2.4, .9, 5.5, 2.1, .8), (.4, -2.5, 5.3, 2.0, .8), (-.5, 2.4, 5.9, 1.8, .8), (1.1, .3, 8.0, 1.7, .85)], .42, BROWN, 520, 96, seed=3)
broadleaf('beech', [(0, 0, 7.3, 2.6, 1.0), (1.8, .8, 5.7, 1.9, .9), (-1.8, .5, 5.5, 2.0, .9), (.2, -1.8, 5.2, 1.9, .9), (-.3, .3, 9.4, 1.5, 1.0)], .36, GREY, 500, 96, seed=8)
broadleaf('ash', [(.3, 0, 6.8, 2.2, .95), (2.3, .5, 6.0, 1.7, .8), (-2.0, -.7, 5.6, 1.8, .8), (.2, 2.0, 5.3, 1.6, .8), (.9, -1.9, 6.2, 1.6, .8), (.4, .2, 8.2, 1.2, .9)], .32, BROWN, 500, 96, tuft=(59, 0.55), seed=5, fork=.38)
broadleaf('orchard-elm', [(0, 0, 5.7, 2.0, .95), (1.3, .5, 4.5, 1.5, .85), (-1.3, .4, 4.4, 1.55, .85), (.1, -1.4, 4.3, 1.4, .85), (.1, .1, 7.2, 1.1, .95)], .28, BROWN, 360, 72, rough=.38, tuft=(40, 0.48), seed=11)
broadleaf('holm-oak', [(0, 0, 4.7, 2.3, .8), (1.7, .5, 4.0, 1.5, .75), (-1.6, .6, 3.9, 1.6, .75), (.2, -1.7, 3.8, 1.5, .75)], .34, BROWN, 360, 72, rough=.38, tuft=(40, 0.48), seed=14)
broadleaf('shade-tree', [(0, 0, 6.9, 2.9, .74), (2.7, .7, 5.9, 2.0, .72), (-2.6, 1.0, 5.7, 2.1, .72), (.5, -2.7, 5.6, 2.0, .72), (-.6, 2.7, 6.2, 1.8, .72), (1.2, .4, 8.1, 1.6, .75)], .4, BROWN, 540, 96, tuft=(57, 0.60), seed=34, fork=.4)
broadleaf('pine', [(.2, 0, 8.4, 1.8, .55), (1.4, .6, 6.9, 1.3, .5), (-1.3, -.4, 6.4, 1.35, .5), (.2, -1.2, 7.4, 1.1, .5), (-.4, 1.1, 5.4, 1.1, .5)], .27, RED, 380, 76, rough=.36, tuft=(46, 0.50), seed=21, fork=.6)
broadleaf('parasol', [(2.6, 0, 7.7, 2.7, .42), (4.4, .9, 7.5, 1.9, .42), (.7, .8, 7.4, 1.9, .42), (2.4, -2.2, 7.5, 1.8, .42), (2.9, 2.3, 7.6, 1.7, .42)], .36, '7a4635', 430, 80, rough=.3, tuft=(44, .5), seed=41, fork=.62, reach=1)
broadleaf('cypress', [(0, 0, 1.5, .6, 1.7), (.03, .02, 2.8, .74, 1.7), (-.03, .03, 4.2, .73, 1.8), (.03, -.02, 5.6, .62, 1.9), (0, .02, 7.0, .47, 2.1), (0, 0, 8.4, .29, 3.0)], .2, '633d2c', 230, 44, rough=.1, tuft=(54, .26), seed=52, fork=.4, voxel=.2)
broadleaf('shrub', [(0, 0, .5, .5, .85), (.45, .1, .34, .38, .85), (-.42, .15, .32, .4, .85), (.05, -.42, .3, .34, .85)], .06, BROWN, 130, 40, rough=.1, tuft=(26, .15), seed=61, voxel=.08)

conifer('fir', 9.9, 2.15, 8, 8, BROWN, (4, 5), seed=2)
conifer('silver-fir', 19.6, 3.7, 12, 9, '6a5444', (5, 6), clear=.1, seed=4, trunk=.34)
conifer('jura-spruce', 9.9, 2.2, 8, 8, '62554a', (4, 5), droop=.46, power=1.0, seed=6)
conifer('larch', 10.2, 2.1, 9, 7, BROWN, (4, 5), clear=.16, droop=.2, gap=.35, power=.85, seed=9)
conifer('wind-larch', 13.1, 2.5, 9, 7, '63422f', (4, 5), clear=.14, droop=.2, gap=.3, lean=1.5, seed=12, trunk=.26)


# Verge plants. White is the pigment of the local flowers.
def blade(t, x, y, a, length, height, width, inks, droop=0.3, steps=3):
    """A folded leaf that rises, arches over and tapers, with a dark back."""
    u, v = cos(a), sin(a)
    rows = []
    for i in range(steps + 1):
        f = i / steps
        d = length * f ** 1.25
        z = height * (sin(f * pi * 0.62) / sin(pi * 0.62)) - droop * height * f ** 3 - 0.06 * (1 - f)
        w = width * (0.45 + 1.1 * f if f < 0.5 else 2 * (1 - f)) if i < steps else 0
        rows.append((x + u * d, y + v * d, z, w))
    for j in range(steps):
        (ax, ay, az, aw), (bx, by, bz, bw) = rows[j], rows[j + 1]
        for side, ink in ((-1, inks[0]), (1, inks[1])):
            m0, m1 = (ax, ay, az), (bx, by, bz)
            e0 = (ax - v * aw * side, ay + u * aw * side, az + aw * 0.35)
            e1 = (bx - v * bw * side, by + u * bw * side, bz + bw * 0.35)
            quad = [(0, 1, 3), (0, 3, 2)] if side < 0 else [(0, 3, 1), (0, 2, 3)]
            if j == steps - 1:
                quad = quad[1:] if side < 0 else quad[1:]
                quad = [(0, 1, 2)] if side < 0 else [(0, 2, 1)]
                t.add([m0, e0, m1], quad, ink)
            else:
                t.add([m0, e0, m1, e1], quad, ink)
        if j == 0:
            l = (ax - v * aw, ay + u * aw, az)
            r = (ax + v * aw, ay - u * aw, az)
            t.add([l, r, (bx, by, bz)], [(0, 1, 2)], inks[2])


def bloom(t, x, y, z, r, tilt, petals=5, heart='ffcf57'):
    """Broad petals around a raised heart, tipped toward the rider."""
    tip = Matrix.Rotation(0.42, 3, Vector((-sin(tilt), cos(tilt), 0)))
    at = Vector((x, y, z))
    verts, tris = [], []
    for i in range(petals):
        a = tilt + tau * i / petals
        k = len(verts)
        for b, d, h in ((a - 0.52, 0.72, 0.16), (a, 1.08, 0.3), (a + 0.52, 0.72, 0.16)):
            verts.append(at + tip @ Vector((cos(b) * r * d, sin(b) * r * d, h * r)))
        verts.append(at)
        tris += [(k + 3, k, k + 1), (k + 3, k + 1, k + 2)]
    t.add(verts, tris, LEAF)
    ring = [at + tip @ Vector((cos(tau * i / 3) * r * 0.32, sin(tau * i / 3) * r * 0.32, r * 0.16)) for i in range(3)]
    t.add(ring + [at + tip @ Vector((0, 0, r * 0.44))], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], heart)


def wild_bank():
    rnd, t = random.Random(120), Tree()
    greens = [('8fb53c', '5f9a3a', '2f5a34'), ('7aa83a', '4a8a38', '2a5230'), ('a3bf45', '6fa03c', '35603a')]
    for j in range(6):
        x, y = (j - 2.5) * 0.56 + rnd.uniform(-0.1, 0.1), 0.3 * sin(j * 2.4)
        n = 7
        for k in range(n):
            a = tau * k / n + rnd.uniform(-0.3, 0.3) + j
            blade(t, x, y, a, rnd.uniform(0.3, 0.56), rnd.uniform(0.2, 0.42), rnd.uniform(0.06, 0.095), greens[(j + k) % 3], droop=rnd.uniform(0.3, 0.75), steps=2 + k % 2)
        for k in range(2):
            a = rnd.uniform(0, tau)
            r, h = rnd.uniform(0.05, 0.24), rnd.uniform(0.4, 0.6)
            px, py = x + cos(a) * r, y + sin(a) * r
            limb(t, [((x, y, 0), 0.014), ((px, py, h), 0.009)], '4a8a38', 3)
            bloom(t, px, py, h, rnd.uniform(0.085, 0.125), a)
    save('wild-bank', t)


def dry_bank():
    rnd, t = random.Random(31), Tree()
    straw = [('d9bb58', 'b99a45', '8a6c38'), ('c9ad55', '9c9a5c', '74683c'), ('a3a564', '7f8d55', '5b6540')]
    for j in range(6):
        x, y = (j - 2.5) * 0.56 + rnd.uniform(-0.12, 0.12), 0.3 * sin(j * 2.4)
        for k in range(9):
            a = tau * k / 9 + rnd.uniform(-0.35, 0.35) + j
            blade(t, x, y, a, rnd.uniform(0.14, 0.42), rnd.uniform(0.3, 0.62), rnd.uniform(0.026, 0.042), straw[(j + k) % 3], droop=rnd.uniform(0.0, 0.4), steps=2)
        for k in range(2):
            a = rnd.uniform(0, tau)
            r, h = rnd.uniform(0.06, 0.22), rnd.uniform(0.5, 0.7)
            px, py = x + cos(a) * r, y + sin(a) * r
            limb(t, [((x, y, 0), 0.011), ((px, py, h), 0.008)], 'b99a45', 3)
            limb(t, [((px, py, h - 0.02), 0.02), ((px * 1.0 + cos(a) * 0.02, py, h + 0.08), 0.042), ((px + cos(a) * 0.05, py + sin(a) * 0.05, h + 0.2), 0.004)], LEAF, 4)
    save('dry-bank', t)


def flower_bush():
    rnd, t = random.Random(138), Tree()
    blobs = [(0, 0, 1.2, 1.2, .9), (1.25, .25, .85, 1.0, .9), (-1.25, .35, .8, 1.05, .9), (.25, -1.2, .8, 1.0, .9), (-.3, 1.2, .9, .95, .9)]
    verts, tris = crown(blobs, 230, .2, 7, voxel=.16)
    for sunny, ink in ((True, '5f9440'), (False, '30593a')):
        pick = [f for f in tris if ((verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]]).normalized().z > 0.1) == sunny]
        used = sorted({i for f in pick for i in f})
        at = {v: i for i, v in enumerate(used)}
        t.add([verts[i] for i in used], [tuple(at[i] for i in f) for f in pick], ink)
    spots = []
    faces = [f for f in tris if (verts[f[0]] + verts[f[1]] + verts[f[2]]).z / 3 > 0.34]
    rnd.shuffle(faces)
    for f in faces:
        m = (verts[f[0]] + verts[f[1]] + verts[f[2]]) / 3
        n = (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]]).normalized()
        if n.z < -0.05 or any((m - s).length < 0.36 for s in spots):
            continue
        spots.append(m)
        r = rnd.uniform(0.24, 0.35)
        side = n.orthogonal().normalized()
        up = n.cross(side)
        ring = [m + n * r * (0.3 if i % 2 else 0.12) + (side * cos(tau * i / 6) + up * sin(tau * i / 6)) * r * (1.05 if i % 2 else 0.72) for i in range(6)]
        t.add(ring + [m + n * r * 0.62], [(i, (i + 1) % 6, 6) for i in range(6)], LEAF)
        if len(spots) == 54:
            break
    save('flower-bush', t)


for plant in (wild_bank, dry_bank, flower_bush):
    plant()

out = ROOT.parent / 'packages/terrae-worlds/src/shared-scene/tree-models.json'
out.write_text(json.dumps(library, separators=(',', ':')) + '\n')
print(out.name, out.stat().st_size // 1024, 'KB')
