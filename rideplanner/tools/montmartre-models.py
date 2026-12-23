"""Montmartre kit for the Tour de France finale (stage 21): editable .blend + one GLB per asset.

Run from rideplanner/:
  blender --background --factory-startup --python tools/montmartre-models.py

Writes public/atelier/montmartre/<name>.glb and tools/montmartre-kit.blend.
Conventions: metres, origin at the footprint centre on the ground, the front faces Blender +Y
(three.js -Z after the Y-up export). Colours live in flat materials named by hex: the Atelier
loader bakes them into vertex colours and paints them with its gouache shader, so keep the
palette soft and the polygon count low (fans are instanced by the thousand).
"""
from math import cos, pi, sin, tau
from pathlib import Path
from random import Random

import bmesh
import bpy
from mathutils import Matrix, Vector

root = Path(__file__).resolve().parents[1]
out_dir = root / 'public' / 'atelier' / 'montmartre'
out_dir.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(2025)

materials = {}


def mat(hex_color):
    if hex_color not in materials:
        m = bpy.data.materials.new(hex_color)
        m.use_nodes = True
        rgb = [pow(v / 255, 2.2) for v in bytes.fromhex(hex_color)]
        bsdf = m.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = rgb + [1]
        bsdf.inputs['Roughness'].default_value = 0.9
        m.diffuse_color = rgb + [1]
        materials[hex_color] = m
    return materials[hex_color]


class Part:
    """Accumulates primitives for one asset in a single bmesh with per-face materials."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.palette = []

    def _slot(self, color):
        if color not in self.palette:
            self.palette.append(color)
        return self.palette.index(color)

    def _add(self, build, color, matrix):
        tmp = bmesh.new()
        build(tmp)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        slot = self._slot(color)
        mesh = bpy.data.meshes.new('tmp')
        tmp.to_mesh(mesh)
        tmp.free()
        offset = len(self.bm.verts)
        self.bm.verts.ensure_lookup_table()
        new_verts = [self.bm.verts.new(v.co) for v in mesh.vertices]
        for p in mesh.polygons:
            f = self.bm.faces.new([new_verts[i] for i in p.vertices])
            f.material_index = slot
        bpy.data.meshes.remove(mesh)
        return offset

    def box(self, size, loc, color, rot_z=0.0, rot_x=0.0):
        sx, sy, sz = size
        m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(rot_x, 4, 'X') @ Matrix.Diagonal((sx, sy, sz, 1))
        self._add(lambda b: bmesh.ops.create_cube(b, size=1.0), color, m)

    def cyl(self, r1, r2, depth, loc, color, segs=8, rot=None):
        m = Matrix.Translation(Vector(loc))
        if rot is not None:
            m = m @ rot
        m = m @ Matrix.Translation((0, 0, depth / 2))
        self._add(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth), color, m)

    def dome(self, r, height, loc, color, segs=10, rings=4, tip=0.0):
        """Ovoid half dome (Romano-Byzantine), optional pointed tip."""
        def build(b):
            verts = []
            for k in range(rings + 1):
                a = (pi / 2) * k / rings
                rr = r * cos(a)
                z = height * sin(a)
                if k == rings:
                    verts.append([b.verts.new((0, 0, height + tip))])
                    break
                verts.append([b.verts.new((rr * cos(tau * i / segs), rr * sin(tau * i / segs), z)) for i in range(segs)])
            for k in range(len(verts) - 1):
                lo, hi = verts[k], verts[k + 1]
                for i in range(segs):
                    j = (i + 1) % segs
                    if len(hi) == 1:
                        b.faces.new((lo[i], lo[j], hi[0]))
                    else:
                        b.faces.new((lo[i], lo[j], hi[j], hi[i]))
            b.faces.new(list(reversed(verts[0])))
        self._add(build, color, Matrix.Translation(Vector(loc)))

    def sphere(self, r, loc, color, segs=6, rings=4, scale=(1, 1, 1)):
        m = Matrix.Translation(Vector(loc)) @ Matrix.Diagonal((*scale, 1))
        self._add(lambda b: bmesh.ops.create_uvsphere(b, u_segments=segs, v_segments=rings, radius=r), color, m)

    def prism_roof(self, w, d, h, loc, color):
        """Gable roof: ridge along X, slopes front/back."""
        def build(b):
            x, y = w / 2, d / 2
            v = [b.verts.new(p) for p in ((-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, 0, h), (x, 0, h))]
            b.faces.new((v[0], v[1], v[5], v[4]))
            b.faces.new((v[2], v[3], v[4], v[5]))
            b.faces.new((v[0], v[4], v[3]))
            b.faces.new((v[1], v[2], v[5]))
            b.faces.new((v[3], v[2], v[1], v[0]))
        self._add(build, color, Matrix.Translation(Vector(loc)))

    def mansard(self, w, d, h, inset, loc, color):
        def build(b):
            x, y = w / 2, d / 2
            v = [b.verts.new(p) for p in ((-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0),
                                           (-x + inset, -y + inset, h), (x - inset, -y + inset, h),
                                           (x - inset, y - inset, h), (-x + inset, y - inset, h))]
            for a, c in ((0, 1), (1, 2), (2, 3), (3, 0)):
                b.faces.new((v[a], v[c], v[c + 4], v[a + 4]))
            b.faces.new((v[4], v[5], v[6], v[7]))
            b.faces.new((v[3], v[2], v[1], v[0]))
        self._add(build, color, Matrix.Translation(Vector(loc)))

    def finish(self):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0005)
        bmesh.ops.triangulate(self.bm, faces=list(self.bm.faces), quad_method='BEAUTY')
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for c in self.palette:
            mesh.materials.append(mat(c))
        for p in mesh.polygons:
            p.use_smooth = False
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        print(f'{self.name}: {len(mesh.polygons)} triangles, {len(self.palette)} colours')
        return obj


# ----------------------------------------------------------------------------
# Palette (soft gouache, matches GHIBLI_STYLE_GUIDE paris-boulevard)
# ----------------------------------------------------------------------------
TRAVERTINE, TRAVERTINE_SHADE = 'f6f1e6', 'e2dccd'
ZINC, ZINC_DARK = '7d8fa3', '5d6d80'
WIN, WIN_LIT = '334257', 'ffe2a0'
CHIMNEY = 'c9806a'
SKIN = ['f1c9a5', 'd9a57d', 'a8724c', '7a4e33']
HAIR = ['3b2a20', '6b4a2e', 'c99a5a', '222222', 'b8b0a6']


def sacre_coeur():
    p = Part('sacre_coeur')
    # Raised parvis terrace and stairs (front = +Y)
    p.box((70, 26, 3), (0, 30, 1.5), TRAVERTINE_SHADE)
    for k in range(5):
        p.box((40 - k * 3, 2.2, 0.6), (0, 44 - k * 2.2, 0.3 + k * 0.6), TRAVERTINE_SHADE)
    # Nave block and transept
    p.box((34, 62, 22), (0, 0, 14), TRAVERTINE)
    p.box((58, 22, 20), (0, 2, 13), TRAVERTINE)
    # Front portico with three arches (pillars) and bronze equestrian plinths
    p.box((30, 8, 16), (0, 33, 11), TRAVERTINE)
    for x in (-10, 0, 10):
        p.box((6, 0.4, 9), (x, 37.1, 7.5), WIN)
    for x in (-15, 15):
        p.box((4, 4, 6), (x, 37, 6), TRAVERTINE_SHADE)
        p.box((2.2, 3.6, 2.4), (x, 37, 10.2), '6f7f64')
    # Drum and great ovoid dome with lantern
    p.cyl(12, 12, 12, (0, 4, 25), TRAVERTINE, segs=16)
    for i in range(16):
        a = tau * i / 16
        p.box((1.2, 1.2, 9), (cos(a) * 12.3, 4 + sin(a) * 12.3, 30.5), TRAVERTINE_SHADE, rot_z=a)
    p.dome(12.6, 19, (0, 4, 37), TRAVERTINE, segs=16, rings=6)
    p.cyl(2.6, 2.6, 6, (0, 4, 55.5), TRAVERTINE, segs=10)
    p.dome(2.9, 4, (0, 4, 61.5), TRAVERTINE, segs=10, rings=3, tip=3.5)
    # Four small domes on the corners
    for x, y in ((-16, 22), (16, 22), (-16, -14), (16, -14)):
        p.cyl(4.2, 4.2, 6, (x, y, 26), TRAVERTINE, segs=10)
        p.dome(4.6, 7, (x, y, 32), TRAVERTINE, segs=10, rings=4, tip=2.5)
    # Front pair of small domes over the portico
    for x in (-9, 9):
        p.cyl(3, 3, 4, (x, 33, 19), TRAVERTINE, segs=8)
        p.dome(3.3, 5, (x, 33, 23), TRAVERTINE, segs=8, rings=3, tip=2)
    # Square campanile at the back
    p.box((10, 10, 60), (0, -36, 30), TRAVERTINE)
    p.box((7, 0.3, 7), (0, -30.9, 48), WIN)
    p.dome(6, 8, (0, -36, 60), TRAVERTINE, segs=8, rings=3, tip=4)
    # Apse
    p.cyl(16, 16, 20, (0, -26, 0), TRAVERTINE, segs=12)
    p.dome(16.4, 9, (0, -26, 20), TRAVERTINE_SHADE, segs=12, rings=3)
    # Tall windows along the nave
    for y in (-14, -4, 10):
        for x in (-17.1, 17.1):
            p.box((0.3, 3, 9), (x, y, 14), WIN)
    return p.finish()


def butte_house(name, wall, shutter, awning, storeys, width, seed):
    r = Random(seed)
    p = Part(name)
    depth = 10
    floor_h = 3.1
    height = 4.2 + storeys * floor_h
    p.box((width, depth, height), (0, 0, height / 2), wall)
    # Ground-floor café/shop front
    p.box((width - 0.6, 0.25, 3.0), (0, depth / 2 + 0.1, 1.7), WIN)
    p.box((width * 0.32, 0.3, 2.6), (width * 0.3, depth / 2 + 0.12, 1.3), '5a3d2b')
    # Striped awning (two tones), angled down to the street
    for k in range(int(width / 0.9)):
        x = -width / 2 + 0.45 + k * 0.9
        p.box((0.9, 2.2, 0.12), (x, depth / 2 + 1.0, 3.55), awning if k % 2 == 0 else 'f7efe0', rot_x=-0.38)
    p.box((width, 0.14, 0.45), (0, depth / 2 + 2.05, 3.0), awning)
    # Upper windows with painted shutters and little iron balconies
    cols = max(2, int(width / 2.3))
    for f in range(storeys):
        z = 4.2 + f * floor_h + 1.4
        for c in range(cols):
            x = -width / 2 + width * (c + 0.5) / cols
            lit = r.random() < 0.18
            p.box((1.0, 0.2, 1.7), (x, depth / 2 + 0.06, z), WIN_LIT if lit else WIN)
            for sx in (-0.78, 0.78):
                p.box((0.5, 0.18, 1.75), (x + sx, depth / 2 + 0.1, z), shutter)
            if f == 0 or r.random() < 0.3:
                p.box((1.4, 0.55, 0.12), (x, depth / 2 + 0.3, z - 0.95), '2d3644')
    # Cornice, zinc mansard and chimney stacks
    p.box((width + 0.3, depth + 0.3, 0.35), (0, 0, height + 0.15), 'efe6d4')
    p.mansard(width + 0.2, depth + 0.2, 2.6, 1.0, (0, 0, height + 0.3), ZINC)
    for c in range(cols):
        x = -width / 2 + width * (c + 0.5) / cols
        p.box((0.9, 0.9, 1.1), (x, depth / 2 - 0.55, height + 1.2), ZINC_DARK)
        p.box((0.6, 0.15, 0.7), (x, depth / 2 - 0.05, height + 1.25), WIN)
    for x in (-width / 2 + 0.8, width / 2 - 0.8):
        p.box((0.8, 1.6, 1.6), (x, -1.0, height + 3.4), CHIMNEY)
    return p.finish()


def moulin():
    p = Part('moulin_galette')
    p.cyl(2.6, 2.2, 5, (0, 0, 0), 'e8dcc5', segs=10)
    p.box((4.4, 4.4, 4.2), (0, 0, 7.1), '7a5236')
    p.prism_roof(4.8, 4.8, 2.2, (0, 0, 9.2), '5d3f2c')
    p.cyl(0.18, 0.18, 1.4, (0, 2.2, 7.6), '3e2a1d', rot=Matrix.Rotation(-pi / 2, 4, 'X'))
    hub = Vector((0, 3.2, 7.6))
    for i in range(4):
        a = tau * i / 4 + 0.35
        d = Vector((cos(a), 0, sin(a)))
        side = Vector((-sin(a), 0, cos(a)))
        arm = Matrix.Translation(hub + d * 3.8) @ Matrix.Rotation(pi / 2 - a, 4, 'Y') @ Matrix.Diagonal((0.22, 0.22, 7.6, 1))
        p._add(lambda b: bmesh.ops.create_cube(b, size=1.0), '3e2a1d', arm)
        sail = Matrix.Translation(hub + d * 4.4 + side * 0.65) @ Matrix.Rotation(-a, 4, 'Y') @ Matrix.Diagonal((5.2, 0.08, 1.2, 1))
        p._add(lambda b: bmesh.ops.create_cube(b, size=1.0), 'efe4cd', sail)
    return p.finish()


def fan(name, shirt, pants, prop, arms_up, seed):
    """A cheering spectator ~1.75 m. prop: None | 'flag' | 'dots' | 'cap'."""
    r = Random(seed)
    skin = r.choice(SKIN)
    hair = r.choice(HAIR)
    p = Part(name)
    # Legs and torso
    for x in (-0.11, 0.11):
        p.box((0.16, 0.2, 0.86), (x, 0, 0.43), pants)
    p.box((0.44, 0.26, 0.62), (0, 0, 1.17), shirt)
    # Head and hair
    p.sphere(0.13, (0, 0.01, 1.62), skin, segs=6, rings=4, scale=(1, 1, 1.15))
    p.sphere(0.135, (0, -0.02, 1.68), hair, segs=6, rings=3, scale=(1.02, 1.02, 0.8))
    if prop == 'cap':
        p.cyl(0.14, 0.14, 0.07, (0, 0, 1.73), 'f6d23a', segs=6)
        p.box((0.2, 0.14, 0.03), (0, 0.16, 1.74), 'f6d23a')
    # Arms: raised (cheering) or one up waving
    if arms_up:
        for x in (-0.3, 0.3):
            p.box((0.11, 0.11, 0.62), (x, 0.02, 1.68), shirt)
    else:
        p.box((0.11, 0.11, 0.6), (-0.28, 0.0, 1.05), shirt)
        p.box((0.11, 0.11, 0.62), (0.3, 0.02, 1.68), shirt)
    hand_z = 2.0
    hands = [(-0.32, hand_z), (0.32, hand_z)] if arms_up else [(0.3, hand_z)]
    for x, z in hands:
        p.sphere(0.06, (x, 0.02, z), skin, segs=5, rings=3)
    if prop == 'flag':
        x = hands[-1][0]
        p.cyl(0.015, 0.015, 1.0, (x, 0.02, 1.95), '3d2c22', segs=4)
        for k, c in enumerate(('2b4ea2', 'ffffff', 'd8343c')):
            p.box((0.3, 0.02, 0.5), (x + 0.15 + k * 0.3, 0.02, 2.68), c)
    if prop == 'dots':
        # Polka-dot (KOM) banner held overhead between both hands
        p.box((0.9, 0.03, 0.42), (0, 0.06, 2.2), 'ffffff')
        for dx in (-0.3, 0.0, 0.3):
            for dz in (-0.1, 0.1):
                p.box((0.1, 0.035, 0.1), (dx + (0.15 if dz > 0 else 0), 0.08, 2.2 + dz), 'd8343c')
    return p.finish()


def barrier():
    p = Part('crowd_barrier')
    steel = 'b7c0c8'
    w = 2.5
    p.box((w, 0.05, 0.05), (0, 0, 1.1), steel)
    p.box((w, 0.05, 0.05), (0, 0, 0.12), steel)
    for x in (-w / 2, w / 2):
        p.box((0.06, 0.06, 1.1), (x, 0, 0.55), steel)
        p.box((0.06, 0.7, 0.05), (x, 0, 0.02), steel)
    # Sponsor banner panel (yellow / green / polka dots alternate in instancing tint)
    p.box((w - 0.1, 0.03, 0.8), (0, 0.04, 0.62), 'ffffff')
    p.box((w - 0.1, 0.035, 0.18), (0, 0.05, 0.92), 'f6d23a')
    return p.finish()


def street_lamp():
    p = Part('paris_lamp')
    iron = '2d3644'
    p.cyl(0.2, 0.12, 0.6, (0, 0, 0), iron, segs=6)
    p.cyl(0.07, 0.06, 3.6, (0, 0, 0.6), iron, segs=6)
    p.cyl(0.08, 0.26, 0.6, (0, 0, 4.2), WIN_LIT, segs=6)
    p.cyl(0.3, 0.05, 0.3, (0, 0, 4.8), iron, segs=6)
    return p.finish()


def plane_tree():
    p = Part('plane_tree')
    p.cyl(0.32, 0.22, 4.5, (0, 0, 0), 'a89676', segs=6)
    for (x, y, z, s) in ((0, 0, 6.2, 2.6), (1.4, 0.5, 5.6, 1.9), (-1.3, -0.4, 5.8, 2.0), (0.3, 1.2, 7.2, 1.7)):
        p.sphere(s, (x, y, z), '7fa356', segs=7, rings=5, scale=(1, 1, 0.82))
    return p.finish()


def finish_gantry():
    p = Part('finish_gantry')
    blue, yellow = '2b4ea2', 'f6d23a'
    span = 16
    for x in (-span / 2, span / 2):
        p.box((0.8, 0.8, 7), (x, 0, 3.5), blue)
    p.box((span + 0.8, 1.0, 1.8), (0, 0, 7.6), yellow)
    p.box((span - 1, 1.05, 0.5), (0, 0, 7.0), blue)
    # Chequered finish strip on the gantry base
    for k in range(16):
        p.box((1.0, 1.06, 0.3), (-span / 2 + 0.5 + k, 0, 8.65), 'ffffff' if k % 2 else '1e2430')
    return p.finish()


objects = [
    sacre_coeur(),
    butte_house('butte_house_a', 'f3e6cc', '5f8a5a', 'b63a3a', 3, 7.0, 1),
    butte_house('butte_house_b', 'eed3b4', '4a6f95', '2f6a4f', 4, 6.4, 2),
    butte_house('butte_house_c', 'f6ece0', '9b4b3d', '30476f', 3, 8.2, 3),
    butte_house('butte_house_d', 'f2d9c9', '6b7d4a', 'c9852e', 2, 6.0, 4),
    moulin(),
    fan('fan_yellow', 'f6d23a', '33415a', 'cap', True, 11),
    fan('fan_dots', 'ffffff', '3a3a44', 'dots', True, 12),
    fan('fan_green', '5aa64b', '2f3a4f', None, False, 13),
    fan('fan_tricolore', '2b4ea2', 'e9e2d4', 'flag', False, 14),
    fan('fan_red', 'd8343c', '2b2f3a', None, True, 15),
    fan('fan_casual', 'efe7d8', '5b6b80', None, False, 16),
    barrier(),
    street_lamp(),
    plane_tree(),
    finish_gantry(),
]

for i, obj in enumerate(objects):
    obj.location.x = (i % 6) * 30
    obj.location.y = (i // 6) * 90

for obj in objects:
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    keep = obj.location.copy()
    obj.location = (0, 0, 0)
    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / f'{obj.name}.glb'),
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=False,
        export_materials='EXPORT',
    )
    obj.location = keep

bpy.ops.wm.save_as_mainfile(filepath=str(root / 'tools' / 'montmartre-kit.blend'))
print('wrote', len(objects), 'assets to', out_dir)
