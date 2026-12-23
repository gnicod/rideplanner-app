"""Blender source for the live village kit. From rideplanner run
blender -b --factory-startup --python tools/village-joinery.py
Set VILLAGE_BLEND to save an editable copy alongside the compact runtime export.
"""
from math import cos, sin, pi
import json
import os
from pathlib import Path
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
library = {}
paints = {}
for name, colour in zip(
    ['Stone', 'Shade', 'Paint', 'Highlight', 'Pot', 'Leaf', 'Bloom', 'Timber'],
    ['d9cdb5', '453f37', '5c7669', 'f3e5c7', 'aa5b42', '485e33', 'd2605d', '77533c']
):
    m = bpy.data.materials.new(name)
    m.diffuse_color = [pow(v / 255, 2.2) for v in bytes.fromhex(colour)] + [1]
    paints[name] = m

vertices, panels = [], []

def panel(x0, x1, z0, z1, depth, paint, top=None):
    """Metres from the sill centre. Outside faces Blender -Y."""
    i = len(vertices)
    d = depth if top is None else top
    vertices.extend([(x0, -depth, z0), (x1, -depth, z0), (x1, -d, z1), (x0, -d, z1)])
    panels.append(((i, i+1, i+2, i+3), paint))

def save(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], [face for face, _ in panels])
    for m in paints.values():
        mesh.materials.append(m)
    for p, (_, paint) in zip(mesh.polygons, panels):
        p.material_index = list(paints).index(paint)
    mesh.update()
    mesh.calc_loop_triangles()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location.x = len(library) * 2.6
    # Local right, up, outward. Triangle colour is a regional material slot.
    library[name] = dict(
        p=[[round(t, 3) for t in (v.co.x, v.co.z, -v.co.y)] for v in mesh.vertices],
        f=[[*t.vertices, t.material_index] for t in mesh.loop_triangles])
    vertices.clear()
    panels.clear()

# Relief stays within the 16 cm of the existing sill. The glass belongs to
# the house so the dusk shader can still light individual windows.
panel(-.607, .607, -.06, 1.37, .034, 'Stone')
panel(-.535, .535, -.02, 1.292, .054, 'Shade')
panel(-.675, .675, -.132, -.02, .16, 'Stone')
panel(-.675, .675, -.02, .016, .16, 'Highlight', .052)
panel(-.031, .031, 0, 1.25, .099, 'Highlight')
panel(-.5, .5, .765, .82, .103, 'Highlight')
save('casement')

for side in [-1, 1]:
    a, b = sorted([side * .606, side * 1.04])
    panel(a, b, -.015, 1.277, .066, 'Paint')
    for z in [.17, 1.02]:
        panel(a+.024, b-.024, z, z+.062, .082, 'Shade')
save('shutters')

panel(-.61, .61, -.24, -.006, .142, 'Pot', .16)
panel(-.65, .65, -.016, .043, .16, 'Shade')
for i, h in enumerate([.17, .245, .145]):
    x = -.58 + i * .38
    panel(x, x+.405, .022, h, .145, 'Leaf', .113)
    panel(x+.065, x+.245, h-.076, h+.036, .153, 'Bloom', .128)
save('planter')

panel(-.59, .59, -.09, 1.12, .028, 'Stone')
panel(-.49, .49, .008, 1.018, .049, 'Shade')
for i in range(5):
    panel(-.46, .46, .06+.19*i, .17+.19*i, .121, 'Timber', .052)
save('loft')

# Shallow Juliet balcony and iron uprights. Keep out of the street.
panel(-.84,.84,-.23,-.10,.16,'Stone')
for i in range(7):
    x = -.74 + i*.24
    panel(x,x+.04,-.1,.58,.149,'Shade')
panel(-.8,.8,.55,.615,.155,'Shade')
panel(-.61,.61,-.09,.05,.159,'Pot')
for x in [-.45,-.03,.39]:
    panel(x-.14,x+.16,.04,.235,.16,'Leaf')
    panel(x-.055,x+.105,.18,.29,.164,'Bloom')
save('balcon')

for i in range(6):
    x = -.74 + i*.25
    ink = 'Highlight' if i%2 else 'Paint'
    panel(x,x+.25,1.14,1.48,.16,ink,.04)
    panel(x,x+.25,1.01,1.15,.158,ink)
save('store')

for i in range(9):
    x=.72+(.075 if i%2 else 0)
    panel(x-.12,x+.13,-.46+i*.19,-.19+i*.19,.112,'Leaf')
    if i%3==0: panel(x,x+.12,-.4+i*.19,-.291+i*.19,.14,'Bloom')
save('ivy')

# A pair of plank doors in a stone arch. The reveal sits just proud
# of the 12 cm foundation. Keep every detail inside the existing sill.
for name, arch in [('portal', .66), ('lintel', 0.)]:
    h, radius = (1.66 if arch else 2.08), .81
    panel(-radius, radius, -.21, h, .128, 'Shade')
    for s in [-1, 1]:
        a, b = sorted([s*.012, s*.754])
        panel(a, b, -.17, h, .135, 'Timber')
        for x in [.24, .50]:
            panel(s*x-.009, s*x+.009, -.1, h, .139, 'Shade')
        a, b = sorted([s*.81, s*.986])
        for k in range(4):
            panel(a,b,h*k/4+.009,h*(k+1)/4-.009,.151,'Highlight' if k==1 else 'Stone')
        for y in [.34, 1.31]:
            a, b = sorted([s*.42, s*.75])
            panel(a, b, y, y+.061, .148, 'Shade')
        panel(s*.132-.038, s*.132+.038,.872,.978,.159,'Pot')
    if arch:
        for i in range(9):
            a, b = pi*i/9, pi*(i+1)/9
            def arc(t, r, lift, depth):
                return (cos(t)*r, -depth, h+sin(t)*lift)
            n = len(vertices)
            vertices.extend([(0,-.128,h), arc(a,radius,arch,.128), arc(b,radius,arch,.128)])
            panels.append(((n,n+1,n+2),'Shade'))
            lift = arch + (.24 if i==4 else .18)
            vertices.extend([arc(a,radius,arch,.146),arc(a,.986,lift,.154),
                             arc(b,.986,lift,.154),arc(b,radius,arch,.146)])
            panels.append(((n+3,n+4,n+5,n+6),'Highlight' if i in (1,4,7) else 'Stone'))
    else:
        panel(-1,1,h,h+.19,.156,'Stone')
        panel(-1,1,h+.19,h+.227,.16,'Highlight')
    save(name)

# A shuttered hayloft. The frame and slats sit on both short ends of
# the long Jura farms. Fit by the centre of the sill.
panel(-.76,.76,-.07,1.53,.031,'Stone')
panel(-.65,.65,.0,1.4,.052,'Shade')
for s in [-1,1]:
    a,b = sorted([s*.025,s*.57])
    panel(a,b,.055,1.34,.073,'Timber')
    for z in [.21,1.09]:
        panel(a,b,z,z+.08,.097,'Paint')
panel(-.84,.84,-.15,-.04,.159,'Highlight',.061)
panel(-.85,.85,1.5,1.63,.081,'Timber')
save('hayloft')

# Irregular evergreen growth behind a garden wall. Local X runs along
# the coping. Low dark facets and lighter crowns need no extra material.
def crown(x, y, radius, height, twist):
    n = len(vertices)
    for k in range(5):
        a = twist + 2*pi*k/5
        r = radius * (1 + .105*cos(k*8 + twist))
        vertices.append((x + r*cos(a), y - r*sin(a), height*(.56+.12*sin(2*a))))
    vertices.extend([(x-.11*radius,y,-.09), (x+.26*radius,y+.08*radius,height)])
    for k in range(5):
        a, b = n+k, n+(k+1)%5
        panels.append(((a,b,n+5),'Shade' if k%2 else 'Leaf'))
        panels.append(((b,a,n+6),'Paint' if k%3 else 'Leaf'))

crown(-.69,.02,.56,1.25,1.4)
crown(.015,-.09,.61,1.64,.58)
crown(.72,.04,.5,1.08,-1.34)
save('privet')

crown(-.8,0,.4,.92,.3)
crown(-.24,-.05,.48,1.25,.78)
crown(.52,.04,.48,2.4,1.6)
save('cypress')

path = Path(os.environ['TERRAE_DIR']) / 'src/shared/village-joinery.json'
path.write_text(json.dumps(library, separators=(',', ':')) + '\n')
if os.getenv('VILLAGE_BLEND'):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.environ['VILLAGE_BLEND'])
