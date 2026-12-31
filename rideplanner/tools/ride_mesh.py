"""Shared palette mesh writer for the editable Ride Blender collections."""
import bpy
import json
import os
from math import cos, sin, tau
from pathlib import Path


root = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
library = {}
palette = {}
points, faces, colours, parts = [], [], [], []



def face(indices, colour):
    if colour not in colours:
        colours.append(colour)
    faces.append((*indices, colours.index(colour)))


def loft(rows, colour, sides=4, angle=0, lamp=False):
    # Rows are x, height above ground, z, width, depth in metres.
    first = len(points)
    for x, y, z, w, d in rows:
        for i in range(sides):
            if sides == 4:
                u, v = [(-1,-1),(1,-1),(1,1),(-1,1)][i]
            else:
                u, v = cos(tau*i/sides), sin(tau*i/sides)
            points.append((x + w*u*cos(angle)/2 - d*v*sin(angle)/2, y,
                           z + w*u*sin(angle)/2 + d*v*cos(angle)/2))
    for j in range(len(rows)-1):
        for i in range(sides):
            a = first + j*sides + i
            b = first + j*sides + (i+1)%sides
            face((a, a+sides, b), colour)
            face((b, a+sides, b+sides), colour)
    top = first + (len(rows)-1)*sides
    for i in range(1,sides-1):
        face((first,first+i,first+i+1),colour)
        face((top,top+i+1,top+i),colour)
    if lamp:
        parts.append(['lamp',first,len(points)])


def box(x,y,z,w,h,d,c,taper=1,lamp=False):
    loft([(x,y,z,w,d),(x,y+h,z,w*taper,d*taper)],c,lamp=lamp)


def save(name, spacing=54):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for x,y,z in points], [], [f[:3] for f in faces])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (len(library)%3*spacing, -(len(library)//3)*(42 if spacing == 54 else spacing), 0)
    for c in colours:
        if c not in palette:
            mat = bpy.data.materials.new(c)
            mat.diffuse_color = [((int(c[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)] + [1]
            palette[c] = mat
        mesh.materials.append(palette[c])
    for tri, f in zip(mesh.polygons,faces):
        tri.material_index = f[3]
    if parts:
        for label,a,b in parts:
            group = obj.vertex_groups.get(label) or obj.vertex_groups.new(name=label)
            group.add(list(range(a,b)),1,'REPLACE')
    data = dict(p=[round(v,3) for p in points for v in p],
                f=[v for f in faces for v in f],c=colours.copy())
    if parts:
        data['parts'] = parts.copy()
    library[name] = data
    print(name,len(faces),'triangles')
    points.clear()
    faces.clear()
    colours.clear()
    parts.clear()


def export(collection, asset):
    packages = root.parent / 'packages'
    if asset == 'rider-accessories':
        package = packages / 'terrae-cycling'
    elif asset in {'ride-architecture', 'landscape-models', 'slope-models', 'journey-models',
                   'horizon-models', 'living-models', 'signature-models', 'latitude-models', 'classic-models'}:
        package = packages / 'terrae-worlds'
    else:
        package = Path(os.environ['TERRAE_DIR'])
    path = package / 'src/shared-scene' / (asset + '.json')
    path.write_text(json.dumps(library,separators=(',',':'))+'\n')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(root / (collection + '.blend')),compress=True)
