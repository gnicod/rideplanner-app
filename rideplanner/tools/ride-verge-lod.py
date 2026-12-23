"""Bake lightweight verge trees from the editable open-world Blender meshes.
Run blender --background --factory-startup --python tools/ride-verge-lod.py
"""
from math import sin, cos, tau
from pathlib import Path
import json
import os
import bpy
import bmesh

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root / 'tools/ride-models.blend'), load_ui=False)


def components(mesh):
    # The source whorls are disconnected, closed pieces. Keep the artist's
    # lean and uneven spacing rather than collapsing whole branches at random.
    edges = [[] for _ in mesh.vertices]
    for e in mesh.edges:
        i, j = e.vertices
        edges[i].append(j)
        edges[j].append(i)
    seen = set()
    for i in range(len(edges)):
        if i in seen:
            continue
        stack, group = [i], []
        while stack:
            k = stack.pop()
            if k in seen:
                continue
            seen.add(k)
            group.append(mesh.vertices[k].co.copy())
            stack.extend(edges[k])
        yield group


def simplify(name, groups, distant=False):
    mesh = bpy.data.objects[name].data
    trunk, *parts = components(mesh)
    palette = [mat.name for mat in mesh.materials]
    white = palette.index('ffffff')
    bm = bmesh.new()

    def hull(points, ink):
        verts = [bm.verts.new(p) for p in points]
        bmesh.ops.convex_hull(bm, input=verts)
        for v in verts:
            for face in v.link_faces:
                face.material_index = ink

    if distant:
        # A triangular prism leaves room for four tiers in the 32-face grove.
        for ring in [sorted(trunk, key=lambda p: p.z)[:len(trunk)//2],
                     sorted(trunk, key=lambda p: p.z)[len(trunk)//2:]]:
            for j in range(3):
                a = tau*j/3
                bm.verts.new(max(ring, key=lambda p: p.x*cos(a) + p.y*sin(a)))
        bmesh.ops.convex_hull(bm, input=list(bm.verts))
    else:
        hull(trunk, 0)
    offset = 0
    for level, count in enumerate(groups):
        whorl = [p for branch in parts[offset:offset+count] for p in branch]
        offset += count
        apex = max(whorl, key=lambda p: p.z)
        # Four asymmetric extremities retain the silhouette at riding speed.
        outline = []
        for j in range(4):
            a = tau*j/4 + level*1.35
            outline.append(max(whorl, key=lambda p: p.x*cos(a) + p.y*sin(a) - .14*p.z))
        hull(list(dict.fromkeys(tuple(v) for v in [*outline, apex])), white if level > 0 else 1)
    assert offset == len(parts)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.verts.index_update()
    p = [round(k, 3) for v in bm.verts for k in (v.co.x, v.co.z, -v.co.y)]
    f = [k for face in bm.faces for k in (*[v.index for v in face.verts], face.material_index)]
    bm.free()
    assert len(f) <= (32 if distant else 78) * 4
    print(name, len(f)//4, 'triangles')
    return dict(p=p, f=f, c=palette)


models = {
    'silver-fir-verge': simplify('silver-fir', [6, 6, 6, 5, 5, 5, 5]),
    'wind-larch-verge': simplify('wind-larch', [1]*7),
    'silver-fir-grove': simplify('silver-fir', [12, 11, 10, 5], True),
    'wind-larch-grove': simplify('wind-larch', [2, 2, 2, 1], True),
}
dest = Path(os.environ['TERRAE_DIR']) / 'src/shared-scene/ride-verge-models.json'
dest.write_text(json.dumps(models, separators=(',', ':')) + '\n')
