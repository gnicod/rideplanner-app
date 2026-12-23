"""Build the editable Ride kit and export triangulated, Y-up, metre-space meshes.
Run blender --background --factory-startup --python tools/ride-models.py
"""
from pathlib import Path
from math import sin, cos, tau
from random import Random
import json
import os
import bpy
import bmesh
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(621)
rand = rng.uniform
library = {}
inks = {}
wood, bark, leaf = '633e30', '934c32', 'ffffff'
cream, red, iron, light = 'ffefcb', 'bd4131', '254752', 'ffbd45'

def loft(rings, ink, n=8, phase=0, rough=0, scallop=0):
    """Irregular elliptical cross sections. Heights, radii, centre offsets."""
    off = len(vertices)
    for k, (z, rx, ry, x, y) in enumerate(rings):
        for i in range(n):
            angle = tau*i/n + phase
            r = rand(1-rough, 1+rough)
            tip = scallop if k == 1 and i % 2 else 0
            vertices.append((x+cos(angle)*rx*(r+tip), y+sin(angle)*ry*(r+tip), z-tip*rx))
        if k:
            for i in range(n):
                a, b = off+i, off+(i+1)%n
                faces.append(((a,b,b+n,a+n), ink))
            off += n
    faces.append((tuple(range(off,off+n)),ink))
    start = off - n*(len(rings)-1)
    faces.append((tuple(reversed(range(start,start+n))),ink))

def tube(a,b,r,s,ink,n=5):
    q = (Vector(b)-Vector(a)).to_track_quat('Z','Y')
    start = len(vertices)
    loft([(0,r,r,0,0),((Vector(b)-Vector(a)).length,s,s,0,0)],ink,n)
    for i in range(start,len(vertices)):
        vertices[i] = tuple(Vector(a)+q@Vector(vertices[i]))

# Parts remain editable vertex groups in Blender. Compact ranges preserve
# these exact joints and window bays when the WebGL mesh gets unindexed.
parts = []
def part(label, start):
    parts.append((label, start, len(vertices)))

def save(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],[f for f,_ in faces])
    palette = list(dict.fromkeys(c for _,c in faces))
    for c in palette:
        if c not in inks:
            m = bpy.data.materials.new(c)
            m.diffuse_color = [pow(v/255,2.2) for v in bytes.fromhex(c)] + [1]
            inks[c] = m
        mesh.materials.append(inks[c])
    for p,(_,c) in zip(mesh.polygons,faces):
        p.material_index = palette.index(c)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method='BEAUTY')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.location.x = len(library)*12
    library[name] = dict(p=[round(k,3) for v in mesh.vertices for k in (v.co.x,v.co.z,-v.co.y)],
                         f=[k for p in mesh.polygons for k in (*p.vertices,p.material_index)], c=palette)
    if parts:
        for label, start, end in parts:
            group = obj.vertex_groups.new(name=label)
            group.add(list(range(start,end)),1,'REPLACE')
        library[name]['parts'] = list(parts)
        parts.clear()
    print(name,len(mesh.polygons),'triangles')
    vertices.clear()
    faces.clear()

vertices,faces = [],[]
# A stone pine on a wind-exposed road. Separate pads leave windows between
# crooked limbs. The high tips trail away from the prevailing wind.
def umbrella():
    loft([(-1,.4,.36,0,0),(.38,.34,.29,.12,.02),(2.32,.27,.25,.58,-.12),
          (3.95,.22,.21,1.35,.04),(5.15,.15,.13,1.91,.37),(7.7,.07,.07,2.52,.14)],'744433',6)
    def pad(x,y,z,r,h,angle):
        # A low, dark skirt and a shallow raised ridge. All the white faces
        # are painted in the tree shader, including seasonal recolouring.
        if r < 2:
            loft([(z-h*.54,r*.42,r*.35,x-.11,y),(z-h*.06,r,r*.86,x,y),
                  (z+h*.54,r*.37,r*.29,x+.27,y+.07)],leaf,4 if r < 1 else 5,angle,.17)
            return
        loft([(z-h*.54,r*.42,r*.35,x-.11,y),
              (z-h*.22,r,r*.86,x,y),
              (z+h*.34,r*.82,r*.68,x+.09,y),
              (z+h*.54,r*.32,r*.29,x+.27,y+.07)],leaf,5,angle,.17)
    for i,(x,y,z,r) in enumerate([
        (-.32,.75,6.43,1.52),(1.72,-2.61,6.6,1.58),(4.5,1.79,6.99,1.63),
        (.57,-1.36,7.24,1.72),(2.05,2.21,7.5,1.85),(4.91,-.76,7.54,1.72),
        (3.23,-1.92,7.97,1.68)]):
        a = i*2.4
        joint = (1.35+.56*min(i/4,1),.04+.33*min(i/4,1),3.95+i*.29)
        fork = (x*.65+.63,y*.69,z-1.42)
        bud = (x+.12,y,z-.18)
        tube(joint,fork,.17,.098,'764431',4)
        tube(fork,bud,.107,.041,'99583b',4)
        pad(x,y,z,r,1.68,a)
        dx,dy = .97*cos(a+.68),.98*sin(a+.68)
        tube(fork,(x+dx,y+dy,z-.61),.077,.026,'834731',3)
        pad(x+dx,y+dy,z-.46,.91,1.03,a+.37)
    pad(2.58,.29,8.05,2.42,1.76,.41)
    pad(1.02,.16,7.84,1.44,1.42,.84)
    # Keep both the original 9 m tip and the placement radius.
    top=max(v[2] for v in vertices)
    for i,(x,y,z) in enumerate(vertices):
        scale=min(1.,6.95/max(.01,(x*x+y*y)**.5))
        vertices[i]=(x*scale,y*scale,z*9/top)
    save('parasol')

# The rest of the kit predates per-model seeds. Preserve its exact stream
# (28 trunk samples, seven 49-sample fans and 40 samples for the old cap).
umbrella()
rng.seed(621)
for _ in range(28 + 7*49 + 40):
    rng.random()


def whorl(x, y, z, radius, height, n, turn, wind=0):
    """Fold a whorl into tapered sprays with short, high notches between them.
    Keep the old loft's three random samples per spoke for the remaining kit.
    Each skirt closes against the leader, including on the leeward side.
    """
    base = len(vertices)
    vertices.extend([(x,y,z-.19*radius), (x+.13*wind,y,height)])
    for i in range(n):
        angle = turn + tau*(i+rand(-.14,.14))/n
        length = radius*rand(.78,1.12)*(1+.22*wind*cos(angle))
        # Shorter sprays on the sheltered face and irregular gaps in
        # the skirt. The coarse tree uses the same wind direction.
        droop = rand(.08,.38)
        shelter = .5+.5*cos(angle*2.0+turn*.47)
        length *= .77+.23*shelter
        droop += .12*(1-shelter)
        notch = .36+.29*shelter
        for a,r,h in [(angle, length, z-droop*length),
                      (angle+tau*.46/n, length*notch, z+(.07+.19*shelter)*length)]:
            vertices.append((x+r*cos(a), y+r*sin(a), h))
    for j in range(2*n):
        a,b = base+2+j,base+2+(j+1)%(2*n)
        faces.append(((base,b,a),leaf))
        faces.append(((base+1,a,b),leaf))

tube((0,0,-1),(0,0,9),.29,.07,wood,7)
for i in range(6):
    z = 1.65 + 1.35*i
    r = 2.08 - .221*i
    whorl(0,0,z,r*1.11,z+2.6,12,i*1.14,.18)
save('spruce')

# Broadleaf scaffold, retained when the seasonal shader sheds the canopy.
loft([(-.6,.47,.4,0,0),(1.4,.33,.31,.06,0),(3.1,.26,.23,-.17,.09),(6.6,.13,.12,.17,.08)],wood,6)
for i in range(8):
    a = 2.4*i
    r = 2.35-i*.11
    x,y = r*cos(a),r*sin(a)
    h = 4.1 + .39*i
    tube((-.13,.06,2.4+i*.27),(x,y,h),.17,.065,bark,4)
    for j in [-1,1]:
        tube((x,y,h),(1.27*x+j*.53,1.21*y-j*.45,h+1.24),.079,.02,wood,3)
    loft([(h-.74,.54,.48,x,y),(h+.04,1.57,1.52,x,y),(h+1.22,1.41,1.26,x-.21,y),(h+1.74,.56,.58,x-.33,y)],leaf,6,a,.17)
save('broadleaf')

# Sedimentary ledges and an offset, eroded summit
for i in range(3):
    x,y = [(0,0),(.46,.22),(-.51,-.14)][i]
    h = [1,.64,.48][i]
    r = [.72,.47,.45][i]
    loft([(z*h,r*w,r*w*.96,x+z*.13,y) for z,w in [(-.45,1.13),(.23,1.05),(.26,.94),(.31,1),(.67,.89),(.86,.81),(.98,.48),(1,.22)]], 'ffffff', 8, i, .105)
save('crag')

for z,z2,r,r2,c in [(-3,1,4,4,wood),(1,12,3.6,2.65,cream),(12,15,2.65,2.4,red),(15,19,2.4,2.12,cream),
                    (19,19.8,2.2,3.3,iron),(19.8,20.2,3.3,3.3,iron),(20,21,2.2,2.1,red),(21,24,1.9,1.9,light),
                    (24,25.9,2.6,.22,red),(25.9,27,.14,.08,iron)]:
    tube((0,0,z),(0,0,z2),r,r2,c,14)
for i in range(14):
    a,b = tau*i/14,tau*(i+1)/14
    x,y = cos(a),sin(a)
    tube((3*x,3*y,20),(3*x,3*y,21.3),.06,.06,iron)
    tube((3*x,3*y,21.3),(3*cos(b),3*sin(b),21.3),.07,.07,iron)
    tube((1.9*x,1.9*y,21),(1.9*x,1.9*y,24),.085,.085,iron)
    if i%3==0:
        for j in range(3):
            r = 3.42-j*.46
            tube((r*x,r*y,3+j*5),(r*x,r*y,4.6+j*5),.44,.38,iron)
save('beacon')

for i in range(9):
    x,y,h = rand(-.36,.36),rand(-.24,.24),rand(.18,.62)
    loft([(-.18,.05,.05,0,0),(.08,.07,.065,x*.52,y*.52),(h,.006,.003,x,y)],'668535',3,i)
    if i%2==0:
        loft([(h-.09,.02,.02,x,y),(h,.09,.09,x,y),(h+.03,.041,.045,x,y)], [cream,'ff7044','ffcb42'][i%3],5,i,.2)
save('blooms')

# Pale river red gum with a forked trunk and hanging, open foliage.
loft([(-1,.52,.49,0,0),(2,.34,.31,.26,0),(4,.27,.25,-.28,.14),(7,.14,.12,.6,.35)],'d3bb94',7)
for i in range(6):
    a = 2.4*i
    x,y = (3.4-.23*i)*cos(a),(3.4-.23*i)*sin(a)
    h = 5.3+.89*i
    tube((-.1,.1,3.2+i*.55),(x,y,h-1),.2,.085,'e3d1a7',5)
    for k in [-1,1]:
        u,v = x+k*.76,y+k*.54
        tube((x,y,h-1),(u,v,h),.09,.042,'d8c398',4)
        loft([(h-1.25,.25,.3,u,v),(h,1.39,1.26,u,v),(h+.85,.75,.66,u,v)],leaf,6,a,.24)
save('gum')

# Black-faced sheep, dimensions in metres.
for x in [-.35,.35]:
    for y in [-.18,.18]:
        tube((x,y,-.09),(x,y,.6),.046,.072,'3c3431',4)
loft([(.34,.38,.21,0,0),(.63,.63,.36,0,0),(.92,.47,.25,0,0)],'fff1d2',9,.12,.06)
neck_start=len(vertices)
tube((.42,0,.79),(.78,0,.61),.22,.13,'413935',7)
for y in [-.3,.3]:
    tube((.55,0,.86),(.54,y,.82),.065,.047,'312c30',4)
part('head',neck_start)
save('sheep')

# Masonry arch bay. Local X runs along the parapet. Deep piers seat in the dale.
def block(x,y,z,w,d,h,ink):
    loft([(z-h/2,w*.7071,d*.7071,x,y),(z+h/2,w*.7071,d*.7071,x,y)],ink,4,tau/8)
block(-9,0,-6,3.08,6,32,'817665')
for i in range(16):
    offset = len(vertices)
    for y in [-3,3]:
        for j in [i,i+1]:
            a = tau*j/32
            vertices.extend([(7.5*cos(a),y,10+7.5*sin(a)),(7.5*cos(a),y,19)])
    for f in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]:
        faces.append((tuple(offset+j for j in f),'a69882' if i%2 else 'b2a288'))
block(-9,0,14.5,3.01,6,9,'948574')
block(0,0,19.5,18,6.6,1,'655e56')
block(0,0,20.45,18,6.1,.9,'ab9c81')
save('arch')

def pane(*args):
    start=len(vertices)
    block(*args)
    part('pane',start)

# Jura timber chalet with a steep tiled gable, balcony and dormer shutters.
block(0,0,.25,9,7,6.5,'eee3c5')
block(0,0,4,9,7,1.7,'855538')
for sign in [-1,1]:
    off=len(vertices)
    block(0,0,0,6.4,8.5,.33,'8b3d2c')
    for j in range(off,len(vertices)):
        x,y,z=vertices[j]
        vertices[j]=(x*.819+sign*2.52,y,5.86-sign*x*.574+z)
    block(0,sign*3.93,2.4,9.3,1.1,.24,wood)
    block(0,sign*4.38,3.2,9.3,.14,.13,wood)
    for i in range(-8,9):
        block(i*.54,sign*4.38,2.8,.1,.1,.8,wood)
    for x in [-3,0,3]:
        for z in [1.1,3.6]:
            pane(x,sign*3.53,z,1.35,.13,1.4,'254352')
            block(x,sign*3.62,z,.09,.08,1.4,cream)
        pane(sign*4.51,x,2.1,.1,1,1.48,'254352')
loft([(4.7,6.3,4.92,0,0),(7.54,.06,4.92,0,0)],wood,4,tau/8)
block(2,1,6.8,.72,.72,2.8,'987465')
save('chalet')

# Grove kit. White faces take the existing biome and season instance colours.
def plume(x,y,h,r,depth,phase=0):
    loft([(h-depth,r*.38,r*.36,x,y),(h,r,r*.86,x,y),
          (h+depth*.79,r*.55,r*.57,x+.11*r,y)],leaf,6,phase,.16)

# Cypress with a single narrow spire and leafy, overlapping side shoots.
state = rng.getstate()
tube((0,0,-.8),(0,0,3),.2,.09,wood,6)
loft([(.75,.35,.32,0,0),(2,.92,.82,0,0),(5,1.02,.86,0,0),
      (7.4,.72,.69,.08,0),(9.8,.05,.06,.17,0)],leaf,7,.2,.11)
for i in range(6):
    a=i*2.4
    x,y=.63*cos(a),.63*sin(a)
    h=1.5+i*.86
    loft([(h,.15,.13,x,y),(h+.74,.46,.44,x,y),(h+2.7,.09,.08,x*.92,y*.92)],leaf,5,a,.11)
save('cypress')
rng.setstate(state)
for name,tiers,spread in [('larch',7,2.1),('fir',5,2.65)]:
    tube((0,0,-.8),(0,0,9.2),.23,.06,wood,6)
    for i in range(tiers):
        a=i*2.4
        z=1.15+i*7/tiers
        r=spread*(1-i*.66/tiers)
        if name=='larch':
            tube((0,0,z),(r*cos(a),r*sin(a),z+.53),.09,.025,wood,4)
        whorl(0,0,z+.22,r,z+3.1,9,a,.56 if name == 'larch' else .08)
    save(name)

# Low wind-pruned forms, columnar river trees and drooping wetland crowns.
for name,r,h,n,trunk,ink in [
    ('olive',2,4,6,1.1,'80654a'),('holm-oak',3,7,7,2,wood),
    ('cork-oak',3.4,7,6,2.4,'ba5c39'),('poplar',1.45,15,9,3,wood),
    ('willow',2.2,5.5,8,2,wood),('birch',2,10,7,3,'ead9c5'),
    ('shrub',.74,.84,4,.13,wood),('hedge',1.32,2,5,.31,wood),
    ('garrigue',.96,1.2,5,.22,wood),('tamarisk',2,4,6,.86,wood),
    ('acacia',3.5,5,7,2,wood),('baobab',3,8,6,4.7,'98654e'),
    ('tropical',4.6,16,8,7,'625035')]:
    column=name in ('poplar','birch')
    fat=name=='baobab'
    rad=1.25 if fat else min(r*.19,.34)
    loft([(-.48,rad*1.35,rad*1.3,0,0),(trunk*.64,rad,rad,.07,0),
          (h*.88 if column else trunk*1.12,rad*.66,rad*.67,0,0)],ink,7)
    for i in range(n):
        a=i*2.4
        x,y=r*.56*cos(a),r*.56*sin(a)
        z=trunk+(h-trunk)*i/n if column else h*(.76+rand(-.07,.08))
        depth=h*.22
        if name=='willow': depth=2.23
        if name=='acacia': depth=.67
        if fat: depth=1.05
        if name in ('shrub','garrigue','hedge'): depth=h*.47
        if column: depth=h*.18
        if name=='birch':
            tube((0,0,z),(.035,0,z+.11),rad*.86,rad*.8,'463834',5)
        tube((0,0,z-1.6 if column else trunk*.76),(x,y,z),rad*(.16 if fat else .51),rad*.17,ink,4)
        plume(x,y,z,r*(.39 if name=='willow' else .58),depth,a)
    save(name)

for name in ['palm','date-palm']:
    lean=.83 if name=='palm' else .08
    loft([(-.75,.41,.38,0,0),(3,.24,.25,lean,0),(8.7,.3,.28,lean,0),(9,.42,.46,lean,0)],'926044',7)
    for i in range(13):
        a=i*2.4
        x,y=cos(a),sin(a)
        reach=3.4-i*.15
        h=8.5+i*.21
        tube((lean,0,9),(lean+x*reach*.52,y*reach*.52,h+.68),.09,.32,leaf,4)
        tube((lean+x*reach*.52,y*reach*.52,h+.68),(lean+x*reach,y*reach,h-.74),.32,.022,leaf,4)
    save(name)

tube((0,0,-.4),(0,0,7),.34,.27,leaf,8)
for i in [-1,1]:
    h=2.3+i*.72
    tube((0,0,h),(i*.93,0,h+.5),.24,.23,leaf,7)
    tube((i*.93,0,h+.5),(i*.93,0,h+2.42),.23,.17,leaf,7)
save('saguaro')

# Treeless slopes. Stay within the 80-triangle outcrop budget.
for x,y,h,r in [(-.32,0,.68,.58),(.46,.19,.41,.43),(.05,-.44,.27,.39)]:
    loft([(-.53,r,r,x,y),(h*.42,r*.93,r*.9,x-.03,y),(h,r*.36,r*.47,x+.13,y+.09)],leaf,5,.15,.31)
save('basalt')
for x,y,h in [(-.35,0,.78),(.33,.2,.43),(.12,-.38,.26)]:
    loft([(-.55,.69,.52,x,y),(h*.44,.53,.42,x,y),(h,.16,.17,x+.27,y)],leaf,5,.52,.21)
save('scree')

# 4 m dry stone module, recessed mortar, chipped faces and coping.
stone_rng=Random(226)
block(0,0,.16,4.14,.47,.94,'8e7263')
for course,n in enumerate([6,7,5]):
    left=-2.045
    for i in range(n):
        right=2.045 if i==n-1 else -2.045+4.09*(i+1)/n+stone_rng.uniform(-.11,.11)
        h=.27 if course!=2 else .16
        z=.09+.28*course
        w=right-left-.013
        x=(right+left)*.5
        d=.295+stone_rng.uniform(-.02,.02) if course!=2 else .35
        ink=stone_rng.choice(['c5a68e','deb993','e3c9b0','bd9981','cfb29a']) if course!=2 else 'f3d9b4'
        loft([(z-h*.5,w*.66,d*1.25,x,0),(z-h*.24,w*.705,d*1.41,x,0),
              (z+h*.34,w*.7,d*1.4,x+.012,0),(z+h*.5,w*.63,d*1.31,x,0)],ink,4,tau/8,.035)
        left=right
save('parapet')

# Val d'Oro: a shuttered locanda and a watch house with an open loggia.
# Negative local Y faces the street. Footings sit inside the hillside.
for tower in [False, True]:
    w, d, h = (5.6, 5.2, 8.6) if tower else (8.4, 6, 6.4)
    plaster, shutters = ('e4bb83','3d6966') if tower else ('ffe0aa','41786b')
    block(0,0,-.55,w+.18,d+.18,2.4,'a87c5d')
    block(0,0,h/2+.24,w,d,h-.48,plaster)
    block(0,0,.7,w+.28,d+.28,.23,'f1cc98')
    for sign in (-1,1):
        for row in range(3 if tower else 2):
            z = 2.0+2.55*row
            for x in ([-1.42,1.42] if tower else [-2.7,0,2.7]):
                if not tower and row == 0 and x == 0:
                    block(0,sign*(d/2+.06),1.48,1.52,.17,2.82,wood)
                    block(0,sign*(d/2+.17),2.93,1.96,.32,.21,cream)
                    continue
                pane(x,sign*(d/2+.05),z,.82,.16,1.32,'233744')
                block(x,sign*(d/2+.14),z-.72,1.21,.38,.16,cream)
                for wing in (-1,1):
                    block(x+wing*.64,sign*(d/2+.09),z,.38,.15,1.34,shutters)
            pane(sign*(w/2+.05),0,z,.15,.86,1.26,'303c42')
    if tower:
        block(0,0,h,w+.6,d+.6,.3,cream)
        for x in (-2.47,0,2.47):
            for y in (-2.24,2.24):
                block(x,y,h+1,.45,.5,2,plaster)
        h += 2
    else:
        block(0,-3.44,3.54,5.9,1.24,.26,'c79d75')
        for k in range(-7,8):
            block(k*.4,-4,4,.065,.09,1,iron)
        block(0,-4,4.52,5.78,.11,.13,wood)
        for x in [-2,1.9]:
            block(x,-3.88,3.91,1.15,.42,.3,'b84e38')
            loft([(4,.52,.22,x,-3.88),(4.33,.68,.32,x,-3.88),(4.52,.31,.14,x,-3.88)],'c53058',7)
        block(2.4,1.4,h+.94,.75,.66,2.6,plaster)
        block(2.4,1.4,h+2.27,1,.93,.18,'8b473a')
    block(0,0,h,w+.8,d+.8,.28,'844336')
    loft([(h+.12,(w+.96)*.7071,(d+.96)*.7071,0,0),
          (h+1.6,.18 if tower else 3.14,.18,0,0)],'ce6640',4,tau/8)
    save('casa_torre' if tower else 'locanda')

# Preserve the regional differences even at low resolution. The forestry
# placement envelope normalises these crowns to the local species height.
for name, radius, height, fork, count in [
    ('oak',4.2,9,2.4,8), ('beech',3.4,10.5,4.2,7),
    ('chestnut',4,9.5,2.0,7), ('pine',2.8,10,5.6,6)]:
    trunk = '928579' if name == 'beech' else '874831' if name == 'pine' else '634839'
    thick = .46 if name == 'oak' else .30
    loft([(-.82,thick*1.6,thick*1.4,0,0),(fork*.6,thick,thick,.14,0),
          (fork,thick*.82,thick*.78,-.13,.1),(height*.86,.09,.08,.23,.09)],trunk,6)
    for i in range(count):
        a = i*2.4
        reach = radius*(.66-.28*i/count)
        x,y = reach*cos(a),reach*sin(a)
        z = fork + (height-fork)*(.40+.49*i/count)
        if name == 'oak':
            z += .8*sin(a)
        if name == 'chestnut':
            z = height*.68 + .78*cos(a*3)
        elbow = (x*.65,y*.65,z-.92)
        tube((0,0,fork+i*.19),elbow,thick*.48,.105,trunk,4)
        tube(elbow,(x,y,z),.115,.05,trunk,4)
        plume(x,y,z,radius*(.54 if name == 'pine' else .64),.94 if name == 'pine' else 1.94,a)
    plume(0,0,height-.92,radius*.61,1.36,.1)
    save(name)

# Two filled triangular sails, short cabin and a dark waterline.
loft([(-.54,3.8,.82,0,0),(.38,5.2,1.45,.16,0),(.65,5.6,1.55,.18,0)],'193451',8)
loft([(.65,5.6,1.55,.18,0),(.94,5.72,1.62,.24,0)],cream,8)
block(-.8,0,.92,3.2,1.74,.81,'fff3d4')
tube((.3,0,.86),(.3,0,14.4),.12,.06,iron)
for dx,top,colour in [(-4.75,14.05,'fffaf0'),(4.5,11.38,'ffd2a1')]:
    loft([(2.2,abs(dx)*.5,.23,.3+dx*.5,0),
          (top,.05,.04,.3+dx*.045,0)],colour,4)
save('sloop')

# Paint kit (ride-biomes concept frames): explicit colours, instance colour white.
def gable(x,y,z,w,d,h,ink,over=.4):
    """A pitched roof along X: eaves at z, ridge h above, overhanging the walls."""
    w2,d2 = w/2+over,d/2+over
    o = len(vertices)
    vertices.extend([(x-w2,y-d2,z),(x+w2,y-d2,z),(x+w2,y+d2,z),(x-w2,y+d2,z),(x-w2,y,z+h),(x+w2,y,z+h)])
    for f in [(0,1,5,4),(2,3,4,5),(0,4,3),(1,2,5),(0,3,2,1)]:
        faces.append((tuple(o+j for j in f),ink))

def hip(x,y,z,w,d,h,ink,over=.45):
    o = len(vertices)
    w2,d2 = w/2+over,d/2+over
    vertices.extend([(x-w2,y-d2,z),(x+w2,y-d2,z),(x+w2,y+d2,z),(x-w2,y+d2,z),(x-w2*.35,y,z+h),(x+w2*.35,y,z+h)])
    for f in [(0,1,5,4),(2,3,4,5),(0,4,3),(1,2,5),(0,3,2,1)]:
        faces.append((tuple(o+j for j in f),ink))

# Jura hay barn: dark timber boarding on a stone plinth, an open bay of hay, a long red-brown roof
block(0,0,.4,10,7,.8,'b9ab90')
for i in range(-9,10):
    block(i*.52,-3.5,2.8,.5,.16,4.2,'7b4b2d' if i%2 else '6c4028')
    block(i*.52,3.5,2.8,.5,.16,4.2,'7b4b2d' if i%3 else '6c4028')
for sign in [-1,1]:
    block(sign*5,0,2.8,.16,7,4.2,'71452a')
    o=len(vertices)
    vertices.extend([(sign*5.02,-3.6,4.9),(sign*5.02,3.6,4.9),(sign*5.02,0,7.2)])
    faces.append(((o,o+1,o+2) if sign>0 else (o+2,o+1,o),'6c4028'))
block(-1.6,-3.62,2.2,3.2,.1,2.8,'3a2618')
block(-1.6,-3.5,1.9,2.9,.4,2,'e8c35a')
gable(0,0,4.9,10,7.2,2.3,'a24a2c',.6)
save('barn')

# Montbéliarde cow: red pied coat, white head and legs, a little over 2 m long
for x in [-.62,.62]:
    for y in [-.22,.22]:
        tube((x,y,0),(x,y,.78),.07,.09,'f3eee2',4)
loft([(.72,.36,.42,0,0),(1.0,.5,.55,0,0),(1.32,.42,.5,0,0),(1.48,.24,.3,0,0)],'b4552c',8,.2,.06)
tube((.9,0,1.25),(1.2,0,1.32),.3,.26,'f6f1e6',6)
tube((1.18,0,1.32),(1.42,0,1.02),.2,.13,'f6f1e6',6)
for y in [-.14,.14]:
    tube((1.18,y,1.48),(1.18,y*2.2,1.64),.03,.015,'efe6cf',3)
block(-.15,0,1.36,.6,.86,.3,'f6f1e6')
tube((-.9,0,1.3),(-1.0,0,.6),.04,.03,'4a2a1c',3)
save('cow')

# Whitewashed Mediterranean house: terracotta hipped roof, green shutters, a striped awning, geraniums
block(0,0,3,8,6,6.4,'fbf5e8')
block(0,0,.25,8.1,6.1,.5,'d9cbb0')
hip(0,0,6.2,8,6,1.7,'c65f3a')
for x in [-2.6,0,2.6]:
    pane(x,-3.03,4.5,1,.08,1.5,'2f6a3d')
    block(x,-3.06,4.5,.08,.04,1.5,'f6efdc')
for x in [-2.6,2.6]:
    pane(x,-3.03,1.6,1,.08,1.5,'2f6a3d')
block(0,-3.03,1.3,1.1,.08,2.4,'285c3a')
for i in range(8):
    o=len(vertices)
    x0,x1 = -2*(1)+i*.5-2+1.1, -2+i*.5-2+1.1+.5
    x0,x1 = -2+i*.5, -2+i*.5+.5
    vertices.extend([(x0,-3.05,3.05),(x1,-3.05,3.05),(x1,-4.6,2.45),(x0,-4.6,2.45)])
    faces.append(((o,o+1,o+2,o+3),'2f6fae' if i%2 else 'f5f4ef'))
    faces.append(((o+3,o+2,o+1,o),'2f6fae' if i%2 else 'f5f4ef'))
for x in [-3.6,3.6]:
    loft([(0,.32,.32,x,-3.4),(.5,.4,.4,x,-3.4)],'c9653c',6)
    loft([(.5,.38,.38,x,-3.4),(.95,.3,.3,x,-3.4)],'d8345f',6,.3,.2)
save('house')

# Catalan llaüt: white hull, a blue band, red antifouling, a small wheelhouse and a mast
loft([(-.5,.05,.05,0,0),(0,1.0,.9,0,0),(.55,1.15,1.05,0,0)],'b23a2e',8,tau/16)
o=len(vertices)
for i in range(8):
    pass
loft([(.55,1.15,1.05,0,0),(1.05,1.25,1.12,0,0)],'f6f3ea',8,tau/16)
loft([(1.05,1.25,1.12,0,0),(1.25,1.22,1.1,0,0)],'2a5ea8',8,tau/16)
for j in range(len(vertices)):
    x,y,z = vertices[j]
    vertices[j] = (x*2.6 if True else x, y*.95, z + .25*abs(x*2.6)**2/10)
block(-.6,0,1.75,1.4,1.1,1,'f6f3ea')
block(-.6,0,2.3,1.6,1.3,.12,'2a5ea8')
tube((.9,0,1.2),(.9,0,5.2),.06,.04,'7a5a3c',4)
save('boat')

# Comtois church tower: pale stone shaft, belfry openings, the imperial zinc dome and lantern
block(0,0,6,3.2,3.2,12,'ece2c8')
for a in range(4):
    x,y = [(0,-1.62),(1.62,0),(0,1.62),(-1.62,0)][a]
    block(x,y,10.4,.7 if y else .08,.08 if y else .7,1.6,'3b3a3a')
block(0,0,12.1,3.5,3.5,.3,'d9cdb0')
loft([(12.2,2.0,2.0,0,0),(13.4,2.25,2.25,0,0),(14.8,1.1,1.1,0,0),(15.3,.45,.45,0,0),(16.6,.3,.3,0,0),(17.6,.05,.05,0,0)],'73868d',8,tau/16)
save('tower')

# Verge grass clump: a fan of planar blades, white so it takes the instance colour
for i in range(7):
    a = tau*i/7 + rand(-.2,.2)
    lean = rand(.18,.38)
    h = rand(.38,.6)
    o = len(vertices)
    x,y = cos(a),sin(a)
    vertices.extend([(-y*.06,x*.06,0),(y*.06,-x*.06,0),(x*lean,y*lean,h)])
    faces.append(((o,o+1,o+2),leaf))
    faces.append(((o+2,o+1,o),leaf))
save('tuft')

# --- Hero landforms (the concept frames' far set pieces). Coarse faceted heightfields, metres, X along the
# piece, Y depth (+Y toward the road), Z up; each face is painted by its height and steepness.
def relief(xs, ys, h, paint, skirt=-4):
    """A heightfield over the xs x ys lattice with a skirt down to `skirt`; paint(cz, steep, cx, cy) -> ink"""
    nx, ny = len(xs), len(ys)
    off = len(vertices)
    for y in ys:
        for x in xs:
            vertices.append((x, y, h(x, y)))
    for j in range(ny - 1):
        for i in range(nx - 1):
            a, b, c, d = off+j*nx+i, off+j*nx+i+1, off+(j+1)*nx+i+1, off+(j+1)*nx+i
            for tri in ((a, b, c), (a, c, d)) if (i + j) % 2 else ((a, b, d), (b, c, d)):
                p = [Vector(vertices[k]) for k in tri]
                n = (p[1]-p[0]).cross(p[2]-p[0]).normalized()
                cz = sum(q.z for q in p)/3
                faces.append((tri, paint(cz, 1-abs(n.z), sum(q.x for q in p)/3, sum(q.y for q in p)/3)))
    # Skirt round the rim so a piece set on uneven ground shows no gap
    rim = [off+i for i in range(nx)] + [off+j*nx+nx-1 for j in range(1, ny)] + [off+(ny-1)*nx+i for i in range(nx-2, -1, -1)] + [off+j*nx for j in range(ny-2, 0, -1)]
    base = len(vertices)
    for k in rim:
        x, y, _ = vertices[k]
        vertices.append((x, y, skirt))
    for i in range(len(rim)):
        a, b = rim[i], rim[(i+1) % len(rim)]
        faces.append(((b, a, base+i, base+(i+1) % len(rim)), paint(0, 1, 0, 0)))

def jit(x, y, k):
    return sin(x*12.9898 + y*78.233 + k)*43758.5453 % 1 - .5

# Snow range: three ridged summits, violet rock, snow on the high gentle faces, dark wood below
def peak_h(x, y):
    h = 0
    for cx, cy, top, r in [(-260, 40, 620, 420), (60, -60, 820, 470), (330, 20, 560, 380)]:
        d = ((x-cx)**2 + ((y-cy)*1.25)**2) ** .5
        ridge = abs(sin((x-cx)*.012 + cy)) * 60
        h = max(h, top * max(0, 1 - d/r) ** 1.25 - ridge * max(0, 1 - d/r))
    return max(0, h + jit(x, y, 1) * 38)
def peak_ink(cz, steep, cx, cy):
    if cz > 380 and steep < .72: return 'f3f5fb'
    if cz > 470: return 'dfe4f2' if steep < .8 else '8d87a8'
    if cz < 120 and steep < .6: return '3f6a4a'
    return ['8a83a3', '7b7898', '9a8ea6'][int(cz/90) % 3]
relief([-640 + 64*i for i in range(21)], [-420 + 70*i for i in range(13)], peak_h, peak_ink)
save('snowrange')

# Limestone escarpment (Jura, the Catalan cingles, Amalfi): a wooded plateau, a pale wall in beds and ledges, a green talus
def esc_y(y):
    return [(-260, 1), (-60, 1), (-8, .99), (0, .97), (3, .62), (8, .58), (11, .27), (30, .17), (110, .05), (200, 0)]
ESC_Y = [p[0] for p in esc_y(0)]
def esc_h(x, y):
    prof = dict(esc_y(0))[y]
    top = 190 + 30*sin(x*.011) + 12*sin(x*.031 + 1) + jit(x, 0, 2)*10
    return max(0, prof * top + (jit(x, y, 3)*6 if y < -8 or y > 18 else 0))
def esc_ink(cz, steep, cx, cy):
    if steep > .7:
        return ['f1e8d2', 'e4d6b6', 'ece0c4', 'd9c7a2'][int(cz/17) % 4]
    if cy < -4: return '3f7046' if jit(cx, cy, 4) > -.2 else '4d7f4b'
    if cy < 10: return 'b9b28f'
    return '5f8f48' if cz > 14 else '7aa250'
relief([-480 + 30*i for i in range(33)], ESC_Y, esc_h, esc_ink)
save('escarpment')

# Monolith (Uluru, the outback's domes): a long loaf with sheer fluted flanks, red ochre in bands, a paler rounded top
def mono_h(x, y):
    e = ((x/330)**2 + (y/110)**2) ** .5
    flute = .06 * abs(sin(x*.07)) if e > .8 else 0
    return max(0, 96 * min(1, (1.08 - e) * 5) ** .45 * (1 - .18*e*e) * (1 - flute) + jit(x, y, 5)*2.5) if e < 1.08 else 0
def mono_ink(cz, steep, cx, cy):
    if cz < 2: return 'c86a3e'
    if steep < .45: return 'd9764a' if cz > 60 else 'cf6a3f'
    return ['b84a2c', 'c4552f', 'a9432a'][int(cz/9) % 3]
relief([-360 + 24*i for i in range(31)], [-130 + 20*i for i in range(14)], mono_h, mono_ink, skirt=-2)
save('monolith')

# Mesa (the outback skyline, the meseta's cerros): a flat cap rock, a sheer banded rim, a long red talus apron
def mesa_h(x, y):
    e = max(abs(x)/420, abs(y)/120 * 1.0)
    e = e + jit(x, y, 6) * .05
    if e < .8: return 58 + jit(x, y, 7)*3
    if e < .86: return 58 - (e-.8)/.06*30
    return max(0, 28 * (1 - (e-.86)/.3))
def mesa_ink(cz, steep, cx, cy):
    if cz > 55 and steep < .5: return 'b8573a'
    if steep > .6: return ['d0683f', 'e08a55', 'c05a36'][int(cz/8) % 3]
    return 'c9744a' if cz > 10 else 'd58a55'
relief([-560 + 28*i for i in range(41)], [-170 + 20*i for i in range(18)], mesa_h, mesa_ink, skirt=-2)
save('mesa')

# Dolomite towers (Tre Cime): three sheer spires on a pale scree cone, warm rock in beds
def tw_h(x, y):
    h = max(0, 90 * (1 - ((x/320)**2 + (y/160)**2) ** .5))
    for cx, top, r in [(-140, 400, 78), (0, 500, 92), (140, 380, 72)]:
        # Squarish towers: between round and square, sheer, with a small summit dome and a ledge at two thirds
        dx, dy = abs(x-cx), abs(y)*1.05
        d = (dx**4 + dy**4) ** .25 * .7 + max(dx, dy) * .3
        if d < r:
            q = 1 - (d/r)**8
            ledge = 1 if d < r*.82 else .9
            h = max(h, 90 + (top - 90) * q * ledge)
    return h + jit(x, y, 8) * 6
def tw_ink(cz, steep, cx, cy):
    if cz < 100: return 'd9d2c4' if steep < .6 else 'c8bfae'
    if steep < .4: return 'efe7dc'
    return ['e3bfa0', 'd2a888', 'eccbae', 'c99a7c'][int(cz/34) % 4]
relief([-330 + 18*i for i in range(37)], [-170 + 17*i for i in range(21)], tw_h, tw_ink)
save('towers')

# --- Painted cliffs, after the concept frames' Jura falaise and Catalan cingles: a wall of pale pillars with a forest cap,
# wooded talus and, for the cingles, a terracotta marl band under the wall. X along the cliff (600 m), +Y toward the road.
def dome(x, y, z, r, ink):
    """A canopy blob: low-poly, a little squashed, sits on z"""
    loft([(z - .3*r, .6*r, .6*r, x, y), (z + .35*r, r, r*.94, x, y), (z + 1.0*r, .3*r, .28*r, x + .1*r, y)], ink, 5, rand(0, 1), .14)

def pillar(x0, x1, y, zb, zt, ink, side_ink):
    """One column of the wall: a prism with a slanted top, its front at y, 10 m deep into the hill"""
    o = len(vertices)
    lean = rand(-1.2, 1.2)
    vertices.extend([(x0, y, zb), (x1, y, zb), (x1 + lean, y - rand(.5, 2), zt), (x0 + lean, y - rand(.5, 2), zt + rand(-2, 2)),
                     (x0, y - 12, zb), (x1, y - 12, zb), (x1 + lean, y - 12, zt + 3), (x0 + lean, y - 12, zt + 3)])
    faces.append(((o, o+1, o+2, o+3), ink))
    faces.append(((o+3, o+2, o+6, o+7), 'e9e2d2'))
    faces.append(((o+1, o+5, o+6, o+2), side_ink))
    faces.append(((o+4, o, o+3, o+7), side_ink))

CREAMS = ['f2e6cc', 'ead9b8', 'f5ead3', 'e3d0ae', 'efdcbd', 'e8d3b0']
WARM = ['eed2ad', 'e8c49a']
WOODS = ['3e6c3d', '4a7a43', '577f47', '35603a', '628b4d']

def cliff(H, wall, marl=0, lower=True, L=600):
    """H: plateau height; wall: the pillar band's height; marl: the red band's height under it (cingles)"""
    def taper(x):
        t = max(0, min(1, (L/2 - abs(x)) / 90))
        return t*t*(3 - 2*t)
    foot = H - wall          # the wall's foot
    base = foot - marl       # the marl's foot, the talus top
    def h(x, y):
        k = taper(x) * (1 + .08*sin(x*.013 + 1) + .05*sin(x*.041))
        if y <= -4: return k * (H + (y + 4) * .06) + jit(x, y, 11) * 3
        if y <= 6: return k * (foot + 2)
        if y <= 6 + marl * .55: return k * (foot - (y - 6) / max(1, marl * .55) * marl)
        # The talus runs out below the piece's base, so it beds into whatever ground it is set on
        t = min(1, (y - 6 - marl*.55) / 150)
        return k * base * (1 - t) ** 1.4 + jit(x, y, 12) * 2.5 - 40 * max(0, t - .75) / .25
    def ink(cz, steep, cx, cy):
        if marl and steep > .45 and cy > 4 and cy < 8 + marl * .6:
            return ['c5603f', 'd27453', 'b8553a', 'dc8a62'][int(cz / 5) % 4]
        if steep > .75 and cy > -6 and cy < 8: return 'd8cbb2'
        if cy < -4: return '4d7d45' if jit(cx, cy, 13) > 0 else '5b8a4d'
        return '5f8f4c' if jit(cx, cy, 14) > -.1 else '6d9952'
    ys = [-190, -110, -50, -12, -4, 0, 6] + ([6 + marl*.25, 6 + marl*.55] if marl else []) + [30, 70, 120, 170]
    relief([-L/2 + 25*i for i in range(int(L/25) + 1)], ys, h, ink, skirt=-90)
    # The wall: pillars 7-20 m wide, each its own tone, some standing proud
    x = -L/2 + 40
    while x < L/2 - 40:
        w = rand(7, 20)
        k = taper(x + w/2)
        if k > .15:
            proud = rand(0, 4.5)
            c = rng.choice(WARM) if rand(0, 1) < .14 else rng.choice(CREAMS)
            pillar(x, x + w, 6 + proud, k * (foot - 2), k * (H + rand(-5, 3)), c, 'b9aebd')
        x += w
    if lower:
        # A second, lower band half way down the talus, broken
        x = -L/2 + 70
        while x < L/2 - 70:
            w = rand(8, 18)
            k = taper(x)
            if k > .3 and jit(x, 0, 15) > -.15:
                zt = k * base * .55
                pillar(x, x + w, 6 + marl*.55 + 52 + rand(0, 3), zt - k * rand(14, 24), zt, rng.choice(CREAMS), 'b9aebd')
            x += w
    # The forest cap along the rim, the wood on the plateau and on the talus
    x = -L/2 + 30
    while x < L/2 - 30:
        k = taper(x)
        for row in range(3):
            y = -5 - row * rand(8, 13) - rand(0, 4)
            r = rand(6, 10)
            if k > .1: dome(x + rand(-3, 3), y, h(x, y) - 1.5, r * (.7 + .3*k), rng.choice(WOODS))
        x += rand(7, 10)
    for i in range(int(L / 2.2)):
        x = rand(-L/2 + 40, L/2 - 40)
        y = rand(6 + marl*.6 + 8, 150)
        if lower and abs(y - (6 + marl*.55 + 52)) < 10: continue
        z = h(x, y)
        if z > 2: dome(x, y, z - 2, rand(5.5, 10), rng.choice(WOODS))

cliff(170, 62, lower=False)
save('falaise')
cliff(190, 52, marl=38, lower=False)
save('cingles')

# Flemish post-free tower windmill: brick body, a dark cap, four lattice sails
loft([(0, 3.2, 3.2, 0, 0), (9, 2.4, 2.4, 0, 0)], 'a4553b', 8)
loft([(9, 2.6, 2.6, 0, 0), (10.6, 2.2, 2.2, 0, 0), (12, .3, .3, 0, 0)], '3c3a40', 8)
for i in range(4):
    a = tau*i/4 + .3
    for w in (0, 1):
        o = len(vertices)
        x0, z0 = cos(a)*.8, sin(a)*.8
        x1, z1 = cos(a)*7.5, sin(a)*7.5
        nx, nz = -sin(a)*1.4*w, cos(a)*1.4*w
        vertices.extend([(x0, -2.8, 10.2 + z0), (x1, -2.8, 10.2 + z1), (x1 + nx, -2.8, 10.2 + z1 + nz), (x0 + nx*.4, -2.8, 10.2 + z0 + nz*.4)])
        faces.append(((o, o+1, o+2, o+3), 'efe6d2' if w else '5a3a2a'))
        faces.append(((o+3, o+2, o+1, o), 'efe6d2' if w else '5a3a2a'))
block(1.5, -2.9, 1.2, 1, .1, 2.2, '3b2a22')
save('windmill')

# Asturian hórreo: a timber granary on four stone pillars, a red tiled hip roof
for x in (-2, 2):
    for y in (-2, 2):
        loft([(0, .32, .32, x, y), (1.8, .22, .22, x, y)], 'b8b2a6', 5)
        block(x, y, 1.9, .9, .9, .16, 'cfc8b9')
block(0, 0, 3.1, 4.6, 4.6, 2.2, '8a5a36')
for i in range(-2, 3):
    block(i * .9, -2.32, 3.1, .08, .06, 2.1, '6a4127')
block(0, -2.33, 2.4, 4.4, .06, .14, '6a4127')
hip(0, 0, 4.2, 5.6, 5.6, 1.9, 'b94b2f')
save('horreo')

# Castilian dovecote (palomar): a round adobe tower, a ring of perches, a low conical tile roof
loft([(0, 3.4, 3.4, 0, 0), (4.2, 3.3, 3.3, 0, 0)], 'e0b98a', 12)
loft([(4.2, 3.5, 3.5, 0, 0), (4.5, 3.5, 3.5, 0, 0)], 'c9a274', 12)
loft([(4.5, 3.1, 3.1, 0, 0), (5.8, 3.0, 3.0, 0, 0)], 'e7c69a', 12)
loft([(5.8, 3.6, 3.6, 0, 0), (7.2, .3, .3, 0, 0)], 'b9573a', 12)
block(0, -3.38, 1, .9, .1, 1.8, '6e4a30')
save('dovecote')

# Étretat: a chalk headland with its arch (the Porte d'Aval) and the needle standing in the sea. X along the coast,
# +Y the sea side the road looks from; white with grey-green beds, a grass cap
def chalk_ink(cz, steep, cx, cy):
    if steep < .4 and cz > 60: return '7fa857'
    return ['f6f4ec', 'ecebe2', 'f2efe4', 'dedcd2'][int(cz / 11) % 4]
def headland_h(x, y):
    if y > 30: return -4
    return 92 + 6*sin(x*.02) + jit(x, y, 21)*3 if y < 22 else 60
relief([-260 + 20*i for i in range(27)], [-200, -100, -20, 0, 20, 22, 30, 40], headland_h, chalk_ink, skirt=-30)
# The arch: two legs and a lintel standing out from the headland's end
for x0, x1, top, bot in ((240, 262, 86, -6), (330, 350, 74, -6)):
    o = len(vertices)
    for x, y in ((x0, 12), (x1, 12), (x1, 40), (x0, 40)):
        vertices.append((x, y, bot))
    for x, y in ((x0, 12), (x1, 12), (x1, 40), (x0, 40)):
        vertices.append((x + 4, y, top))
    for f in [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]:
        faces.append((tuple(o + i for i in f), chalk_ink(top*.5, 1, 0, 0)))
o = len(vertices)
for x, y, z in ((244, 12, 62), (352, 12, 58), (352, 40, 58), (244, 40, 62), (250, 12, 88), (348, 12, 78), (348, 40, 78), (250, 40, 88)):
    vertices.append((x, y, z))
for f in [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)]:
    faces.append((tuple(o + i for i in f), 'efede4'))
block(262, 26, 30, 30, 26, 70, 'f3f1e8')
# The needle, out at sea
loft([(-6, 16, 13, 430, 60), (30, 11, 9, 432, 60), (62, 4, 3.5, 436, 60), (70, .6, .6, 437, 60)], 'efede3', 7, .2, .08)
save('etretat')

# Verge boulder: a big faceted stone, white so it takes the regional rock colour
for k in range(1):
    o = len(vertices)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    for v in bm.verts:
        j = .8 + .4 * (jit(v.co.x*3, v.co.y*3 + v.co.z, 9) + .5)
        v.co.x *= 1.35*j
        v.co.y *= 1.0*j
        v.co.z = max(-.25, v.co.z*.72*j)
    for v in bm.verts: vertices.append(tuple(v.co))
    for f in bm.faces: faces.append((tuple(o + v.index for v in f.verts), 'ffffff'))
    bm.free()
save('boulder')


# --- Life: cars, people, the port's furniture. Front is +Y (three.js -Z); white faces take the instance colour ---
# A small car: body, glasshouse, roof, wheels, lights
block(0, 0, .62, 1.72, 4.0, .62, 'ffffff')
block(0, -1.75, .72, 1.6, .5, .32, 'ffffff')
block(0, 1.78, .7, 1.6, .45, .36, 'ffffff')
loft([(.93, .82*1.4142, 1.0*1.4142, 0, -.25), (1.42, .7*1.4142, .78*1.4142, 0, -.3)], '26313d', 4, tau/8)
block(0, -.3, 1.46, 1.36, 1.5, .08, 'ffffff')
for x in (-.8, .8):
    for y in (-1.28, 1.28):
        block(x, y, .32, .26, .62, .62, '1d1d21')
for x in (-.58, .58):
    block(x, 2.01, .72, .3, .04, .14, 'fff4d0')
    block(x, -2.01, .74, .3, .04, .12, 'b3202a')
save('car')

# A van: the same idea, taller and boxier
block(0, .1, 1.15, 1.9, 4.6, 1.7, 'ffffff')
block(0, 2.0, .62, 1.86, .8, .7, 'ffffff')
loft([(1.15, .9*1.4142, .2*1.4142, 0, 2.28), (1.75, .82*1.4142, .14*1.4142, 0, 2.2)], '26313d', 4, tau/8)
for x in (-.85, .85):
    for y in (-1.45, 1.5):
        block(x, y, .33, .26, .64, .64, '1d1d21')
save('van')

# A walker: legs, a coloured top, arms, a head
block(-.12, 0, .45, .16, .2, .9, '34363e')
block(.12, 0, .45, .16, .2, .9, '34363e')
block(0, 0, 1.2, .44, .26, .62, 'ffffff')
arm_start=len(vertices)
block(-.29, 0, 1.18, .12, .14, .56, 'ffffff')
block(.29, 0, 1.18, .12, .14, .56, 'ffffff')
part('arms',arm_start)
head_start=len(vertices)
block(0, 0, 1.55, .08, .08, .1, 'd9a37d')
loft([(1.57, .1, .11, 0, 0), (1.68, .13, .14, 0, 0), (1.8, .1, .11, 0, 0)], 'd9a37d', 6)
loft([(1.78, .11, .12, 0, -.01), (1.84, .06, .07, 0, -.01)], '3b2b22', 6)
part('head',head_start)
save('walker')

# A beach umbrella: a pole and a striped cone, the stripes take the instance colour
block(0, 0, 1.1, .05, .05, 2.2, 'e8e2d4')
o = len(vertices)
vertices.append((0, 0, 2.35))
for i in range(8):
    a = tau*i/8
    vertices.append((cos(a)*1.3, sin(a)*1.3, 1.85))
for i in range(8):
    faces.append(((o, o+1+i, o+1+(i+1)%8), 'ffffff' if i % 2 else 'f4f1e8'))
    faces.append(((o, o+1+(i+1)%8, o+1+i), 'ffffff' if i % 2 else 'f4f1e8'))
save('umbrella')

# A sailing yacht at its mooring: a white hull, a teak deck, a cabin, the mast
loft([(-.4, .35, 1.6, 0, 0), (.3, 1.25, 4.2, 0, .1), (1.0, 1.4, 4.6, 0, .15)], 'f4f4f2', 8, tau/16)
block(0, .2, 1.02, 2.3, 7.4, .06, 'c69c6d')
block(0, -.4, 1.35, 1.5, 2.6, .6, 'f2f2ef')
block(0, -.4, 1.45, 1.52, 2.0, .2, '2c3a46')
block(0, .6, 6.4, .12, .12, 10.8, 'e9e9e6')
block(0, -.9, 2.1, .08, 2.8, .08, 'e9e9e6')
block(0, -.1, 1.2, 1.46, .1, .1, 'ffffff')
save('yacht')

# A seafront lamp: a dark green post, a lantern
block(0, 0, 1.9, .14, .14, 3.8, '2f4a3c')
loft([(3.8, .12, .12, 0, 0), (4.1, .26, .26, 0, 0), (4.4, .2, .2, 0, 0), (4.55, .05, .05, 0, 0)], '2f4a3c', 6)
lamp_start=len(vertices)
loft([(3.85, .2, .2, 0, 0), (4.15, .24, .24, 0, 0)], 'fff1c4', 6)
part('lamp',lamp_start)
save('lamp')

# A gull, wings spread: a body and two bent wings
loft([(-.4, .06, .06, 0, 0), (-.05, .13, .13, 0, 0), (.25, .09, .09, 0, 0), (.42, .03, .03, 0, 0)], 'f2f2f0', 6)
for sgn in (-1, 1):
    o = len(vertices)
    vertices.extend([(sgn*.08, -.1, .05), (sgn*.08, .18, .05), (sgn*.55, .12, .16), (sgn*.55, -.12, .16),
                     (sgn*1.0, -.02, .06), (sgn*1.0, -.2, .06)])
    ink = 'd9dde2'
    for f in [(0, 1, 2, 3), (3, 2, 4, 5)]:
        faces.append((tuple(o + i for i in f), ink))
        faces.append((tuple(o + i for i in reversed(f)), ink))
save('gull')

# A port quay bollard and a bench for the promenade
block(0, 0, .3, .26, .26, .6, '2e2e33')
save('bollard')
block(0, 0, .45, 1.8, .45, .08, '8b6a4a')
block(0, -.22, .75, 1.8, .06, .5, '8b6a4a')
for x in (-.8, .8): block(x, 0, .22, .08, .4, .44, '33343a')
save('bench')

# A dry-stone wall section, 10 m: white so it takes the region's stone
for row in range(3):
    for i in range(10):
        x = i - 4.5 + .18*(row%2)
        block(x, 0, .1 + .35*row, 1.01, .7 - .06*row + .07*sin(i*4+row), .36,
              ['ffffff','948774','b3a68e','837870'][(i*3+row*7)%4])
for i in range(13):
    block(i*.77-4.62, 0, 1.025 + .04*sin(i*1.7), .78, .65, .19, 'ffffff')
save('stonewall')


# --- The Mediterranean harbour (the concept frame 'default': Port de la Selva) ---
def beam(p0, p1, r, ink):
    """A thin square prism from p0 to p1"""
    import mathutils
    a = mathutils.Vector(p0)
    b = mathutils.Vector(p1)
    d = (b - a).normalized()
    u = d.cross(mathutils.Vector((0, 0, 1)) if abs(d.z) < .9 else mathutils.Vector((1, 0, 0))).normalized() * r
    v = d.cross(u).normalized() * r
    o = len(vertices)
    for c in (a, b):
        for q in (u + v, u - v, -u - v, -u + v):
            vertices.append(tuple(c + q))
    for i in range(4):
        j = (i + 1) % 4
        faces.append(((o + i, o + j, o + 4 + j, o + 4 + i), ink))

def quad2(pts, ink):
    """A double-sided quad"""
    o = len(vertices)
    vertices.extend(pts)
    faces.append(((o, o+1, o+2, o+3), ink))
    faces.append(((o+3, o+2, o+1, o), ink))

SHUTTER = '2f6b46'
GLASS = '2a333c'
TILE = 'c4623a'
def casa(floors=2, awning=None, w=9.0, d=8.0, door_x=-2.6, chimney=True):
    h = floors * 3.2
    block(0, 0, .3, w + .08, d + .08, .6, 'd8cfc0')
    block(0, 0, .6 + (h - .6)/2, w, d, h - .6, 'ffffff')
    block(0, 0, h - .12, w + .5, d + .5, .24, 'f1ebdf')
    hip(0, 0, h, w, d, 1.7, TILE, .55)
    # Tile courses on the front slope: darker ridges
    w2, d2 = w/2 + .55, d/2 + .55
    for i in range(1, 4):
        t = i / 4
        hx = w2 * (1 - .65 * t) - .1
        y = d2 * (1 - t)
        quad2([(-hx, y, h + .03 + t*1.7), (hx, y, h + .03 + t*1.7), (hx, y - .12, h + .07 + t*1.7), (-hx, y - .12, h + .07 + t*1.7)], 'a94f2e')
    fy = d/2 + .03
    xs = [x for x in (-w/2 + 1.6, -.2, w/2 - 1.6)]
    for f in range(floors):
        z = f * 3.2 + 1.75
        for x in xs:
            if f == 0 and abs(x - door_x) < 1.2:
                block(x, fy, 1.2, 1.1, .08, 2.3, SHUTTER)
                block(x, fy + .02, 2.45, 1.3, .06, .14, 'efe8da')
                continue
            pane(x, fy, z, .9, .06, 1.3, GLASS)
            block(x - .72, fy + .03, z, .5, .07, 1.36, SHUTTER)
            block(x + .72, fy + .03, z, .5, .07, 1.36, SHUTTER)
            block(x, fy + .08, z - .72, 1.1, .2, .1, 'efe8da')
            if f > 0 and x == xs[1]:
                # A little balcony with an iron rail
                block(x, fy + .45, z - .78, 1.5, .9, .1, 'efe8da')
                block(x, fy + .88, z - .45, 1.5, .04, .06, '2e2f33')
    # Side windows
    for sx in (-1, 1):
        pane(sx * (w/2 + .03), 0, 1.75 + (floors - 1) * 3.2, .06, .9, 1.2, GLASS)
    if chimney:
        block(w/2 - 1.6, -d/4, h + 1.6, .7, .7, 1.9, 'f3eee4')
        block(w/2 - 1.6, -d/4, h + 2.6, .95, .95, .18, TILE)
    if awning:
        a, b = awning
        x0, x1 = -w/2 + .4, w/2 - .4
        n = int((x1 - x0) / .55)
        for i in range(n):
            xa = x0 + i * (x1 - x0) / n
            xb = x0 + (i + 1) * (x1 - x0) / n
            ink = a if i % 2 == 0 else b
            quad2([(xa, fy + .05, 3.05), (xb, fy + .05, 3.05), (xb, fy + 1.55, 2.45), (xa, fy + 1.55, 2.45)], ink)
            quad2([(xa, fy + 1.55, 2.45), (xb, fy + 1.55, 2.45), (xb, fy + 1.55, 2.15), (xa, fy + 1.55, 2.15)], ink)

casa(2)
save('casa')
casa(2, ('2c6db5', 'f4f2ea'), door_x=.0)
save('casa-blue')
casa(2, ('c23a33', 'f4f2ea'), w=8.0, door_x=2.0)
save('casa-red')
casa(3, None, w=8.5, d=9.0, door_x=2.6, chimney=False)
save('casa-tall')

# Terracotta pot with a shrub; a bougainvillea climbing a wall
loft([(0, .26, .26, 0, 0), (.55, .36, .36, 0, 0), (.62, .4, .4, 0, 0)], 'c2693f', 8)
dome(0, 0, .55, .42, '4c8a3c')
save('pot')
loft([(0, .12, .12, 0, 0), (1.4, .08, .08, 0, 0)], '6b4a33', 5)
for (x, y, z, r, ink) in [(0, 0, 1.2, .9, '3f7a35'), (.4, .2, 1.9, .8, 'd8327e'), (-.4, .1, 2.2, .7, 'e0569b'), (.1, -.1, 2.7, .6, 'c92a72'),
                          (-.7, .2, 1.5, .55, 'd8327e'), (.8, -.1, 2.5, .5, 'e0569b'), (0, .3, 3.1, .45, '3f7a35')]:
    dome(x, y, z, r, ink)
save('bougainvillea')

# Llaüt: the Catalan fishing boat, blue below, white above, a lateen mast and a small wheelhouse
loft([(-.25, .3, 2.4, 0, 0), (.35, .98, 3.3, 0, 0)], '2a5fa8', 10, tau/20)
loft([(.35, .98, 3.3, 0, 0), (.85, 1.12, 3.65, 0, 0)], 'f6f3ea', 10, tau/20)
loft([(.85, 1.12, 3.65, 0, 0), (.95, 1.14, 3.7, 0, 0)], 'b33a2f', 10, tau/20)
block(0, 0, .82, 1.9, 6.0, .06, 'c79c6a')
block(0, -1.2, 1.3, 1.1, 1.3, 1.0, 'f6f3ea')
block(0, -1.2, 1.85, 1.3, 1.5, .1, '2a5fa8')
block(0, -.55, 1.45, .9, .04, .5, GLASS)
beam((0, 1.0, .8), (0, 1.0, 5.4), .07, '8a6a45')
beam((0, 3.2, 1.7), (0, -1.6, 6.0), .04, '8a6a45')
save('llaut')
loft([(-.2, .1, .1, 0, 0), (.05, .32, .32, 0, 0), (.3, .26, .26, 0, 0), (.45, .05, .05, 0, 0)], 'f3f2ee', 8)
save('buoy')

# The sea wall: dressed stone courses from under the water up to a parapet on the road's edge. 10 m along X,
# the sea at +Y; z 0 = the road
STONES = ['e4d0aa', 'd9c39c', 'ebdcbd', 'cfb68d', 'dfc9a2']
def course(zb, zt, y, depth):
    x = -5.0
    while x < 5.0:
        l = min(5.0 - x, rand(.9, 1.7))
        block(x + l/2, y + rand(-.03, .03), (zb + zt)/2, l - .06, depth, zt - zb - .05, rng.choice(STONES))
        x += l
z = -2.8
while z < 0:
    course(z, z + .56, .55, .5)
    z += .56
course(0, .42, .28, .56)
course(.42, .82, .28, .56)
block(0, .28, .88, 10.0, .7, .12, 'efe2c8')
save('seawall')

# The lighthouse: a white tower, the gallery, a red lantern and cap; the keeper's house at its foot
loft([(0, 1.7, 1.7, 0, 0), (11, 1.25, 1.25, 0, 0)], 'f5f3ee', 12)
loft([(11, 1.25, 1.25, 0, 0), (11.6, 1.25, 1.25, 0, 0)], 'c8352e', 12)
block(0, 0, 11.7, 3.4, 3.4, .2, '3a3a3e')
loft([(11.8, .95, .95, 0, 0), (13.2, .95, .95, 0, 0)], 'f7e7a8', 10)
loft([(13.2, 1.05, 1.05, 0, 0), (13.5, 1.05, 1.05, 0, 0), (14.4, .2, .2, 0, 0)], 'c8352e', 10)
block(-5.2, 0, 2.2, 7, 5.5, 4.4, 'f5f3ee')
hip(-5.2, 0, 4.4, 7, 5.5, 1.5, TILE, .4)
for x in (-7.3, -3.1):
    pane(x, 2.78, 2.3, .8, .06, 1.1, GLASS)
save('faro')


# --- The Garraf cliff road (concept frame 'med-coast') ---
# The rock cut beside the road: a faceted limestone face in blocky ledges, cream with ochre bands, shrubs on the steps.
# 20 m along X, the face to the road at +Y, from the road (z 0) up 16 m
LIME = ['efe6d6', 'e6dcc8', 'f3ecdf', 'ddd1bb', 'e9dfcd']
OCHRE = ['cc7539', 'dc8746', 'edaa5b']
# Tilt the bedding planes and fracture the crest so neighbouring ledges
# read as strata even when the road below changes grade.
def bedding(x, z):
    return z + .14*x + .45*sin(x*.6 + z*.21) + .21*sin(1.7*x)
# Ledges of irregular blocks: each row its own height, each block its own width, set back a little more with height
z = 0.0
row = 0
while z < 16:
    zt = z + rand(1.4, 2.6)
    x = -10.0
    back = -row * 1.05 + rand(-.2, .2)
    while x < 10:
        x1 = min(10.0, x + rand(1.2, 3.4))
        y = back + rand(-.45, .25)
        o = len(vertices)
        lean = rand(.25, .9)
        za, zb = bedding(x,z)-.35, bedding(x1,z)-.35
        ca, cb = bedding(x,zt), bedding(x1,zt)
        vertices.extend([(x, y, za), (x1, y + rand(-.3, .3), zb), (x1+.35, y - lean, cb), (x+.35, y - lean - rand(-.45, .45), ca),
                         (x, y - 6, za), (x1, y - 6, zb), (x1+.35, y - 6, cb), (x+.35, y - 6, ca)])
        band = (z * .11 + jit(x * .1, z, 33) * .3) % 1
        ink = OCHRE[int(abs(x * 7)) % 3] if row in (1, 4) or band < .12 else LIME[int(abs(x * 3.7 + z * 5.1)) % 5]
        faces.append(((o, o+1, o+2, o+3), ink))
        faces.append(((o+3, o+2, o+6, o+7), LIME[(row + int(abs(x))) % 5]))
        faces.append(((o+1, o+5, o+6, o+2), 'd6cab2'))
        faces.append(((o+4, o, o+3, o+7), 'd6cab2'))
        if rand(0, 1) < .16:
            dome((x + x1)/2 + rand(-.5, .5), y - lean - .5, (ca+cb)/2 - .2, rand(.5, 1.0), rng.choice(['5d8a3a', '6f9a44', '4f7d35']))
        x = x1
    z = zt
    row += 1
# The cap: shrubs along the top
for i in range(7):
    dome(rand(-9, 9), -row * 1.05 - 1.5 + rand(-1, 1), z + rand(0, .4), rand(1.0, 1.8), rng.choice(['4f7d35', '5d8a3a', '6a9042']))
save('rockcut')

# A continuous mortar core, dressed stones and a coping slab.
block(0, 0, .28, 10, .49, 1.02, '9f816b')
for zc, h in ((-.12, .48), (.36, .44), (.8, .14)):
    x = -5.0
    while x < 4.95:
        l = min(5.0 - x, rand(.78, 1.45))
        block(x+l/2, rand(-.016, .016), zc+h/2, l-.022, .68 if zc == .8 else rand(.54,.62), h-.022, rng.choice(STONES))
        x += l
save('coast-parapet')

# A hilltop monastery (Sant Pere de Rodes): a long nave, a square bell tower, the cloister range, cream stone
block(0, 0, 4.5, 26, 10, 9, 'e9dcc2')
hip(0, 0, 9, 26, 10, 3, 'c66b44', .3)
block(-16, 0, 3.5, 8, 18, 7, 'e2d3b6')
hip(-16, 0, 7, 8, 18, 2.4, 'c66b44', .3)
block(9, -7, 9, 6, 6, 18, 'efe4cd')
block(9, -7, 18.3, 6.4, 6.4, .6, 'd8c8aa')
loft([(18.6, 3.2, 3.2, 9, -7), (21.5, .3, .3, 9, -7)], 'c66b44', 4, tau/8)
for x in (-6, 0, 6):
    block(x, 5.03, 6, 1, .06, 2.2, '3a3a40')
block(9, -3.95, 14.5, 1.2, .06, 2.2, '3a3a40')
save('monastery')

# A sailboat under way: a white hull, a mainsail and a jib
loft([(-.3, .3, 1.8, 0, 0), (.6, 1.1, 3.8, 0, .1)], 'f4f4f2', 8, tau/16)
o = len(vertices)
vertices.extend([(0, .4, .8), (0, -2.6, .9), (0, .3, 11.5)])
faces.append(((o, o+1, o+2), 'fbfbf8'))
faces.append(((o+2, o+1, o), 'fbfbf8'))
o = len(vertices)
vertices.extend([(0, .8, .9), (0, 3.6, .8), (0, .7, 10.2)])
faces.append(((o, o+1, o+2), 'f1f1ee'))
faces.append(((o+2, o+1, o), 'f1f1ee'))
save('sailboat')

# Distant umbrella pines keep the same leader and width in silhouette.
tube((0,0,-1),(2.3,.2,6.9),.43,.2,wood,4)
loft([(5.3,1.3,1.2,2,.1),(6.9,4.6,4.2,2.4,0),(8.2,3.8,3.4,2.5,0),(9,.6,.6,2.8,.2)],leaf,7,.21,.12)
save('parasol-far')

# The rideable countryside. Keep ground detail cheap enough to group
# hundreds of plants per tile in a single instanced draw.
for i in range(13):
    x,y = rand(-.82,.82),rand(-.45,.45)
    a = tau*i/13
    h = rand(.24,.62)
    o = len(vertices)
    vertices.extend([(x-.11*cos(a), y-.11*sin(a),-.08), (x+.11*cos(a), y+.11*sin(a),-.08),
                     (x+.22*sin(a), y-.22*cos(a),h)])
    for ii in [(o,o+1,o+2),(o+2,o+1,o)]:
        faces.append((ii, leaf if i%4 else 'a7a04c'))
save('meadow')
# Tufts of heath. Keep the 26 triangles of each old mound, but fold a
# serrated crown over a recessed base and lift the sun-facing shoots.
def scrub(x,y,s,angle):
    start = len(vertices)
    vertices.extend([(x,y,-.15),(x+.07,y,.94*s)])
    for i in range(13):
        a = angle + tau*i/13
        length = rand(.82,1.12) * s
        tip = i % 2 == 0
        r = length * (.91 if tip else .58)
        vertices.append((x+r*cos(a), y+r*sin(a), length*(.69 if tip else .18)))
    for i in range(13):
        a,b = start+2+i,start+2+(i+1)%13
        faces.append(((start,b,a),leaf))
        faces.append(((start+1,a,b),leaf))

for x,y,s in [(-.45,-.18,.59),(.53,.06,.47),(.03,.46,.38)]:
    scrub(x,y,s,rand(0,tau)+rand(-.1,.1))
save('heath')
for i in range(7):
    x,y=rand(-.85,.85),rand(-.36,.36)
    z=rand(.24,.54)
    # Slender stems carry a small flared corolla, with a warm centre.
    # Split the former three four-sided rings between stem and petals.
    tube((x,y,-.04),(x+.07,y,z),.014,.009,'596335',3)
    off = len(vertices)
    vertices.extend([(x+.07,y,z-.065),(x+.07,y,z+.03)])
    for j in range(6):
        a = i + tau*j/6
        r = rand(.074,.116)
        vertices.append((x+.07+r*cos(a),y+r*sin(a),z+.035*(j%2)))
    for j in range(6):
        a,b = off+2+j,off+2+(j+1)%6
        faces.append(((off,b,a),leaf if i%3 else 'e4a449'))
        faces.append(((off+1,a,b),leaf if i%3 else 'ffda72'))
save('wildflowers')
for i in range(10):
    a=tau*i/10
    x,y=.44*cos(a),.44*sin(a)
    loft([(-.1,.09,.08,0,0),(.23,.18,.12,x*.7,y*.7),(.56+.15*sin(i),.01,.01,x*1.6,y*1.6)],'92a989' if i%2 else '839d83',4,a)
loft([(.12,.07,.07,0,0),(.94,.26,.26,0,0),(1.6,.15,.15,0,0),(2.1,.03,.03,.07,0)],'cf3738',7,.3,.11)
save('tajinaste')
for i in range(6):
    x=-3.75+i*1.5
    loft([(-.32,.8,.42,x,0),(.37,1.08,.67,x,0),(.65,.94,.46,x,0),(.83,.64,.26,x,0)],leaf,6,.1,.14)
save('lavender-row')

# Field boundaries, at eight metre intervals.
for x in (-4,0):
    block(x,0,.49,.18,.17,1.54,'895c3a')
for z in (.47,.98):
    block(0,0,z,8.05,.11,.14,'b08250')
save('rail')
# Limestone cottage with chimney, mullions and green door, front at +Y.
block(0,0,1.85,9,6.6,5.9,'c5b799')
hip(0,0,4.8,9,6.6,2.1,'555568',.4)
block(2.6,.4,6.1,.94,.95,2.9,'958273')
block(2.6,.4,7.6,1.12,1.1,.32,'695848')
for side in (-1,1):
    for x in (-3,0,3):
        for z in (1.25,3.52):
            if z<2 and x==0: continue
            block(x,3.32*side,z,1.35,.14,1.47,'fff2d6')
            pane(x,3.4*side,z,1.04,.08,1.18,'375262')
            block(x,3.46*side,z,.1,.08,1.2,'fff2d6')
            block(x,3.46*side,z,1.11,.07,.1,'fff2d6')
    block(0,3.34*side,1,1.25,.18,2.24,'315748')
save('cottage')
# Canvas produce stall, crates, striped awning and pennant trim.
for x in (-1.6,1.6):
    for y in (-.7,.7):
        block(x,y,1.2,.09,.09,2.6,wood)
block(0,0,.44,3.44,1.45,.94,'995531')
for i in range(9):
    x=(i-4)*.43
    block(x,0,2.5,.43,2.14,.12,cream if i%2 else leaf)
    block(x,1,2.35,.43,.12,.25,cream if i%2 else leaf)
for x,ink in [(-1,'ee5937'), (0,'94b144'),(1,'f7c343')]:
    block(x,0,1,.96,1.28,.21,'deb375')
    for y in [-.36,0,.36]:
        block(x,y,1.14,.86,.31,.23,ink)
save('stall')
# Station wind pump on a lattice tower
for x in (-1.45,1.45):
    for y in (-1.45,1.45):
        tube((x,y,-.4),(x*.12,y*.12,9.3),.12,.08,'856e58',4)
        tube((x,y,0),(-x*.55,y*.55,4.8),.05,.05,'a68557',4)
for i in range(14):
    a=tau*i/14
    tube((.22*cos(a),.25,9+.22*sin(a)),(2.4*cos(a),.28,9+2.4*sin(a)),.044,.33,'dbcec1',4)
block(0,0,9,.62,1,.62,'813d2b')
save('windpump')
# A striped balloon, simple enough to silhouette against the distant hills
loft([(0,2,2,0,0),(3,2.3,2.3,0,0)],'a65f33',8)
for i in range(4):
    a=i*tau/4
    tube((1.8*cos(a),1.8*sin(a),3),(3*cos(a),3*sin(a),8),.09,.09,wood,4)
for z0,z1,r,s,ink in [(7,13,3,7,leaf),(13,17,7,9,cream),(17,23,9,10,leaf),(23,27,10,8,cream),(27,30,8,5,leaf),(30,31,5,.25,leaf)]:
    loft([(z0,r,r,0,0),(z1,s,s,0,0)],ink,12)
save('balloon')
# Forest silhouettes
loft([(-1,.42,.42,0,0),(6,.2,.2,0,0)],wood,4)
# Two staggered tiers keep the same outline at the distance handoff.
whorl(0,0,1.85,2.45,7.1,3,.2)
whorl(0,0,4.7,1.77,10,3,2.68)
save('fir-far')
loft([(-1,.42,.42,0,0),(6,.2,.2,0,0)],wood,4)
loft([(3.4,1.2,1.2,0,0),(6.4,4.1,3.7,0,0),(9.8,2,2.1,.2,0)],leaf,7,.2,.18)
save('oak-far')

# The Dales. A windswept ash with a split leader and uneven fans of foliage.
for distant in [False, True]:
    loft([(-1,.58,.5,0,0),(.4,.47,.52,.06,0),(2,.31,.36,1,.17),
          (3.7,.26,.27,2.4,.15),(5.4,.14,.12,3,.12)],'704b35',5,.1,.18)
    for i,(x,y,z,r) in enumerate([(5.9,.4,6.1,2.1),(3,2.6,6.6,2.2),(.2,1.3,6.4,1.7),
                                   (1,-2,7.3,2.45),(3.8,-1.7,7,2.4),(2.2,.35,8.2,2.55)]):
        if not distant:
            e=(1.9+(x-1.9)*.58,.63*y,z-1.78)
            tube((1.65,.12,2.83),e,.22,.11,wood,5)
            tube(e,(x,y,z),.14,.046,bark,4)
        loft([(z-1,.46*r,.45*r,x-.22,y),(z,r,.88*r,x,y),(z+1.02,r*.54,r*.52,x+.25,y)],leaf,5 if distant else 8,i,.2)
        if not distant:
            for j in range(5):
                u,v=x+r*.83*cos(i+j*1.25),y+r*.72*sin(i+j*1.25)
                loft([(z-.54,.55,.57,u,v),(z+.18,1.08,.97,u,v),(z+.84,.57,.45,u+.23,v)],leaf if j%3 else '818432',5,j,.23)
    save('ash-far' if distant else 'ash')

# Four metre rubble masonry bay. Sun-bleached coping over dark mortar.
block(0,0,.19,4.06,.53,1.38,'847463')
for row,n in enumerate([5,6,5,7]):
    for i in range(n):
        w=4/n
        x=-2+w*(i+.5)
        z=.12+row*.296
        ink=rng.choice(['ab9e85','a7987f','c4b498','938777'] if row<3 else ['d6c6a9','bcae97','ccba9c'])
        h=z+.14+rand(-.048,.045)
        r=.51-.026*row
        loft([(z-.185,.73*w,r,x,0),(h-.072,.73*w,r,x,0),(h,.62*w,r-.054,x+.012,0)],ink,4,tau/8,.07)
save('fell-wall')
block(0,0,.18,4.06,.66,1.52,'a79881')
block(0,0,1.02,4.06,.57,.24,'c1ae93')
save('fell-wall-far')
# A five-bar farm gate, including gateposts.
for x in (-1.88,1.88):
    block(x,0,.39,.25,.23,1.9,'685443')
for z in (.14,.36,.56,.78,1):
    block(0,0,z,3.8,.12,.1,'95805b')
tube((-1.76,.04,.12),(1.76,.04,1.04),.08,.08,'716043',4)
save('field-gate')

def stone_hall(x,y,w,d,h):
    block(x,y,(h-1.6)/2,w,d,h+1.6,'b5a68c')
    loft([(h,w*.71,d*.71,x,y),(h+d*.32,w*.71,.01,x,y)],'b5a68c',4,tau/8)
    for side in (-1,1):
        for j in range(2):
            off=len(vertices)
            for xx in (x-w/2-.24,x+w/2+.24):
                for yy,zz in [(y,h+d*.32),(y+side*(d/2+.27),h-.15)]:
                    vertices.append((xx,yy,zz+j*.22))
            if j:
                for f in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]:
                    faces.append((tuple(off-4+k for k in f),'746e6d' if f[0]==4 else '514e54'))

stone_hall(0,0,9,5.6,4.5)
for side in (-1,1):
    block(-2,side*2.83,1.2,1.63,.18,2.8,'4c4037')
    for x in (-2,2.6):
        block(x,side*2.82,3.6,.6,.18,.72,'4a4442')
    for y in (-1.5,1.5):
        block(side*4.54,y,2.9,.43,.18,.74,'454041')
save('field-barn')

# Perpendicular Gothic church, square tower with a crenellated parapet.
stone_hall(-3.2,0,22,10,7.6)
stone_hall(-15,0,8,7.5,6.6)
block(9,0,9,8.5,8.5,22,'b9aa89')
for z in (8,13,19.5):
    block(9,0,z,9,9,.48,'d7c6a8')
for a in range(4):
    c,s=cos(tau*a/4),sin(tau*a/4)
    for j in (-1,1):
        x,y=9+c*4.28-j*s*1.03,s*4.28+j*c*1.03
        tube((x,y,14.4),(x,y,17.4),.62,.63,'413e39',8)
        tube((x,y,17.4),(x,y,18.3),.63,.03,'413e39',8)
    for j in range(-2,3):
        block(9+c*4-s*j*1.6,s*4+c*j*1.6,20.54,.9,.9,1.23,'cbbc9e')
    x,y=9+c*4-s*4,s*4+c*4
    block(x,y,10,1.3,1.3,24,'cab99c')
    loft([(22,1,1,x,y),(25,.06,.06,x,y)],'c7b593',4,tau/8)
for side in (-1,1):
    for x in (-11,-6,-1,4):
        block(x,side*5,4.24,1.58,.22,4,'414343')
        block(x-1.82,side*5,2.54,.83,1.3,8.32,'cdbea4')
save('dale-church')

# A short heritage train. The bogies sit behind the parapet.
for x in (-17.2,0,17.2):
    block(x,0,.52,16.9,2.9,1,'343538')
    block(x,0,1.58,16.8,2.84,1.7,'902f24')
    block(x,0,2.82,16.82,2.86,1.38,'ffdd9e')
    block(x,0,3.56,16.8,3,.28,'384047')
    for side in (-1,1):
        for j in range(-4,5):
            block(x+j*1.78,side*1.45,2.83,1.48,.1,1.03,'284357')
        block(x+side*8.43,0,2.8,.1,2.64,.98,'2c424a')
save('dale-train')

# Pale voussoirs, corbels and buttresses on the portals. Each span is 32 m.
block(-16,0,-6,5.4,8.2,46,'988a73')
block(-16,0,24,5.4,7.6,14,'a39279')
block(-16,0,16.9,6.14,8.64,.94,'d7bd93')
block(-16,0,31.8,5.9,8.05,3.12,'b8a382')
for i in range(20):
    for inner,outer,d,colour in [(13.32,None,3.7,'b6a182'),(13.27,14.54,3.93,'ddc9a9' if i%2 else 'cdb697')]:
        off=len(vertices)
        for y in (-d,d):
            for j in (i,i+1):
                a=tau*j/40
                vertices.extend([(inner*cos(a),y,17+inner*sin(a)),
                                 (outer*cos(a),y,17+outer*sin(a)) if outer else (inner*cos(a),y,32)])
        for k,f in enumerate([(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]):
            faces.append((tuple(off+j for j in f),'665749' if k==2 else colour))
for z,w,h,ink in [(32.2,7.6,.6,'9e8a6c'),(32.76,8.1,.56,'e2ccaa'),(33.54,7.83,1.08,'bda88d')]:
    block(0,0,z,32,w,h,ink)
block(-16,0,33.42,2.25,8.2,2.56,'dac09c')
save('dale-arch')
# Jointed gritstone ledge. The darker lower bands are recessed.
for j in range(4):
    x=2*j-3
    h=rand(2.84,3.8)
    for k in range(3):
        z=[-4,.42,h-.67,h][k]
        top=[.51,h-.63,h][k]
        loft([(z,1.48,1.43,x,.16),(top-.23,1.47,1.39,x,.06),(top,1.39,1.14,x+.05,0)],
             ['897c66','bdad8e','d4c39f'][k],4,tau/8,.09)
save('dale-scar')
# Chalain. Model the nave, porch and curved Comtois bell tower as one
# silhouette, with deep foundations where the village meets the hillside.
slate, zinc, plaster, limestone = '48556b', '6a8b8b', 'f6ddb0', 'ceb99b'
block(0,0,2,11,20,14,plaster)
block(0,0,-1,11.4,20.4,5,limestone)
# Narrow nave, pitched along Y.
def long_roof(x,y,z,w,d,h,colour):
    start = len(vertices)
    gable(0,0,z,d,w,h,colour,.65)
    for i in range(start,len(vertices)):
        a,b,c = vertices[i]
        vertices[i] = (x-b,y+a,c)

long_roof(0,0,9,11,20,5.3,'a25f42')
for side in [-1,1]:
    for j in range(5):
        y = 4*j-8
        block(5.5*side,y,4.2,.9,1,9.3,limestone)
        if j<4:
            block(5.51*side,y+2,5.5,.1,1.3,4,slate)
block(0,-10,8,7.2,6.4,22,plaster)
block(0,-10,15,7.8,7,.55,limestone)
block(0,-10,19,7.8,7,.6,slate)
for i in range(4):
    a=tau*i/4
    dx,dy=cos(a),sin(a)
    r=3.6 if i%2==0 else 3.2
    for j in [-1,1]:
        tube((r*dx-j*.91*dy,-10+r*dy+j*.91*dx,15.4),(r*dx-j*.91*dy,-10+r*dy+j*.91*dx,18.3),.58,.58,'403347',6)
    tube((dx*r,-10+dy*r,12.25),(dx*(r+.18),-10+dy*(r+.18),12.25),1.23,1.23,iron,12)
    tube((dx*(r+.17),-10+dy*(r+.17),12.25),(dx*(r+.24),-10+dy*(r+.24),12.25),1.06,1.06,cream,12)
    for hour in [.2,2.1]:
        tube((dx*(r+.26),-10+dy*(r+.26),12.25),(dx*(r+.26)-.88*dy*sin(hour),-10+dy*(r+.26)+.88*dx*sin(hour),12.25+.88*cos(hour)),.096,.07,iron,4)
block(0,-13.21,2.15,3,.12,4.5,wood)
loft([(19,5.95,5.45,0,-10),(20,4.7,4.5,0,-10),(22.5,4.24,4.24,0,-10),
      (24.3,3.8,3.8,0,-10),(25.8,2,2,0,-10),(26,.85,.85,0,-10)],zinc,4,tau/8)
loft([(25.8,1,1,0,-10),(26.4,1.38,1.38,0,-10),(27,.64,.64,0,-10),(29,.12,.12,0,-10)],slate,8)
tube((0,-10,28),(0,-10,31),.11,.1,iron)
tube((-1,-10,30),(1,-10,30),.1,.1,iron)
save('comtois')

# The high open end faces the road. Recessed boarding and shadowed
# round bales give the barn depth even without screened ambient occlusion.
block(0,0,-1.45,10,14,3.6,'b5a68b')
block(0,1.8,2.7,9.8,10.3,5,'432c27')
for s in (-1,1):
    for i in range(27):
        block(s*4.94,.52*i-6.75,2.8,.22,.5,5,rng.choice(['915332','995c3a','764329','724127']))
    for y in (-7,-3.6,0,3.6,7):
        block(s*4.88,y,2.7,.34,.3,5.3,'573328')
    tube((4.8*s,-7,4.94),(0,-7,8.35),.22,.22,'d89757',4)
    tube((4.8*s,-7,3.1),(2.6*s,-7,5.1),.16,.16,'b06b3f',4)
block(0,-7,5.1,10.4,.4,.32,'d5995e')
long_roof(0,0,5.18,10,14,3.4,'a34e32')
for x,z in [(-3,1.56),(-.56,1.56),(1.88,1.56),(-1.78,3.6),(.66,3.6)]:
    y=rand(-6.9,-6.2)
    tube((x,y,z),(x,-3,z),1.19,1.19,'ce8939',12)
    tube((x,y-.03,z),(x,y+.01,z),1.06,1.06,'edb452',12)
    tube((x,y-.04,z),(x,y,z),.38,.38,'d19440',9)
save('hayloft')

# Grazing red pied Montbeliarde. Feet are staggered, muzzle at grass height.
hide, russet, hoof = 'fff6df', 'aa4a28', '523c36'
for x in (-.68,.64):
    for y in (-.23,.23):
        dx=x+(.13 if y>0 else -.12)
        tube((dx,y,-.09),(dx,y,.14),.09,.075,hoof)
        tube((dx,y,.1),(x,y,.9),.064,.126,hide)
loft([(.61,.72,.26,0,0),(.86,.95,.4,0,0),(1.26,.94,.39,0,0),(1.45,.76,.22,0,0)],hide,10,.12)
for x,rx in [(-.54,.46),(.48,.35)]:
    loft([(.68,rx*.74,.23,x,0),(.91,rx,.41,x,0),(1.32,rx,.38,x-.06,0),(1.48,.24,.21,x,0)],russet,8,.13,.06)
neck_start=len(vertices)
tube((.7,0,1.12),(1.14,0,.57),.33,.23,russet,7)
tube((1.12,0,.65),(1.4,0,.17),.25,.148,hide,7)
tube((1.39,0,.21),(1.44,0,.1),.145,.128,'b67a68',6)
for s in (-1,1):
    tube((1.11,0,.64),(1.12,.41*s,.73),.1,.044,russet)
    tube((1.28,.157*s,.48),(1.28,.21*s,.48),.04,.036,hoof)
part('head',neck_start)
tail_start=len(vertices)
tube((-.89,0,1.28),(-1.04,.12,.38),.044,.022,hide)
tube((-1.04,.12,.38),(-1.08,.14,.21),.05,.033,hoof)
part('tail',tail_start)
save('montbeliarde')

# A Jura reculée. Folded limestone beds between wooded benches. The
# opposite shore is one mesh with a submerged skirt and a forest skyline.
# Local X follows the ridge, +Y faces the viewer.
pine_inks = ['294d45','355945','45653e','547445','3b6546']
bed_inks = ['d5c6ab','f0d7b4','c5b39a','dcc9a9','bfae9a','edd7bc']
def ridge_pine(x,y,z,h,r):
    a=rand(0,tau)
    base=len(vertices)
    vertices.extend([(x+r*cos(a+i*tau/4),y+r*sin(a+i*tau/4),z) for i in range(4)])
    vertices.append((x+h*.04,y,z+h))
    c=rng.choice(pine_inks)
    for i in range(4):
        faces.append(((base+i,base+(i+1)%4,base+4),c))
    faces.append(((base+3,base+2,base+1,base),c))

last=None
for i in range(77):
    u=i/76
    x=(u-.5)*1368
    swell=sin(u*tau*.5)**.59
    h=swell*(254+46*cos(x/143)+16*sin(x/51)+7*cos(x/21)+rand(-6,6))
    run=swell*(195+31*sin(x/115)+19*cos(x/37)+rand(-7,7))
    # A heavily wooded talus, two limestone scarps split by a vegetated shelf.
    section=[(1.38,-65),(1.2,.03),(.93,.22),(.64,.36),(.59,.39),(.56,.53),(.55,.55),
             (.38,.6),(.27,.64),(.26,.69),(.225,.88),(.2,.92),(.12,.96),(-.21,1),
             (-.54,.85),(-.96,.53),(-1.26,.05),(-1.36,-65)]
    offset=len(vertices)
    for j,(k,v) in enumerate(section):
        b=0 if j in (0,17) else rand(-3,3)
        y=k*run
        z=-65 if v<0 else h*v+b-2
        vertices.append((x,y,z))
    if last is not None:
        for j in range(len(section)-1):
            colour=rng.choice(pine_inks)
            if j in (4,5,9,10) and (j>5 or sin(x/57)<.79):
                colour=rng.choice(bed_inks)
                if j==10 and i%9 in (0,1): colour='a99887'
            if j in (3,8): colour=rng.choice(['827a71','9d9080','92857a'])
            if j==0: colour='baae8f'
            faces.append(((last+j,offset+j,offset+j+1,last+j+1),colour))
    last=offset
    if 0<i<76:
        for j in (1,2,3,6,7,11,12,13,14,15):
            for _ in range(4 if j in (2,12,13) else 2):
                _,y,z=vertices[offset+j]
                k=rand(11,28)
                ridge_pine(x+rand(-10,10),y+rand(-4,8),z-8,k,k*rand(.26,.46))
save('jura-bluff')

# Uneven whorls of drooping branches on the lakeside silver fir.
tube((0,0,-1),(.38,0,16.3),.4,.09,'624939',7)
for i in range(7):
    h=2.7+1.79*i
    r=3.24-.31*i
    x=h*.023
    for j in range(6-i//3):
        a=i*1.35+j*tau/(6-i//3)
        l=r*rand(.76,1.14)
        u,v=cos(a),sin(a)
        t=h+rand(-.48,.65)
        loft([(t-.72,.52*l,.38*l,x+.7*l*u,.7*l*v),
              (t,.61*l,.52*l,x+.54*l*u,.54*l*v),
              (t+2.02,.16*l,.14*l,x+.12*l*u,.12*l*v)],'ffffff' if j%4 else '385840',5,a,.17,.1)
loft([(14.9,1.24,1.34,.3,0),(16.6,.81,.82,.39,.2),(19.5,.04,.05,.6,.1)],leaf,8,.27,.15,.09)
save('silver-fir')

# The landing, at water level, with plank seams, piles and a boat shed.
for x in (-3.7,3.7):
    for y in range(-9,10,3):
        tube((x,y,-6),(x,y,1.18),.18,.16,'583e32',6)
for i in range(40):
    block(0,-9.6+i*.49,.47,7.6,.478,.23,rng.choice(['bb8a55','ad7951','b88f64']))
for x in [-3.25,3.25]:
    block(x,-3,2.1,.24,10,3.4,'974924')
    for y in (-7.8,-3.3,1.8):
        block(x,y,2.14,.47,.3,3.4,cream)
block(0,-7.8,2.1,6.6,.33,3.4,'5e3725')
long_roof(0,-3,3.8,6.8,10,2.4,'754a35')
save('pontoon')

# Cascade des Sapins. Local -Y faces the uphill rider, who sees the
# shadow under the middle shelf before reaching the foot of the falls.
for col in range(-10,11):
    x=col*7.1
    u=abs(col)/10
    h=40 + 7*sin(col*.8) - 18*u**2 - col*.75 + rand(-2,3)
    if abs(col)<=1: h=39.4 if col==0 else 41.3
    y=4+u*5+max(0,col)*1.5 - (6+7*sin(col*1.6) if abs(col)>1 else 0)
    for level,(a,b,lip) in enumerate([(-.48,.29,5),(.27,.49,2),(.48,.53,4),(.52,.75,.2),(.74,.91,-1),(.90,1,1)]):
        shade=rng.choice(['6b7663','857768','907e67','566b59']) if level in (0,1,3) else rng.choice(bed_inks)
        r=rand(5.3,6.6)
        cy=y-lip
        if abs(col)>1:
            cy+=rand(-1.8,1.8)
            a-=rand(.02,.07)
            b+=rand(-.02,.04)
        loft([(a*h,r,9,x,cy),(h*(.78*b+.22*a),r+.4,10,x+.3,cy),
              (h*b,r,9.7,x,cy+.6)],shade,7,col*.3,.08)
    for k in range(10):
        xx=x+rand(-4.2,4.2)
        if abs(xx)<6: continue
        ridge_pine(xx,y+rand(-5,8),h-1,rand(6,15),rand(1.7,3.8))
    if abs(col)>1:
        for i in range(4):
            ridge_pine(x+rand(-4,4),y-13,h*.45,rand(3.2,8.4),rand(1.3,2.4))
# A pair of broken shelves and mossy boulders around the plunge pool.
for x in [-5,0,5]:
    loft([(6,6,6,x,-10),(16,6.5,7,x,-10),(18,6,7,x,-10)],'788476',8,.2,.08)
for i in range(62):
    a=rand(0,tau)
    r=rand(.8,2.4)
    x=cos(a)*rand(17,21)
    y=-27+sin(a)*rand(10,13)
    if y < -25: r*=.45
    loft([(-2,r,r,x,y),(.7+r*.3,r*1.1,r,x,y),(.85+r*.76,r*.65,r*.62,x+.4,y)],
         rng.choice(['718666','676d5a','adb188','848a74','b5a789']),6,a,.16)
for i in range(98):
    x=rng.choice([-1,1])*rand(9,53)
    y=rand(-23,-10)
    r=rand(1.2,5.5)
    loft([(-2,r,r,x,y),(.8+r*.5,r*1.03,r,x,y),(1+r*1.4,r*.61,r*.59,x+.7,y)],
         rng.choice(['739067','667659','aca882','889475','c2b79a']),6,rand(0,tau),.19)
    if i%2==0:
        ridge_pine(x,y,0,rand(5,19),rand(1.7,3.6))
save('sapins-cirque')
# Each stream has a broad lip, free fall and an aerated foot. Separate
# material on the water lets light streaks travel without moving the bank.
for i in range(19):
    x=(i-9)*.52 + (1.7 if i>13 else 0) - (1 if i<3 else 0)
    a=rand(-1.3,1.3)
    w=rand(.3,.72)
    c=rng.choice(['c2e9e9','ffffff','eafffc','89cacc','a7dcde'])
    loft([(18.2,1.15,1.6,x+a,-13),(19.8,w,.7,x,-13),(34,w*.78,.5,x,-10),
          (38.6,w,.54,x,-8),(39.55,w,.75,x,-5),(39.75,w,2.7,x,-3)],c,5,.3,.04)
    loft([(1,1.8,2,x*1.52-1.6,-25+a),(3,w*1.6,1,x*1.42-1.4,-24+a),(12,w,.9,x*1.22-1,-21),
          (17.75,w,.7,x,-19),(18.5,w,3.8,x,-15)],c,5,.3,.06)
loft([(-3,19,12,0,-27),(.9,18,11,0,-27),(1,15,9,0,-27)],'489795',24,.1,.05)
loft([(1.01,13,6,0,-26),(1.04,11,5,0,-26)],'80cec3',20,.1,.08)
for i in range(70):
    x=rand(-9,9)
    z,y=(1,-26) if i<48 else (18,-14)
    y+=rand(-1.5,1.5)
    loft([(z,1.55,1.4,x,y),(z+rand(.4,1.7),.76,.7,x+.1,y)],rng.choice(['dafffb','a5dad6','ffffff']),6,.3,.15)
save('sapins-falls')

# Limestone village fountain, iron spouts, octagonal trough and coping.
loft([(-2,3.5,3.5,0,0),(.14,3.5,3.5,0,0),(.22,3.2,3.2,0,0)],'bcaa86',8)
loft([(.2,2.55,2.55,0,0),(.84,2.55,2.55,0,0),(.87,2.66,2.66,0,0),(.98,2.66,2.66,0,0)],'ddc295',8)
loft([(.98,2.33,2.33,0,0),(.99,2.33,2.33,0,0)],'459391',8)
loft([(.96,.75,.75,0,0),(1.3,.57,.57,0,0),(2.6,.47,.47,0,0),(2.8,.72,.72,0,0),(3,.54,.54,0,0)],limestone,8)
loft([(3,.24,.24,0,0),(3.38,.46,.46,0,0),(3.82,.1,.1,0,0)],'4b776a',8)
for i in range(4):
    a=tau*i/4
    x,y=cos(a),sin(a)
    tube((x*.3,y*.3,2),(x,y,1.9),.09,.1,iron)
    tube((x,y,1.9),(1.2*x,1.2*y,1),.048,.08,'bde6da')
save('comtois-fountain')

# Wharfedale packhorse bridge. Road datum 0, the runtime bends the bays
# to the road spline and inclines the arch with the grade.
stones = ['918674','948877','aa9b85','a59a89','bbaa96','978878']
for j in range(32):
    x = j - 15.5
    def soffit(u):
        return -4.7 + 3.8 * max(0, 1-(u/8)**2)**.5 if abs(u)<=8 else -8
    a,b = x-.5,x+.5
    off=len(vertices)
    for u in (a,b):
        for v in (-4.2,4.2):
            vertices.extend([(u,v,soffit(u)),(u,v,-.24)])
    for f in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]:
        faces.append((tuple(off+k for k in f), '655f5a' if f[1]==4 else stones[j%6]))
    for side in (-1,1):
        block(x,side*3.93,-.03,1,.62,.48,'786d60')
        for h in range(2):
            block(x,side*3.94,.34+h*.32,.998,.61,.318,rng.choice(stones))
        block(x,side*3.94,.91+rand(-.018,.018),.993,.75,.19,rng.choice(['caba9e','ccbea5','bdae93']))
        if abs(x)<8:
            tube((a,side*4.22,soffit(a)+.21),(b,side*4.22,soffit(b)+.21),.34,.34,'cebda1',5)
for u in (-15.55,-8.5,8.5,15.55):
    for side in (-1,1):
        block(u,side*4.13,-2.8,.93,.91,7.94,'887b68')
        block(u,side*4.13,1.22,1.03,1.04,.21,'d0c3aa')
        loft([(1.32,.68,.68,u,side*4.13),(1.54,.35,.35,u,side*4.13)],'b3a490',4,tau/8)
save('beck-bridge')

# The mill front faces +Z after export. Soot-dark stone plinth, hoist
# gable and an attached wheel whose axle is a separate moving object.
stone_hall(0,0,15,8,7.5)
stone_hall(9.8,1,5.4,6,4.2)
block(0,0,-1.7,15.12,8.1,4.35,'786d61')
for i in (-6,-3,0,3,6):
    for z in (1.7,4.1,6.3):
        if i==-3 and z<6: continue
        block(i,-4.04,z,1.4,.15,1.73,'dacdb3')
        pane(i,-4.12,z,1.12,.1,1.48,'374957')
        block(i,-4.20,z,.082,.08,1.5,'a39781')
        block(i,-4.2,z,1.2,.08,.08,'a39781')
        block(i,-4.17,z-.88,1.63,.32,.13,'756955')
for i in (-1,1):
    for z in (1.7,4.2,6.3):
        for v in (-2,1.8):
            block(7.54*i,v,z,.15,1.15,1.55,'3e4646')
block(4,0,9.3,1.5,1.45,5,'958572')
block(4,0,11.76,1.73,1.62,.35,'64554c')
block(4,0,12.05,1.44,1.31,.24,'b48c6a')
block(9,-2.06,1.18,1.65,.21,2.7,'4b5e59')
save('beck-mill')
for i in range(24):
    a=tau*i/24
    b=tau*(i+1)/24
    for v in (-.68,.68):
        tube((cos(a)*2.87,v,sin(a)*2.87),(cos(b)*2.87,v,sin(b)*2.87),.17,.17,'603d2a',5)
        if i%3==0:
            tube((0,v,0),(cos(a)*2.83,v,sin(a)*2.83),.14,.11,'775638',5)
    tube((cos(a)*2.92,-.82,sin(a)*2.92),(cos(a)*2.92,.82,sin(a)*2.92),.25,.25,'946a43',4)
tube((0,-1,0),(0,1.36,0),.44,.44,'423635',8)
save('beck-wheel')

# Flowering gorse. Each spray sits in a separate lobe of the thorn bush.
for i in range(5):
    a=i*2.39
    x,y=.56*cos(a),.48*sin(a)
    h=rand(.54,1.12)
    loft([(-.24,.39,.33,x,y),(h*.64,.57,.53,x,y),(h,.25,.24,x*1.14,y*1.12)],'505f39' if i%2 else '606b38',6,a,.21)
    for j in range(3):
        u,v=x+.2*cos(j*2.1),y+.21*sin(j*2.1)
        loft([(h-.18,.14,.12,u,v),(h+.045,.09,.11,u,v)],'ead174' if j==0 else 'd7a745',4,a,.19)
save('gorse')
# A sandstone waymarker with a white rose and fingerboard support.
for u in (-1.28,1.28):
    block(u,0,.92,.16,.17,3.54,'5a5141')
    block(u,0,2.72,.21,.23,.11,'b7aa8c')
block(0,0,2.05,3.33,.16,1.32,'4c594a')
save('dale-sign')

# Empordà. Six metres of vine trellis, with broken foliage and stakes.
# White leaves take their season from the instance in all three landscapes.
for x,h in [(-1.99,1.42),(.01,1.26),(1.96,1.52)]:
    loft([(.42,1.42,.34,x,0),(h-.21,1.46,.57,x,.02),(h,.84,.29,x+.18,-.02)],'ffffff',4,tau/8,.07)
for x in (-2.85,.22):
    block(x,0,.62,.094,.1,1.96,'906944')
save('vine-bay')

# Mediterranean fan palm with a short clustered trunk. Fronds fold at
# the central rib and fan out at the tip, leaving the foot on the ground.
for j in range(3):
    x,y=.23*cos(j*2.1),.23*sin(j*2.1)
    h=[.47,.74,.36][j]
    tube((x,y,-.15),(x*1.3,y*1.3,h),.15,.095,'8b6749')
    for i in range(8):
        a=i*tau/8+j*.8
        u,v=cos(a),sin(a)
        r=rand(.38,.82)
        z=h+rand(.4,1)
        p=(x+u*r*.55,y+v*r*.55,(h+z)*.5)
        tube((x*1.3,y*1.3,h),p,.029,.018,'84864c',3)
        off=len(vertices)
        vertices.append(p)
        for k in range(-2,3):
            vertices.append((x+u*r-v*k*.16,y+v*r+u*k*.16,z-abs(k)*.073-k%2*.13))
        for k in range(4):
            tri=(off,off+k+1,off+k+2)
            faces.append((tri, ('849056','5c7448','9b9957','6f844e')[k]))
            faces.append((tri[::-1],'526443'))
save('margallo')

# Old fishing sheds. The deep porches face +Y, towards the quay.
block(0,-.96,1.52,10,5.6,6.1,'eedfc3')
gable(0,0,4.59,10,7.8,1.23,'b26548',.32)
for i in (-1,1):
    x=i*2.44
    block(x,1.86,1.57,3.8,.15,3.18,'374d51')
    for j in range(9):
        block(x+(j-4)*.395,1.98,1.51,.36,.15,2.95,'327973' if i>0 else '507b89')
    pane(x,1.91,3.76,2.3,.19,.51,'28454a')
    for j in (-1,0,1):
        block(x+j*.58,2.03,3.76,.064,.08,.51,'d4c6a9')
    for j in range(10):
        a,b=j*tau/20,(j+1)*tau/20
        off=len(vertices)
        for v in (3.4,3.91):
            for t in (a,b):
                u=x+2.25*cos(t)
                vertices.extend([(u,v,2.23+1.57*sin(t)),(u,v,4.63)])
        for f in [(0,2,3,1),(4,5,7,6),(0,4,6,2)]:
            faces.append((tuple(off+k for k in f),'eedfc3' if f[1]!=4 else 'aa866e'))
for x in (-4.74,0,4.74):
    block(x,3.65,1.8,.56,.64,5.5,'eedfc3')
    block(x,3.65,.23,.7,.76,1.28,'bba68d')
    block(x,3.65,2.34,.71,.79,.19,'d4bb93')
for i in range(6):
    x=-4+i*.84
    z=.23+(i%2)*.07
    block(x,3,z,.74,.63,.54,'996543')
    block(x,3,z+.26,.63,.54,.07,'516c69')
    block(x,3.34,z,.33,.06,.12,'d4b481')
save('llotja')

# A small inshore fishing vessel. Bow along X, painted strakes and fenders.
for z0,z1,w,colour in [(-.68,.46,1.57,'23535d'),(.46,.64,1.61,'bf5c3a'),(.64,.99,1.64,'efe5cf'),(.99,1.09,1.69,'694735')]:
    loft([(z0,5.7,w,-.1,0),(z1,5.8,w,.02,0)],colour,12)
block(1,0,1.78,3,2.34,1.55,'e4d7b8')
block(1,0,2.61,3.29,2.64,.18,'38696c')
for side in (-1,1):
    for x in (.12,.98,1.84):
        block(x,1.18*side,2.04,.71,.1,.76,'284354')
    for x in (-3,-1,1,3):
        v=side*(1.74-.031*x*x)
        tube((x,v,.21),(x,v,1.04),.17,.16,'222d35',6)
    tube((-2,side*1.2,1.06),(-2,side*.88,4.32),.077,.077,'8e6e52')
    tube((-2,side*.88,4.32),(-4.6,side*.96,1.16),.03,.026,'796451')
tube((-2,-.91,4.32),(-2,.91,4.32),.09,.09,'a48856')
tube((.3,0,2.68),(.3,0,5.6),.07,.04,'56463b')
block(.11,0,4.1,.94,.18,.23,'ece0cb')
for i in range(4):
    block(-2.41-i*.53,.23,1.43,.47,1.14,.73,'32777b' if i%2 else 'b67942')
save('barca')

# Beach kiosk. Striped canvas above a blue-grey timber counter.
block(0,0,.44,3.6,2.2,1.21,'468886')
for i in range(12):
    block((i-5.5)*.3,1.13,.48,.036,.055,1.05,'f5ead1')
block(0,.1,1.11,4.06,2.88,.18,'ddba89')
for x in (-1.68,1.68):
    for y in (-1.02,1.02):
        block(x,y,1.91,.16,.17,1.84,'f0d8ad')
for j in range(12):
    ink='fff3da' if j%2 else 'bd6445'
    x=(j-5.5)*.4
    block(x,.18,2.81,.4,3.65,.17,ink)
    block(x,2,2.63,.4,.14,.31,ink)
for j in range(4):
    tube((1.1-.22*j,.84,1.2),(1.1-.22*j,.84,1.61),.077,.09,'718e85',6)
save('xiringuito')
# A compact silhouette for scrub past the verge.
loft([(-.42,.71,.62,0,0),(.66,1.16,.94,0,0),(1.21,.56,.58,.21,.05)],'ffffff',6,.22,.21)
save('garrigue-far')

# Aiguilles massif. The south-facing ice tongue curves between two
# buttresses. Alternating bands of fractured ice lead down to the moraine.
def glacier_axis(y):
    return 40 + 60*sin(y*.006) + .18*y
def cirque_height(x,y):
    flank = abs(x-glacier_axis(y))
    height = 0
    for px,py,h,wx,wy in [(-450,60,570,320,350),(-258,80,790,335,390),(-130,162,708,490,450),
                          (45,221,773,420,388),(244,135,926,365,430),(356,33,682,290,295),(541,135,564,295,352)]:
        u,v = (x-px)/wx,(y-py)/wy
        d = (u*u+v*v)**.5
        blade = 31*sin(x*.047-y*.012)+20*sin(x*.08+y*.02)
        height = max(height,(1-d)*(h+blade)+blade*.6)
    ice = (y+398)*1.12 + 19*sin(y*.039) - .0018*flank**2
    toe = 1-min(1, max(0, (flank-95-y*.11)/65))
    ridge = (height+18*jit(x,y,3))*(1-.23*toe)
    return max(0, ridge, ice*toe+13*jit(x,y,7) if y<177 else 0)
def cirque_ink(z,steep,x,y):
    flank = abs(x-glacier_axis(y))
    if -355 < y < 150 and flank < 94+y*.13 and z>30:
        if steep>.45: return '6d99b3'
        return 'b3d9df' if sin(y*.09+x*.024)>.22 else 'e0f0f3'
    if z>485+flank*.085+72*sin(x*.032+y*.04) and steep<.68: return 'f2f1e9'
    if z>340 and steep<.27: return 'c8d3e2'
    if z<75 and steep<.37: return '53695f'
    return ['655f6b','797787','938b88','8a8589','797885'][int(z/84+x*.007-y*.004)%5]
relief([34*i for i in range(-22,23)], [30*i for i in range(-14,15)],cirque_height,cirque_ink,-40)
save('aiguilles')

# Refuge with a fieldstone plinth, cedar cladding, long balcony, shutters
# and a red standing-seam roof. Windows share the village night shader.
block(0,0,.4,15.2,9.3,5.6,'968574')
block(0,0,4.96,15,9,3.8,'8f5942')
gable(0,0,6.82,15,9,3.25,'96433a',.91)
block(4.5,1.3,8.52,1,1.1,3.8,'817166')
block(4.5,1.3,10.36,1.32,1.36,.25,'4a4346')
for side in [-1,1]:
    block(0,side*4.74,3.23,15.4,1.73,.27,'53362f')
    block(0,side*5.49,4.19,15.4,.15,.17,'ca9062')
    for j in range(-10,11):
        block(.74*j,side*5.45,3.71,.19,.15,.88,'684234')
    for j in range(-2,3):
        for level in [1.73,5.03]:
            if j==0 and level<2:
                block(0,side*4.68,1.25,1.85,.24,2.7,'4c3733')
                continue
            block(j*3,side*4.62,level,2.23,.18,1.75,'77413a')
            pane(j*3,side*4.74,level,1.26,.14,1.49,'344952')
            block(j*3,side*4.84,level,.095,.08,1.55,'e6d3ac')
    for x in [-7,-3.6,3.6,7]:
        block(x,side*5.26,1,.26,.26,4.45,'5f493e')
for j in range(-5,6):
    for side in [-1,1]:
        tube((1.44*j,0,10.08),(1.44*j,side*5.4,6.86),.066,.066,'ba6351',4)
save('aiguilles-refuge')

# Slate-roofed bell tower with a recessed lantern.
block(0,0,1.6,10,6,7.8,'dbc9ad')
gable(0,0,5.4,10,6,2.5,'63616a')
block(-4,0,5.1,4.5,4.5,14.4,'e0d1b3')
for i in [-1,1]:
    pane(-4,2.26*i,10.5,1.3,.1,2.46,'393a46')
    pane(-4+2.26*i,0,10.5,.1,1.3,2.46,'393a46')
    for j in [-1,1,3]:
        pane(j,i*3,3.3,.88,.15,2.2,'596376')
block(-4,0,12.3,5,5,.41,'897c72')
loft([(12.4,3.94,3.94,-4,0),(13.75,2.4,2.4,-4,0),(21,.09,.09,-4,0)],'435465',4,tau/8)
tube((-4,0,21),(-4,0,22.4),.093,.068,'92683c',4)
save('alpage-chapel')

# Windswept larch with an open asymmetric crown. White takes seasonal ink.
tube((0,0,-1),(.41,.1,11.8),.25,.04,'584738',5)
for i in range(7):
    a=2.4*i
    r=2.53-i*.25
    h=2.5+1.25*i
    # The upper crown bends with the prevailing wind. Keep seven closed
    # whorls so the same boughs can be simplified for live roadside groves.
    x=.41*(h+1)/12.8
    y=.1*(h+1)/12.8
    whorl(x,y,h-.22,r*1.16,h+2.93,6,a,.85)
save('wind-larch')
# Small, local-metre props shared by virtual and mapped roads.
for x,y,k in [(-.56,.03,.49),(.06,-.18,.79),(.47,.35,.55)]:
    whorl(x,y,.23*k,.58*k,.87*k,5,.31,.2)
    for j in range(2):
        a=2.9*j+k
        # The two tip sprays grow out of the same low, spreading base.
        whorl(x+.18*cos(a),y+.18*sin(a),.40*k,k*rand(.24,.4),k*rand(.75,1.18),2,a,.32)
save('dwarf-pine')
for x,y,k in [(-.55,.1,.4),(.31,.38,.43),(.05,-.28,.6)]:
    loft([(-.28,k,k*.73,x,y),(.52*k,k*1.22,k*.89,x,y),(k,.62*k,.49*k,x+.17,y)],'ffffff',5,.16,.17)
save('gneiss')

# Snow poles along exposed bends. One batch instead of three per marker.
tube((0,0,-.55),(0,0,.62),.095,.084,'5b5860',6)
for i in range(4):
    tube((0,0,.62+i*.43),(0,0,1.05+i*.43),.084,.084,'e6dfcd' if i%2==0 else 'be4333',6)
save('snow-pole')

# Valensole. Closed, gently broken ridges. The pale facets take seasonal
# colour from the instance and the lower skirt follows the soil.
for j in range(5):
    u=-4+2*j
    start=len(vertices)
    top=.75+(.09*sin(j*4.4) if j not in (0,4) else 0)
    for v,z in [(-.44,-.38),(-.67,.33),(-.42,top),(.3,top+.035),(.63,.39),(.43,-.38)]:
        vertices.append((u,v,z))
    if j:
        for i in range(5):
            a=start+i
            faces.append(((a-6,a-5,a+1,a),'ffffff' if i in (1,2,3) else '5d6743'))
    if j in (0,4):
        faces.append((tuple(start+i for i in range(6)),'ffffff'))
# Small crossing spikes pick up the breeze above the rounded rows.
# The same footprint and end profile keep the adjacent eight-metre bays joined.
for i in range(12):
    x=-3.68+.657*i
    y=.34*sin(4.53*i)
    h=.87+.13*cos(3.21*i)
    start=len(vertices)
    vertices.extend([(x-.14,y,.57),(x+.19,y,.65),(x+.07,y+.09,h)])
    faces.append(((start,start+1,start+2),leaf))
save('lavandin')

# Lateral spikes from one rooted crown for live verges.
for i in range(7):
    a=tau*i/7
    x,y=.43*cos(a),.43*sin(a)
    k=.35+.17*cos(3*a)
    loft([(-.18,.15,.13,.05*x,.05*y),(k,.23,.21,x,y),(k+.22,.063,.071,x*1.14,y*1.14)],'ffffff' if i%3 else '707953',4,a,.12)
save('thyme')

# A single 19 m bay. Arch openings span 16 m at the springing.
def aqueduct_bay(x,width,radius,base,spring,crown,depth,steps):
    for side in (-1,1):
        block(x+side*(width/2+radius)/2,0,(base+spring)/2,width/2-radius,depth,spring-base,'be9869')
        block(x+side*(width/2+radius)/2,0,spring-.12,width/2-radius+.28,depth+.34,.42,'d7b783')
    for j in range(steps):
        o=len(vertices)
        for y in [-depth/2,depth/2]:
            for n in (j,j+1):
                a=tau*n/(2*steps)
                vertices.extend([(x+radius*cos(a),y,spring+radius*sin(a)),(x+width/2*cos(a),y,crown)])
        for face in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]:
            faces.append((tuple(o+i for i in face), ['d2ac7a','c69d6c','caa574','d7b67e'][j%4]))
aqueduct_bay(0,19,8,-17,6.2,15.7,4.4,16)
block(0,0,15.94,19,4.84,.52,'e2bf87')
for x in (-19/3,0,19/3):
    aqueduct_bay(x,19/3,2.25,16.2,18.3,21.35,2.85,9)
block(0,0,21.84,19,3.16,1.04,'b38a62')
block(0,0,22.53,19,3.55,.37,'ebc98e')
save('roman-bay')

# Ochre render with faded shutters and a coursed terracotta roof.
block(0,0,2.12,12,8.4,10.36,'dfb887')
block(0,0,-.55,12.24,8.64,2.65,'ab8968')
hip(0,0,7.23,12,8.4,2.47,'b76243',.64)
block(3.84,.96,8.69,.99,1.02,3.97,'e1c696')
block(3.84,.96,10.72,1.28,1.33,.23,'99563a')
for sign in (-1,1):
    for x in (-4.2,-1.4,1.4,4.2):
        for z in (2.12,5.43):
            if x==-1.4 and z<3:
                block(x,sign*4.24,1.38,1.82,.22,3.2,'533c31')
                block(x,sign*4.53,3.14,2.54,.9,.22,'ab5634')
                continue
            block(x,sign*4.23,z,2.34,.16,1.85,'5f786a')
            pane(x,sign*4.34,z,1.18,.13,1.89,'3f5154')
            block(x,sign*4.47,z-.96,1.52,.38,.16,'f4dfb7')
    for y in (-2.05,2.05):
        for z in (2.12,5.43):
            block(sign*6,y,z,.22,2.36,1.84,'6a7968')
            pane(sign*6.16,y,z,.19,1.2,1.88,'354449')
save('bastide')

# A tiled belfry and wrought iron lantern, on the crown of the hamlet.
block(0,0,4.5,6.8,6.8,18,'d6ae78')
block(0,0,13.4,7.05,7.05,.48,'ecce98')
block(0,0,15.86,5.84,5.84,4.8,'e5bf89')
for d in (-1,1):
    block(2.94*d,0,15.8,.11,1.98,3.15,'4a3c39')
    block(0,2.94*d,15.8,1.98,.11,3.15,'4a3c39')
hip(0,0,18.13,5.84,5.84,1.48,'a85536')
for j in range(6):
    a=tau*j/6
    tube((1.36*cos(a),1.36*sin(a),19.1),(1.36*cos(a),1.36*sin(a),21.06),.078,.078,'433735',4)
    tube((1.36*cos(a),1.36*sin(a),21.06),(0,0,22.48),.078,.078,'433735',4)
loft([(19.63,.88,.88,0,0),(20.67,.38,.38,0,0)],'68513a',8)
tube((0,0,22.4),(0,0,23.77),.082,.082,'423734',4)
save('campanile')

# Tapered stone windmill, four linen sails pivot around the local Z axis.
loft([(-3,4.6,4.6,0,0),(9.68,3.88,3.88,0,0)],'d8bb8d',16)
loft([(9.56,4.18,4.18,0,0),(10.05,4.18,4.18,0,0)],'a98b6f',16)
loft([(10,4.4,4.4,0,0),(14.6,.24,.24,0,0)],'95503b',16)
block(0,-4.32,1.34,1.72,.34,3.08,'5f4130')
pane(0,-4.05,6,1.07,.42,1.48,'433b35')
tube((0,-2.74,10.3),(0,-5.1,10.3),.26,.24,'4e392f',8)
save('moulin')
for j in range(4):
    a=tau*j/4
    def sail(u,v):
        return (u*cos(a)-v*sin(a),0,u*sin(a)+v*cos(a))
    tube((0,0,0),sail(8.7,0),.21,.11,'634334',5)
    for n in range(4):
        r=2.1+1.6*n
        o=len(vertices)
        vertices.extend([sail(r,.03),sail(r+1.52,.03),sail(r+1.52,1.05+r*.09),sail(r,1.05+r*.09)])
        faces.append(((o,o+1,o+2,o+3),'f6e1ba'))
        faces.append(((o+3,o+2,o+1,o),'f6e1ba'))
save('linen-sails')


# Distant row, same footprint as the close mesh.
for x in (-4,4):
    vertices.extend([(x,-.65,-.3),(x,0,.81),(x,.65,-.3)])
for f in [(0,1,4,3),(1,2,5,4),(0,2,1),(3,4,5),(0,3,5,2)]:
    faces.append((f,'ffffff'))
save('lavandin-far')

# Central Australia. A stack of jointed sandstone beds above a broad
# apron. Keep the vertical cracks aligned while the beds step back.
def red_range(name, dome=False):
    sections = [(-35,1),(4,.99),(32,.82),(46,.76),(52,.73),(54,.67),
                (71,.64),(76,.62),(77,.56),(96,.55),(101,.56),(105,.52)]
    if dome:
        sections = [(-35,1),(4,.99),(19,.91),(42,.88),(68,.79),(82,.73),
                    (91,.67),(98,.57),(104,.49),(109,.4),(112,.27),(114,.11)]
    inks = ['9f4935','ba5c39','a55236','d9844c','b9633f','863f30',
            'ab5136','d58450','9a422e','ba5938','e39658','bc623f']
    n=48
    for j,(h,scale) in enumerate(sections):
        for i in range(n):
            a=tau*i/n
            cut=1+.088*sin(5*a)+.06*cos(11*a)+.042*sin(17*a)
            # Deep slots between the round shoulders of the domes.
            if dome: cut*=1-.14*abs(sin(4*a))**6
            # Recessed gullies run from the cap onto a broken fan of scree.
            if not dome:
                cut+=.15*sin(9*a+.45)+.054*sin(21*a)
                cut-=.12*abs(cos(6*a))**8
            r=scale*cut+rand(-.009,.009)
            x=r*235*cos(a)
            y=r*114*sin(a)
            z=h+min(1,j/2)*(4*sin(a*3)+2*cos(7*a)+.02*x+rand(-.65,.65))
            if dome: z+=.07*x
            elif j>1:
                z+=sin(a*5)*3+sin(a*11)*2
                z-=max(0,sin(7*a+.4))**12 * (4+j*1.35)
            vertices.append((x,y,z))
            if j:
                k=j*n+i
                l=j*n+(i+1)%n
                ink=inks[j-1]
                if dome: ink=['a04732','b45436','b65432','c56740'][min(3,i%9,j//3)]
                elif j in (6,9) and i%7 in (2,3): ink='793d33'
                elif j in (4,7,10) and i%9 in (0,1,2,6): ink='a85939'
                faces.append(((k-n,l-n,l,k),ink))
    for i in range(n):
        k=(len(sections)-1)*n
        faces.append(((k+i,k+(i+1)%n,len(sections)*n),inks[-1]))
    vertices.append((0,0,sections[-1][0]+2))
    faces.append((tuple(reversed(range(n))),inks[0]))
    if not dome:
        # Buttresses rise from the apron and interrupt the horizontal ledges.
        for i in range(19):
            a=i*tau/19
            x,y=152*cos(a),75*sin(a)
            h=rand(26,88)
            loft([(-12,39,24,x*1.16,y*1.12),(h*.52,28,21,x,y),
                  (h*.93,19,14,x*.98,y*.96),(h,14,10,x*.97,y*.96)],
                 ['b45735','a34b33','bc693e','953f2b'][i%4],7,a,.19)
    save(name)
red_range('sandstone-rim')
red_range('red-dome',True)

# Forks of smooth pale bark with flat, asymmetric clouds of leaves.
for far in (False, True):
    loft([(-1,.58,.46,0,0),(2.25,.33,.32,.6,.05),(4.25,.21,.23,1.42,.02),
          (6.6,.12,.1,1.78,-.44)],'edcfaa',4 if far else 7)
    for i,(x,y,z,r) in enumerate([(-2.6,.4,6.3,1.93),(4.4,.74,7.3,2.24),
                                      (.15,-2.14,8,2.44),(1.6,1.98,7.8,2.02),
                                      (2.43,-.65,8.85,2.01),(-.98,2.1,6.95,1.47)]):
        if far and i>2: break
        a=(.61,.05,2.19) if i==0 else (1.36,.06,4.1)
        b=(x*.66+.5,y*.7,z-1.6)
        if far:
            tube(a,(x,y,z),.19,.08,'e6c095',3)
            loft([(z-.74,r*.64,r*.8,x,y),(z+.38,r*1.35,r*1.22,x,y),(z+1.36,r*.49,r*.56,x,y)],leaf,5,.3,.11)
        else:
            tube(a,b,.24 if i==0 else .17,.086,'f1ccac',5)
            for side in (-1,1):
                u,v=x+side*.65,y+side*.63
                tube(b,(u,v,z),.11,.05,'deb189',4)
                loft([(z-.79,r*.49,r*.53,u,v),(z-.12,r*.86,r*.8,u,v),
                      (z+.68,r*.75,r*.64,u+.22,v),(z+1.14,r*.4,r*.35,u+.36,v)],leaf,6,i,.14)
    save('ghost-gum-far' if far else 'ghost-gum')

# Spinifex fans with an ochre core and a crown of straw tips.
loft([(-.18,.32,.27,0,0),(.18,.48,.42,0,0),(.36,.21,.19,0,0)],'a27937',6,.1,.15)
for i in range(13):
    a=i*2.4
    x,y=cos(a),sin(a)
    k=len(vertices)
    reach=rand(.3,.78)
    vertices.extend([(.17*x-.17*y,.17*y+.17*x,.02),(.17*x+.17*y,.17*y-.17*x,.02),
                     (reach*x,reach*y,.92-reach*.7+rand(-.08,.12)),(.18*x,.18*y,.35)])
    for f in [(0,1,2),(0,2,3),(3,2,1)]:
        faces.append((tuple(k+j for j in f),'ffffff' if i%4 else 'd39d49'))
save('spinifex')
loft([(-.1,.38,.34,0,0),(.36,.55,.49,0,0),(.59,.15,.13,0,0)],leaf,4,.1,.19)
save('spinifex-far')
for i in range(3):
    a=i*2.1
    x,y=.41*cos(a),.33*sin(a)
    loft([(-.1,.26,.23,x,y),(.25,.55,.46,x,y),(.58+.11*i,.27,.25,x,y)],leaf,5,a,.21)
save('saltbush')
loft([(-.32,.93,.53,0,0),(.22,.92,.6,.07,.045),(.45,.66,.48,.26,.05)],'9b4633',6,.17,.13)
loft([(.41,.69,.45,.26,.05),(.58,.65,.41,.26,.05),(.66,.42,.25,.36,.07)],'c47042',6,.17,.1)
save('ironstone')

# A station homestead with a shaded veranda and a corrugated tank.
block(0,0,1.38,12,6,3.98,'c8ad83')
for y in (-1,1):
    for x in [-4.6,-2.6,2.6,4.6]:
        block(x,3*y,1.98,1.12,.08,1.37,'41535b')
    block(0,3*y,1.23,1.27,.1,2.66,'794534')
    for x in (-6,-3,0,3,6):
        block(x,4.85*y,1.15,.13,.14,3.85,'eee0bf')
    for j in range(2):
        o=len(vertices)
        for offset,z in [[0,5.1],[3.3,3.55],[5.16,3.04]][j:j+2]:
            for x in (-6.5,6.5): vertices.append((x,offset*y,z))
        faces.append(((o,o+1,o+3,o+2),'954534' if j==0 else 'b35537'))
    block(0,4.98*y,3.01,13,.22,.21,'dfc594')
for x in (-6,6):
    o=len(vertices)
    vertices.extend([(x,-3.3,3.25),(x,3.3,3.25),(x,0,5.1)])
    faces.append(((o,o+1,o+2),'d7c3a2'))
save('station-house')
loft([(-.7,2.3,2.3,0,0),(3.1,2.3,2.3,0,0),(3.5,.4,.4,0,0)],'7d8981',12)
for h in (.28,1.62,3.02):
    loft([(h,2.36,2.36,0,0),(h+.1,2.36,2.36,0,0)],'aeaca2',12)
save('rain-tank')

# Red kangaroos face local +X. The neck turns about a separate grazing joint.
loft([(.37,.21,.19,0,0),(.69,.34,.22,-.03,0),(1.04,.18,.16,.18,0),(1.23,.14,.12,.26,0)],'af6640',8)
tube((-.14,0,.68),(-.64,0,.24),.135,.076,'aa6038')
tube((-.64,0,.24),(-1.32,0,.03),.078,.023,'955337')
for side in [-1,1]:
    y=side*.16
    tube((-.1,y,.66),(.19,y,.39),.148,.09,'b76a43')
    tube((.19,y,.39),(-.05,y,.074),.088,.05,'a35936')
    tube((-.07,y,.064),(.32,y,.041),.068,.04,'633f34')
    tube((.24,y,1.06),(.33,y,.82),.046,.03,'ac633d')
    tube((.33,y,.82),(.49,y,.77),.03,.024,'4c3730')
save('red-roo')
tube((0,0,-.08),(.055,0,.19),.14,.095,'d8935c')
tube((.045,0,.19),(.28,0,.16),.132,.068,'bd7850',7)
tube((.25,0,.16),(.3,0,.17),.058,.048,'412d2a')
for side in [-1,1]:
    tube((.12,side*.091,.22),(.12,side*.116,.22),.027,.023,'392d29')
    tube((.02,side*.05,.24),(-.082,side*.115,.5),.055,.019,'875239')
save('roo-head')

# Tenerife. Teide's summit bowl folds inside the rim. Radial channels
# stay aligned from the sulphur cap to the fans of cooled lava.
n=80
rings=[(1140,-144),(1110,40),(977,92),(870,117),(686,206),(558,263),
       (474,312),(355,381),(243,455),(153,529),(98,574),(62,598),(44,591),(24,558)]
for j,(r,h) in enumerate(rings):
    for i in range(n):
        a=tau*i/n
        channel=.48*sin(7*a+.14*j)+.32*sin(a*13)+.18*sin(a*31)
        k=1+channel*.11+rand(-.024,.024)
        z=h+(12*sin(5*a)+9*cos(9*a)+rand(-6,6))*min(1,r/270)
        x=r*cos(a)*k+max(0,480-r)*.083
        y=r*.86*sin(a)*k+max(0,480-r)*.045
        vertices.append((x,y,z))
        if j:
            u=j*n+i
            v=j*n+(i+1)%n
            dark=channel<-.31 or i in (0,1,16,17,18,37,44,45,68)
            ink=['865344','ac6243','98523c','874632','a6553f'][i%5]
            if j<4: ink=['643e39','70453f','774b41','855042'][i%4]
            if dark: ink='674448' if j>4 else '513b3d'
            if j==9 and i%7<2: ink='b76744'
            if j==10: ink='d39869' if i%4 else '925348'
            if j==11: ink='f0dbb6' if i%3 else 'd8b184'
            if j>=12: ink='693e38' if j==13 else 'bf884e'
            faces.append(((u-n,v-n,v,u),ink))
faces.append((tuple(range((len(rings)-1)*n,len(rings)*n)),'563a34'))
save('teide')

# A fractured spine of columnar phonolite and its talus apron.
for i,(x,y,r,h) in enumerate([(-4,0,9,28),(0,1,7,52),(4,1,5,39),(10,-1,4,19),(-14,2,6,12)]):
    loft([(-12,r*1.6,r*1.3,x,y),(h*.26,r,r*.79,x,y),
          (h*.62,r*.72,r*.78,x+1,y),(h*.84,r*.64,r*.54,x+2,y),
          (h*.91,r*.81,r*.63,x+2,y),(h,r*.65,r*.51,x+1,y)],
          ['9a513a','894735','753d30','9e563e','874434'][i],8,i,.17)
save('roque')

# Staggered basalt ledges. The wide base and buried feet sit into banks.
for i in range(8):
    x=-9+i*2.6
    y=rand(-1.3,1.3)
    h=rand(4,6.8)+3.6*cos(x*.17)
    r=rand(1.7,2.4)
    loft([(-6,r*1.6,r*1.63,x,y),(h*.32,r*1.16,r*1.31,x,y),
          (h*.86,r,r,x+.82,y),(h,r*.69,r*.7,x+.96,y)],
          ['4d3e42','57454a','624847','493b41'][i%4],6,.6*i,.18)
    loft([(h-.45,r*.84,r*.85,x+.92,y),(h+.16,r*.71,r*.75,x+.96,y)],'915643',6,.6*i,.2)
save('lava-wall')

for j in range(4):
    x,y=[(0,0),(.72,.28),(-.38,.68),(.42,-.57)][j]
    r=[.64,.52,.32,.28][j]
    loft([(-.46,r,r*.94,x,y),(r*.55,r*.97,r,x,y),(r*1.52,r*.48,r*.6,x+.08,y)],
         ['52444a','654849','47393d','813f30'][j],5,j,.25)
save('aa-lava')

# Canary Island pine. A tall russet trunk, umbrella-like outer tiers
# and an asymmetric leader. Both meshes use the same insertion point.
for far in [False,True]:
    loft([(-1,.52,.47,0,0),(5,.27,.25,-.32,.08),(12,.11,.08,.28,.05)],'764737',5)
    for i in range(4 if far else 9):
        a=i*2.4
        t=i/(3 if far else 8)
        x,y=(1-t)*2.12*cos(a),(1-t)*1.87*sin(a)
        h=6.9+t*5.4+.22*cos(a)
        r=(2.74-.94*t) if far else 2.01-.68*t
        if not far:
            tube((-.17,0,h-2.27),(x,y,h),.147,.044,'8c5534',4)
        loft([(h-.82,r*.61,r*.74,x,y),(h,r,r*.96,x,y),
              (h+1.23,r*.68,r*.66,x-.14,y),(h+2.12,r*.17,r*.15,x-.18,y)],
             leaf,4 if far else 6,a,.17)
    save('canary-pine-far' if far else 'canary-pine')

# Silver broom. Pale flowers sit along the ends of the woody sprays.
for i in range(5):
    a=i*2.4
    x,y=.41*cos(a),.33*sin(a)
    h=rand(.38,.66)
    loft([(-.13,.18,.18,0,0),(h*.64,.37,.31,x,y),
          (h,.23,.25,x,y)],'9a9b79' if i%2 else '818269',4,a,.17)
    loft([(h-.055,.21,.19,x,y),(h+.065,.12,.064,x,y)],'f4dfb6',4,a)
save('retama')

# Whitewashed astronomical domes. The dark slot follows the shell.
loft([(-8,12,12,0,0),(13,12,12,0,0)],'e5d5ba',16)
for z in [3,11.4,13.2]:
    loft([(z,12.34,12.34,0,0),(z+.69,12.34,12.34,0,0)],'506470',16)
dome=[(14+12*sin(i*tau/24),12*cos(i*tau/24),12*cos(i*tau/24),0,0) for i in range(6)]
loft(dome,'fcf3dc',16)
for i in range(6):
    a=i*tau/24
    b=(i+1)*tau/24
    tube((0,12.18*cos(a),14+12.18*sin(a)),(0,12.18*cos(b),14+12.18*sin(b)),1.64,1.64,'263649',6)
block(13,0,1,10,12,12,'e6d9c0')
block(13,0,7,10.8,12.8,.65,'805148')
save('izana')

for i in range(5):
    loft([(5*i,3.8-.26*i,3.8-.26*i,0,0),(5*i+5,3.54-.26*i,3.54-.26*i,0,0)],
         'bd3931' if i%2 else 'faeed8',12)
loft([(-7,4.4,4.4,0,0),(1.2,4.4,4.4,0,0)],'49444a',12)
loft([(25,3,3,0,0),(25.7,3,3,0,0)],iron,12)
loft([(25.7,1.84,1.84,0,0),(28.7,1.84,1.84,0,0)],'ffe394',12)
loft([(28.7,2.35,2.35,0,0),(30.58,.22,.22,0,0)],'b63825',12)
save('lava-beacon')

# Collapsed basalt fans interrupt the taller cuts. Layers tilt toward
# the road, with charcoal roots, warm fracture faces and scattered chips.
for j,(x,y,r,h) in enumerate([(-7,.1,3.8,2.4),(-3.1,-.9,3.7,4.4),
                               (1,0,4.2,6.6),(5.4,.4,3.6,3.9),(8,-1,2.6,1.8)]):
    loft([(-4,r,r*.79,x,y),(.3,r,r*.9,x,y),(h*.53,.87*r,r*.59,x+.7,y+.4),
          (h*.83,.68*r,.45*r,x+.4,y+.4)],'493a40' if j%2 else '64453f',7,.76*j,.18)
    loft([(h*.66,.74*r,.51*r,x+.4,y+.4),(h*.89,.62*r,.48*r,x+.8,y+.8),
          (h,.41*r,.37*r,x+.5,y+.9)],'794336' if j%2 else '884b36',7,.76*j,.15)
for j in range(13):
    x=rand(-9,9)
    y=rand(-3.3,-1.7)
    r=rand(.38,1.04)
    loft([(-1.6,r,r,x,y),(r*.7,r*.83,r*.65,x+.24,y),
          (r*1.35,r*.44,r*.41,x+.38,y)],'504048' if j%2 else '634846',5,j,.18)
save('lava-fan')

# Bake short-range ambient occlusion into the existing palette. Cast a
# deterministic hemisphere from each face so the game needs no AO pass.
# Keep the white instance tint, lit windows and articulated parts intact.
from mathutils.bvhtree import BVHTree

def bake_contacts(name):
    model = library[name]
    mesh = bpy.data.objects[name].data
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                [p.vertices[:] for p in mesh.polygons], all_triangles=True)
    colors = model['c']
    lookup = {code:i for i,code in enumerate(colors)}
    reach = min(3.2, max(.35, bpy.data.objects[name].dimensions.length*.18))
    for poly in mesh.polygons:
        code = colors[poly.material_index]
        if code == 'ffffff' or poly.area < .00001:
            continue
        normal = poly.normal
        start = poly.center + normal*.006
        axis = normal.orthogonal().normalized()
        cross = normal.cross(axis)
        occ = 0
        for i in range(12):
            z = ((i+.5)/12)**.5
            a = i*2.39996323
            ray = z*normal + (1-z*z)**.5*(cos(a)*axis + sin(a)*cross)
            hit = tree.ray_cast(start,ray,reach)[3]
            if hit is not None:
                occ += 1-hit/reach
        level = min(5,round(occ*.53))
        if not level:
            continue
        shaded = bytes(round(c*(1-level*f)) for c,f in zip(bytes.fromhex(code),(.054,.049,.036))).hex()
        if shaded not in lookup:
            lookup[shaded] = len(colors)
            colors.append(shaded)
        model['f'][4*poly.index+3] = lookup[shaded]

for name in ['lava-fan','lava-wall','roque','aa-lava','retama','izana','lava-beacon',
             'casa','casa-red','casa-blue','casa-tall','field-barn','dale-church',
             'aiguilles-refuge','comtois','moulin','roman-bay','bastide','windpump',
             'station-house','rain-tank','fell-wall','cottage','barn','chalet']:
    bake_contacts(name)

# Roe doe and spotted fawn. The neck turns around the brisket (.37, .82).
# Keep these last to preserve every existing procedural seed.
for young in [False, True]:
    coat = 'ba6937' if young else 'a65a32'
    loft([(.51,.29,.12,.02,0),(.72,.57,.205,0,0),(.91,.51,.168,-.03,0),
          (.99,.28,.09,-.15,0)],coat,9)
    loft([(.63,.06,.085,-.45,0),(.79,.103,.159,-.462,0),(.90,.057,.12,-.45,0)],'f3dfaf',7)
    for side in [-1,1]:
        for x in [-.34,.34]:
            ankle=x+side*.07
            knee=x+(.03 if x>0 else -.10)
            y=side*.113
            tube((x,y,.77),(knee,y,.37),.098,.041,coat,5)
            tube((knee,y,.39),(ankle,y,.035),.042,.024,'75412b',5)
            tube((ankle,y,-.066),(ankle,y,.06),.039,.026,'392d29',5)
        if young:
            for j in range(5):
                x=-.33+j*.144
                z=.812+.055*(j%2)
                tube((x,side*.13,z),(x,side*(.205-.20*x*x),z),.027,.023,'ffecbf',5)
    neck_start=len(vertices)
    tube((.37,0,.82),(.67,0,1.30),.159,.088,coat,7)
    tube((.51,0,.94),(.71,0,1.24),.076,.071,'e7c393',6)
    tube((.635,0,1.34),(.89,0,1.23),.133,.075,coat,7)
    tube((.87,0,1.24),(.943,0,1.225),.072,.053,'3c2b26',6)
    for side in [-1,1]:
        tube((.642,0,1.372),(.557,side*.157,1.588),.068,.011,coat,5)
        tube((.666,side*.04,1.391),(.575,side*.15,1.565),.037,.005,'efd0aa',4)
        tube((.755,side*.07,1.34),(.755,side*.109,1.34),.028,.02,'251f23',5)
    part('head',neck_start)
    save('fawn' if young else 'roe')
    bake_contacts('fawn' if young else 'roe')

# Open-world landmarks. The full and distant objects share the same dimensions,
# pivots and silhouette. The light version omits joinery and surface details.
# Build these last so earlier models keep their random streams.
vermilion, jade, brass = 'a3271a', '216458', 'efaf42'
timber, dark, glass = '87442a', '472c2a', '263448'
slate, plaster, limestone = '37435a', 'f4dfb6', 'c5a581'
sides = (-1, 1)

def beam3(a, b, width, ink):
    tube(a, b, width*.7071, width*.7071, ink, 4)

def courses(rows, n, color, phase=0):
    """Loft closed courses with a colour for each band and facet."""
    start = len(faces)
    loft(rows, color(0, 0), n, phase)
    for k in range(len(rows)-1):
        for i in range(n):
            index = start + k*n + i
            faces[index] = (faces[index][0], color(k, i))

def taper(x, y, z, w, d, h, top, ink):
    loft([(z,w*.7071,d*.7071,x,y), (z+h,w*.7071*top,d*.7071*top,x,y)], ink, 4, tau/8)

def steps(x, y, width, bottom, height, count, direction=1):
    for i in range(count):
        level = bottom + height*(i+1)/count
        block(x, y + direction*.38*i, (level-2.6)/2, width, .41, level+2.6, 'baa084' if i%2 else 'b09883')

def lantern3(x,y,z):
    rows = [(z+h,r,r,x,y) for h,r in [(-.62,.21),(-.38,.46),(.31,.47),(.59,.22)]]
    courses(rows, 8, lambda j,i: ['c52c16','ff5022','d53013'][j] if i%2 else 'd52d12')
    tube((x,y,z-.99),(x,y,z-.56),.065,.085,brass)
    tube((x,y,z+.54),(x,y,z+.88),.17,.05,brass)

def swept_roof(x, y, z, w, d, rise, glaze, fine):
    # A concave hip, swept-up corners and a solid underside. Local Z is up.
    # Split the roof into narrow tile courses with a raised ridge at each hip.
    n = 10 if fine else 4
    rings = [(-.24,0), (0,0), (0,.43), (0,.73), (0,1)] if fine else [(-.22,0),(0,0),(0,.55),(0,1)]
    base = len(vertices)
    rim = [(w,d), (-w,d), (-w,-d), (w,-d)]
    for drop,t in rings:
        for j,(px,py) in enumerate(rim):
            qx,qy = rim[(j+1)%4]
            for i in range(n):
                u = i/n
                vx = (px+(qx-px)*u)*(1-t + t*max(.18,w-d)/w)
                vy = (py+(qy-py)*u)*(1-t + t*.14/d)
                h = rise*(t**1.65 + .43*(1-t)*(2*u-1)**4)
                vertices.append((x+vx,y+vy,z+h+drop))
    count = n*4
    centre = len(vertices)
    vertices.append((x,y,z-.21))
    for j in range(count):
        faces.append(((centre,base+j,base+(j+1)%count),dark))
    for k in range(len(rings)-1):
        for i in range(count):
            a = base + k*count + i
            b = base + k*count + (i+1)%count
            ink = brass if not k else glaze[(i+k//3)%len(glaze)]
            faces.append(((a,b,b+count,a+count),ink))
    end = base+(len(rings)-1)*count
    vertices.append((x,y,z+rise))
    for j in range(count):
        faces.append(((centre+1,end+j,end+(j+1)%count),glaze[0]))
    if fine:
        for j in range(4):
            for k in range(1,len(rings)-1):
                a = base + k*count + j*n
                beam3(vertices[a],vertices[a+count],.24,'e09832')
            a,b,c = vertices[base+count+j*n]
            tube((a,b,c-.03),(a,b,c+.62),.2,.045,brass)
    ridge = max(.22,w-d)
    block(x,y,z+rise,2*ridge+.73,.55,.44,glaze[-1])

blue_tiles = ['344462','47586a','344357','526676']
amber_tiles = ['c77024','e6932f','b65321','eb9a3b']
green_tiles = ['215055','328375','2d6862','437e74']

def temple_hall(fine, village=False):
    taper(0,0,-5,11.4,8.05,5.92,.94,'8e7a70')
    block(0,0,.92,11.9,8.38,.32,'d2b69a')
    block(0,0,2.95,10.36,5.98,3.8,plaster if village else vermilion)
    for s in sides:
        # Windows on the gable ends are visible from the saddle in both directions.
        block(5.2*s,0,2.88,.14,3.8,2.13,dark)
        block(5.3*s,0,4,.78,4.35,.2,slate)
        block(0,3.04*s,2.78,8.9,.15,3.42,dark)
        for u in (-4.86,-1.62,1.62,4.86):
            block(u,3.67*s,2.9,.37,.37,4.06,vermilion)
            if fine:
                block(u,3.67*s,1.24,.57,.6,.56,limestone)
                block(u,3.67*s,4.28,.92,.72,.3,brass)
                block(u,3.67*s,4.57,1.38,1.27,.28,jade)
        block(0,3.75*s,4.81,11.74,.65,.46,vermilion)
        for u in (-3.19,3.19):
            block(u,3.15*s,2.94,2.17,.13,1.97,'e79b49')
            if fine:
                for dx in (-.72,-.24,.24,.72):
                    block(u+dx,3.25*s,2.94,.09,.13,2.12,timber)
                block(u,3.25*s,2.99,2.28,.11,.14,timber)
                lantern3(u,4.22*s,3.81)
        if fine:
            steps(0,5.21*s,3.18,-.34,1.43,4,-s)
            for u in range(-4,5):
                block(5.31*s,.41*u,2.83,.13,.115,2.16,timber)
            for u in (-2.77,2.77):
                block(5.19*s,u,2.97,.34,.36,3.95,vermilion)
            block(5.31*s,0,2.84,.12,3.93,.15,timber)
            block(0,3.14*s,2.4,.15,.25,2.75,brass)
            block(0,3.55*s,4.05,2.86,.24,.82,jade)
            block(0,3.57*s,3.58,2.97,.33,.1,brass)
    swept_roof(0,0,5.08,6.53,4.87,2.64,blue_tiles if village else amber_tiles,fine)
    if not village:
        block(0,0,7.77,7.59,4.24,2.18,vermilion)
        for s in sides:
            block(0,2.13*s,7.96,7.6,.25,.9,jade)
            if fine:
                for u in range(-3,4):
                    block(u,2.29*s,7.96,.21,.23,1.23,brass)
        swept_roof(0,0,8.86,5.26,3.52,2.69,amber_tiles,fine)

def five_storeys(fine):
    # Octagonal drum with deep galleries. The hanging corners, eave line
    # and gold finial all read against the sky even at the distant tier.
    taper(0,0,-6,14.4,14.4,7.35,.95,'9c8671')
    for level in range(5):
        h = 1.31+level*5.82
        r = 5.57-level*.58
        loft([(h,r,r,0,0),(h+6.04,r,r,0,0)],'efbc74',8,tau/16)
        loft([(h,r+1.11,r+1.11,0,0),(h+.48,r+1.21,r+1.21,0,0)],vermilion,8,tau/16)
        for i in range(8):
            a = tau*i/8
            def pos(u,v,q):
                return (u*cos(a)-v*sin(a), u*sin(a)+v*cos(a), h+q)
            start = len(vertices)
            block(0,.928*r,h+2.36,r*.37,.12,2.52,dark)
            for k in range(start,len(vertices)):
                u,v,q = vertices[k]
                vertices[k] = pos(v,u,q-h)
            beam3(pos(.94*r,.388*r,.15),pos(.94*r,.388*r,5.1),.47,vermilion)
            if fine:
                for j in (-1,0,1):
                    beam3(pos(r+.31,.401*r*j,.42),pos(r+.31,.401*r*j,1.42),.14,vermilion)
                beam3(pos(r+.31,-.42*(r+.3),1.35),pos(r+.31,.42*(r+.3),1.35),.17,brass)
        block(0,0,h+4.32,r*2,r*2,.52,vermilion)
        w = r+1.88
        swept_roof(0,0,h+4.68,w,w,3.42 if level==4 else 2.45,blue_tiles,fine)
    for i in range(5):
        z = 32.6+i*.88
        tube((0,0,z),(0,0,z+.45),1.04-i*.105,.43,brass,8)
    tube((0,0,32),(0,0,40),.57,.05,brass,8)

def ceremonial_gate(fine):
    for s in sides:
        x = s*6.66
        taper(x,0,-6,2.27,2.69,7.42,.84,'9a8673')
        tube((x,0,1.3),(x,0,10.42),.64,.52,vermilion,10)
        for z in (1.42,6.85,9.58):
            block(x,0,z,1.52,1.51,.35,brass)
        for j in range(3):
            block(x,0,8.1+.45*j,2.55+j,1.47,.42,jade if j%2 else vermilion)
        # Separate side canopies stepped below the central roof.
        swept_roof(x,0,9.43,3.05,2.36,1.74,green_tiles,fine)
        if fine:
            for d in sides:
                lantern3(s*5.72,1.44*d,7.31)
                beam3((x,d*.55,5.98),(s*4.44,d*.55,7.45),.33,jade)
    block(0,0,7.59,17.92,1.47,.62,vermilion)
    block(0,0,8.57,16.75,1.21,1.35,jade)
    block(0,0,9.36,16.1,1.64,.25,brass)
    block(0,0,10,9.16,1.6,1.35,vermilion)
    for s in sides:
        block(0,s*.92,9.09,5.1,.48,2.27,brass)
        block(0,s*1.22,9.09,4.68,.22,1.9,'214443')
        if fine:
            for i in range(-5,6):
                x = i*.81
                block(x,s*1.03,10.54,.46,.88,.34,brass)
                block(x,s*1.07,10.89,.75,1.16,.33,jade)
            for x in (-1.35,0,1.35):
                for d in sides:
                    beam3((x-.51,1.37*s,9.11),(x,1.37*s,9.11+.54*d),.14,brass)
                    beam3((x+.51,1.37*s,9.11),(x,1.37*s,9.11+.54*d),.14,brass)
    swept_roof(0,0,11.11,6.27,3,2.26,green_tiles,fine)

def pitched(x,y,z,w,d,h,colour,trim,fine):
    # The gable ends face along the road, including the end grain and bargeboards.
    gable(x,y,z,w,d,h,colour,0)
    for s in sides:
        for t in sides:
            beam3((x+w*s/2,y,z+h),(x+w*s/2,y+t*d/2,z),.23,trim)
        block(x,y+s*d/2,z,w,.19,.3,trim)
    if fine:
        block(x,y,z+h,w+.45,.29,.26,trim)

def stave(fine):
    # Three nested tarred roofs, cross gables and projecting carved ridge ends.
    taper(0,0,-6,16.9,11.9,6.58,.98,'716357')
    for i,(z,w,d,h) in enumerate([(0.55,16.6,11.5,4.27),(6,12.4,8.07,3.8),(10.86,8.2,5.63,3.45)]):
        block(0,0,z+h/2,w,d,h,'683319')
        taper(0,0,z+h-.2,w+2.35,d+2,3.73,.46,'402726')
        block(0,0,z+h-.15,w+2.5,d+2.2,.23,'b87535')
        for s in sides:
            for j in range(-2,3):
                block(w*j/5.6,s*d/2,z+h*.58,w*.103,.13,h*.5,'271821')
            block(s*w/2,0,z+h*.45,.22,d*.36,h*.95,'311c20')
            if fine:
                for j in range(-3,4):
                    block(w*j/6,s*d/2,z+h/2,.27,.39,h,'b06c39')
                for t in sides:
                    block(w*s/2,t*d*.31,z+h/2,.24,.25,h,'ae6935')
                for j in range(1,5):
                    a = 1-.54*j/5
                    block(0,0,z+h-.2+j*.742,(w+2.35)*a+.17,(d+2)*a+.16,.095,'633f35')
        # Upper gables emerge from the roof, with hooked finials at the ridge ends.
        if i:
            pitched(0,0,z+h-.52,w+1.6,d*.78,3.67,'5e3020','b5773d',fine)
            for s in sides:
                x = (w/2+.92)*s
                beam3((x-s*.5,0,z+h+2.97),(x+s*.91,0,z+h+4.07),.38,'b77232')
                if fine:
                    beam3((x+s*.75,0,z+h+3.98),(x+1.26*s,0,z+h+3.72),.27,'de9752')
    for s in sides:
        block(8.65*s,0,2.38,1.52,3.26,3.73,'542519')
        pitched(8.65*s,0,4.16,2.3,4.27,2.31,'35252a','c8823e',fine)
        block(9.46*s,0,2.24,.15,1.85,3.36,'311e20')
        if fine:
            for t in sides:
                tube((9.46*s,t*1.36,.1),(9.46*s,t*1.36,4.2),.21,.17,'bc834f')
    block(0,0,18.42,3.84,3.84,3.34,'754028')
    for s in sides:
        block(0,1.94*s,18.78,1.64,.15,1.96,dark)
        block(1.94*s,0,18.78,.15,1.64,1.96,dark)
    taper(0,0,20,5.2,5.2,6.94,.035,'302331')
    block(0,0,27.28,.19,.19,2,brass)
    block(0,0,27.61,.2,1.37,.19,brass)

def turf(fine):
    # Deep turf skirts, staggered sod clumps, contrasting tarred boards.
    block(0,0,-2,7.86,6.02,4.8,'514a43')
    block(0,0,1.93,7.93,5.92,3.3,'35292a')
    gable(0,0,3.46,7.97,5.96,2.63,'392c29',0)
    for s in sides:
        taper(0,3.02*s,-3,8.2,1.62,6.66,.79,'71843a')
        # A continuous turf blanket, with a lightly scalloped eave. Keep the
        # ridge line and bargeboards in the very same position in both LODs.
        start = len(vertices)
        n = 12 if fine else 4
        for i in range(n+1):
            x = (2*i/n-1)*4.12
            bump = .105*sin(1.71*x)
            vertices.extend([(x,0,6.67+bump), (x,1.64*s,5.51-.077*cos(x)),
                             (x,s*(3.92+.11*cos(x)),3.66+bump),
                             (x,3.86*s,3.25+bump), (x,0,6.03)])
        for i in range(n):
            for j in range(5):
                a = start+5*i+j
                b = start+5*i+(j+1)%5
                inks = ['94a73c','839632','586530','5f4b24','5f4b24']
                if fine and i%3==0:
                    inks[0:2] = ['a2ad48','8d9f38']
                faces.append(((a,b,b+5,a+5),inks[j]))
        for end in (start, start+n*5):
            faces.append((tuple(range(end,end+5)),'62742f'))
        beam3((s*4.19,-3.76,3.25),(s*4.19,0,6.41),.34,'302523')
        beam3((s*4.19,3.76,3.25),(s*4.19,0,6.41),.34,'302523')
        block(4*s,0,1.59,.18,1.49,2.75,plaster)
        block(4.13*s,0,1.53,.1,1.21,2.59,'a13823')
        for y,z in [(-1.98,2.04),(1.98,2.04),(0,4.58)]:
            block(4*s,y,z,.17,1.22,1.44,'fbefd2')
            block(4.12*s,y,z,.1,.97,1.15,'40647a')
            if fine:
                block(4.2*s,y,z,.08,.07,1.17,plaster)
                block(4.2*s,y,z,.08,1.04,.09,plaster)
        if fine:
            for j in range(-6,7):
                block(3.98*s,j*.45,2.01,.058,.068,3.19,'634636')
            for j in range(13):
                x = (j-6)*.63
                z = 3.57 + .13*sin(j*2.35+s*2)
                loft([(z-.48,.45,.47,x,3.56*s),(z+.17,.52,.45,x,3.57*s),
                      (z+.35,.25,.26,x,3.39*s)],['99aa43','809133','a0a749'][j%3],5,j,.16)
    taper(-1.86,.97,4.66,1.2,1.16,2.62,.76,'77685b')
    block(-1.86,.97,7.29,1.17,1.14,.36,'5c514b')

def granary(fine):
    # The open space below the drying chamber is essential. The four pegoyos
    # continue underground so no solid plinth is required on a slope.
    for x in (-2,2):
        for y in (-2,2):
            taper(x,y,-3.5,.87,.82,5.21,.55,'a99e8e')
            taper(x,y,1.67,1.18,1.14,.24,.96,'dac5a0')
    block(0,0,3.2,4.78,4.78,2.18,'824525')
    for s in sides:
        block(0,s*2,2.05,5.57,.58,.35,'562d1d')
        block(s*2,0,2.05,.58,5.57,.35,'562d1d')
        for j in range(-3,4):
            block(j*.68,s*2.41,3.2,.1,.14,2.15,'b1713c')
            block(s*2.41,j*.68,3.2,.14,.1,2.15,'b1713c')
        if fine:
            for axis in (0,1):
                def slat(u,v,z,w,d,h,ink):
                    if axis: block(s*v,u,z,d,w,h,ink)
                    else: block(u,s*v,z,w,d,h,ink)
                slat(0,2.62,2.22,5.68,.78,.15,'6c3a23')
                slat(0,2.94,3.04,5.91,.13,.14,'b57a44')
                slat(0,2.45,3.16,1.11,.16,1.78,'42251c')
                for j in range(-5,6):
                    slat(j*.51,2.94,2.61,.11,.12,.87,'824727')
                for j in range(-3,4):
                    slat(j*.68,2.72,4.19,.18,.84,.21,'502c20')
    # A hipped, four-sided tiled roof with rolled clay caps.
    taper(0,0,4.28,6.42,6.42,1.96,.055,'b74722')
    for s in sides:
        for t in sides:
            beam3((s*3.21,t*3.21,4.27),(s*.14,t*.14,6.24),.21,'dd7b39')
        if fine:
            for i in range(6):
                a = 3.22-i*.48
                block(0,s*a,4.29+i*.306,a*2,.12,.13,'d3743e')
                block(s*a,0,4.29+i*.306,.12,a*2,.13,'d3743e')
    tube((0,0,6.15),(0,0,6.78),.32,.11,'95432d')

def lookout_tower(fine):
    for s in sides:
        for t in sides:
            beam3((s*3.6,t*3.6,-6),(s*2.52,t*2.52,17.69),.55,'754327')
        for j in range(3):
            z = j*5.79
            a = 3.32-j*.262
            b = a-.27
            for t in sides:
                beam3((t*a,s*a,z),(-t*b,s*b,z+5.8),.37,'a35e32')
                beam3((s*a,t*a,z),(s*b,-t*b,z+5.8),.37,'a35e32')
            block(0,s*a,z,2*a+.41,.35,.41,timber)
            block(s*a,0,z,.35,2*a+.41,.41,timber)
        block(0,4*s,19.01,8.2,.14,.14,'52382e')
        block(4*s,0,19.01,.14,8.2,.14,'52382e')
        for j in range(-4,5,1 if fine else 2):
            block(j,s*4,18.36,.13,.13,1.31,timber)
            block(s*4,j,18.36,.13,.13,1.31,timber)
            block(.65*j,s*2.76,20.07,.15,.13,1.81,'f0d7a1')
            block(s*2.76,.65*j,20.07,.13,.15,1.81,'f0d7a1')
    if fine:
        # Six flights and alternating landings inside the trestle.
        for j in range(6):
            z = 2.9*j
            s = 1 if j%2 else -1
            block(1.96*s,0,z,1.07,3.27,.21,'654132')
            for i in range(10):
                block((1.45-.32*i)*s,.78*s,z+.29*i,.34,1.48,.15,'b57642')
            for y in (0,1.51*s):
                beam3((1.6*s,y,z-.18),(-1.57*s,y,z+2.72),.22,'53352b')
                beam3((1.6*s,y,z+.92),(-1.57*s,y,z+3.82),.12,'876137')
                for t in sides:
                    block(t*1.55*s,y,z+1.73-1.42*t,.12,.12,1.12,timber)
    block(0,0,17.52,8.36,8.36,.49,'754932')
    block(0,0,18.58,5.51,5.51,1.72,'b33b24')
    block(0,0,20.04,5.46,5.46,1.62,'325366')
    block(0,0,19.33,5.94,5.94,.19,'fac985')
    taper(0,0,20.89,7.87,7.87,2.5,.09,'b42f18')
    block(0,0,20.89,7.91,7.91,.23,'e8783e')
    tube((.1,0,23),(.1,0,26),.086,.066,'533433',4)

def arch_stones(cx, y, z, radius, border, depth, colors, n):
    # Keystone and individual radial voussoirs, with solid soffits.
    for i in range(n):
        start = len(vertices)
        for side in sides:
            for j in (i,i+1):
                a = tau*j/(2*n)
                for r in (radius,radius+border):
                    vertices.append((cx+r*cos(a),y+depth*.5*side,z+r*sin(a)))
        for face in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]:
            faces.append((tuple(start+j for j in face),colors[i%len(colors)]))

def arched_door(x,y,z,r,h,s,fine):
    block(x,y,z+h*.5,2*r,.27,h,dark)
    tube((x,y-.13,z+h),(x,y+.13,z+h),r,r,dark,12)
    if fine:
        arch_stones(x,y+.13*s,z+h,r,.34,.43,['cea471','ebcf96'],11)
        for side in sides:
            block(x+side*(r+.18),y+.13*s,z+h*.5,.34,.46,h,'e8c788')
            block(x+side*.4*r,y+.21*s,z+.46*h,.79*r,.14,h*.92,'733725')
            block(x+side*.24*r,y+.28*s,z+.47*h,.14,.12,.32,brass)

def mission_church(fine):
    clay, sand = 'b74622','f3b760'
    block(0,0,3.54,17.63,14,18.79,'d48434')
    hip(0,0,12.79,18,14.7,4.14,clay)
    for s in sides:
        x = 7.42*s
        # Both towers face the road. The side arcades are the first thing
        # a rider sees, and the two open bell chambers line up from the side.
        block(x,-4.76,5.25,5.06,5.74,22.8,sand)
        for z in [4.1,12.96,16.56,22.13]:
            block(x,-4.76,z,5.67,6.26,.55,'a8492b')
            block(x,-4.76,z+.39,5.8,6.42,.24,'fcd694')
        for u in sides:
            for v in sides:
                block(x+u*1.95,-4.76+v*2.26,19.5,1.08,1.17,5.53,sand)
                if fine:
                    block(x+u*2.37,-4.76+v*2.75,10.48,.61,.52,12.15,'e49240')
                    tube((x+u*2.27,-4.76+v*2.55,22.44),(x+u*2.27,-4.76+v*2.55,24.09),.31,.06,'f3b461')
        tube((x,-4.76,18.06),(x,-4.76,22.4),.16,.16,dark)
        loft([(18.44,1.23,1.23,x,-4.76),(18.93,.89,.89,x,-4.76),(20.28,.6,.6,x,-4.76),
              (20.45,.27,.27,x,-4.76)],'7d5236',8)
        courses([(22.42,2.52,2.52,x,-4.76),(23.72,2.58,2.58,x,-4.76),
                 (25.12,1.84,1.84,x,-4.76),(26,.41,.41,x,-4.76)],12,
                lambda k,i: '168580' if i%2 else '2b6562')
        block(x,-4.76,26.86,.19,.19,2.41,dark)
        block(x,-4.76,27.23,1.56,.19,.19,dark)
        arched_door(0,s*7.11,-.33,2.1,5.46,s,fine)
        # Recessed rose window and a scalloped central pediment.
        tube((0,6.91*s,10.32),(0,7.44*s,10.32),1.81,1.81,'ffe0a2',16)
        tube((0,7.35*s,10.32),(0,7.52*s,10.32),1.39,1.39,glass,16)
        for j in range(-2,3):
            height = 4.67-abs(j)*1.03
            block(j*1.88,s*7.18,12.62+height*.5,1.9,1.1,height,sand)
            block(j*1.88,s*7.18,12.62+height,2.04,1.43,.34,clay)
        for u in [-4.6,-1.34,2,5.13]:
            block(s*8.83,u,8.35,.27,1.66,3.86,glass)
            tube((8.69*s,u,10.21),(8.97*s,u,10.21),.84,.84,glass,10)
            if fine:
                block(s*8.83,u,6.44,.72,2.1,.29,'ffce83')
                block(s*9.02,u,8.24,.17,.1,3.71,'e38d39')
        if fine:
            for j in range(8):
                a = tau*j/8
                beam3((0,7.55*s,10.32),(1.41*cos(a),7.55*s,10.32+1.41*sin(a)),.12,brass)
            block(s*9.97,-4.76,11,.17,1.68,3.84,glass)
            block(s*10.08,-4.76,9.1,.51,2.1,.36,plaster)
            block(s*9.97,-4.76,11,.21,.17,3.82,brass)

def borgo_gate(fine):
    # Full depth stone vault. Both facades have the same headroom so the
    # rider can approach from either side on the connected network.
    stone = 'b16a3d'
    for i in range(20):
        start = len(vertices)
        for y in (-3.18,3.18):
            for j in (i,i+1):
                a = tau*j/40
                x = 6.28*cos(a)
                vertices.extend([(x,y,5.12+6.28*sin(a)),(x,y,14.38)])
        for face in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3)]:
            faces.append((tuple(start+j for j in face),stone))
    block(0,0,14.45,14,7,.54,'e6ae6e')
    for s in sides:
        x = s*10.16
        block(x,0,5.31,7.83,8.32,31.42,stone)
        taper(x,0,-5,9.21,9.65,10,.86,'935538')
        block(x,0,5.06,8.32,8.9,.45,limestone)
        block(x,0,20.78,8.65,9.21,1.18,'cb874d')
        block(x,0,21.57,9.2,9.49,.47,'edbe7b')
        block(s*20.17,0,.68,12.53,5.75,23.41,'a96135')
        block(s*20.17,0,12.46,12.78,6.1,.38,'d98a50')
        for u in range(-2,3):
            for t in sides:
                block(x+u*1.94,t*4.12,22.58,1.05,1.08,1.73,stone)
                if abs(u)<2:
                    block(x+t*3.94,u*2.08,22.58,1.15,1.08,1.73,stone)
            if fine:
                block(s*20.2+u*2.63,0,12.99,1.16,5.89,1.2,stone)
        for t in sides:
            for u in (-1.48,1.48):
                block(x+u,t*4.16,17.05,1.28,.18,2.78,glass)
                tube((x+u,t*4.12,18.4),(x+u,t*4.26,18.4),.64,.64,glass,10)
            # Hanging wine-red and ochre banners with a swallowtail cut.
            block(x,t*4.32,14.65,3.69,.32,.28,'653323')
            for j in range(-2,3):
                h = 6.1+abs(j)*.54
                block(x+.59*j,t*4.34,14.52-h*.5,.6,.12,h,'a22221' if j else 'efb44b')
            if fine:
                for u in range(-2,3):
                    block(x+1.62*u,t*4.18,19.95,.68,.87,1.12,'8b4e31')
                for i in range(6):
                    for u in sides:
                        block(x+u*3.48,t*4.19,6.35+i*2.41,1.01,.22,.71,'cf9157')
        arch_stones(0,3.17*s,5.12,6.22,.92,.79,['d7955e','edbe82','c18455'],19 if fine else 11)
        block(0,3.57*s,12.05,1.14,.42,1.74,'f0d496')
    for j in range(-3,4):
        block(1.81*j,0,15.37,1.21,6.65,1.43,stone)

def sandstone_spire(fine, shape=0):
    # Offset, asymmetric ribs follow the same bedding through the entire
    # formation. The ledges break independently around its circumference.
    rock = [(-8,4.74),(0,4.32),(3.1,3.73),(4.03,3.91),(4.45,3.21),(8.99,2.42),
            (9.5,2.91),(10.2,2.89),(10.41,2.24),(12.48,1.93),(13.1,2.49),
            (13.73,2.32),(14.39,1.39),(15.67,1.22),(15.81,3.07),(16.42,3.65),
            (18.06,3.77),(19.84,2.98),(20.22,2.59),(21.46,.69)]
    colors = ['9f3820','b64122','cf5a2a','ee9862','bf4f20','9d311b','e56c39','edaa68',
              'dd6736','994022','db7543','ffbd7d','b94024','792f24','a34229','b74626',
              'c7552c','de7133','f08f48']
    # Interleave two taller fins and more weathered needles among the
    # capstones. Avoid repeating a stack of identical horizontal ledges.
    if shape == 1:
        rock = [(-8,4.59),(.2,4.59),(3,3.98),(6.37,3.86),(6.79,3.37),
                (15.2,3.21),(15.47,3.65),(16.22,3.32),(22.55,2.1),(26,1.52),(26.87,.48)]
        colors = ['ab4223','b6492b','cc5f32','e08d4a','bb4426','a43a25','dc8344','c65229','bc472a','de7838']
    if shape == 2:
        rock = [(-8,4.53),(.24,4.41),(3.1,3.91),(4.5,2.63),(11,1.89),(12.71,1.62),
                (13.38,1.96),(19.42,1.45),(19.84,1.62),(22.54,.64),(23.16,.22)]
        colors = ['873427','bb4f2c','d66739','b54222','dc6c38','dd9252','cc6333','aa4923','d4602e','f19251']
    start = len(vertices)
    n = 13 if fine else 8
    breadth = [.79,.49,.93][shape]
    courses([(z,r,r*breadth,.058*z+.29*sin(z*.43),.16*sin(z)) for z,r in rock],n,
            lambda k,i: colors[k],.17)
    for i in range(start,len(vertices)):
        x,y,z = vertices[i]
        a = (i-start)%n*tau/n+.17
        ridge = .09*sin(a*3+z*.08)+.053*sin(a*5)
        vertices[i] = (x*(1+ridge),y*(1+ridge),z+.16*x-.13*y+.084*sin(a*4))
    if fine:
        for i in range(7):
            a = i*tau/7
            x,y = 3.78*cos(a),3.17*sin(a)
            h = 3.65+2.42*sin(a*2) + (5.8 if shape and i%3==0 else 0)
            loft([(-5,1.2,1.3,x,y),(h*.41,1.4,1.26,x,y),(h,.86,.81,.94*x,.95*y),
                  (h+.59,.28,.33,.79*x,.78*y)],colors[i%3],6,a,.135)

# A separate scene keeps the metre-scale buildings accessible for editing
# without the kilometre-wide cliffs in the main kit obscuring them.
landscape = bpy.data.scenes.new('Open world landmarks')
landmarks = {}
buildings = [
    ('paifang', ceremonial_gate), ('pagoda', five_storeys), ('temple', temple_hall),
    ('tile-house', lambda fine: temple_hall(fine, village=True)),
    ('stave-church', stave), ('turf-home', turf), ('horreo', granary),
    ('lookout', lookout_tower), ('mission', mission_church),
    ('town-gate', borgo_gate), ('hoodoo', sandstone_spire),
    ('sandstone-fin', lambda fine: sandstone_spire(fine,1)),
    ('sandstone-needle', lambda fine: sandstone_spire(fine,2)),
]
for fine in (True,False):
    collection = bpy.data.collections.new('Roadside' if fine else 'Distant')
    landscape.collection.children.link(collection)
    for i,(name,build) in enumerate(buildings):
        build(fine)
        key = name if fine else name+'-far'
        obj_name = 'world-'+key
        save(obj_name)
        bake_contacts(obj_name)
        landmarks[key] = library.pop(obj_name)
        obj = bpy.data.objects[obj_name]
        bpy.context.collection.objects.unlink(obj)
        collection.objects.link(obj)
        obj.location = ((i%4-1.5)*50, i//4*42-42, 0)
    collection.hide_viewport = not fine
    collection.hide_render = not fine

# Small roadside scenes use independent colours and baked contact shade.
# Append after the main kit so no existing tree or landmark seed moves.
wayside = {}
def scene_piece(name):
    save(name)
    bake_contacts(name)
    wayside[name] = library.pop(name)
    bpy.data.objects[name].location = (12*len(wayside), -22, 0)

def tuft(x, y, z, k):
    for i in range(7):
        a = i*2.4
        u,v = cos(a),sin(a)
        start = len(vertices)
        h = k*rand(.29,.64)
        vertices.extend([(x,y,z-.09),(x+k*(.24*u-.08*v),y+k*(.24*v+.08*u),z+h*.88),
                         (x+.51*k*u,y+.51*k*v,z+h),(x+k*(.24*u+.08*v),y+k*(.24*v-.08*u),z+h*.88)])
        faces.append(((start,start+1,start+2,start+3),['89914e','507043','638347'][i%3]))

# Split branch, ochre heartwood and two moss-covered stones.
tube((-.86,.26,.12),(.85,-.22,.19),.17,.105,'674335',6)
tube((.85,-.22,.19),(.867,-.225,.19),.089,.084,'c78b51',6)
tube((-.46,.14,.12),(-.28,.39,.45),.074,.042,'634331',4)
for x,y,k in [(-.55,-.25,.44),(.31,.09,.38)]:
    loft([(-.16,k,k*.87,x,y),(.23,k*.9,k*.83,x,y)],'777460',5,rough=.15)
    loft([(.21,k*.92,k*.86,x,y),(.39,k*.66,k*.57,x+.05,y)],'697344',5,rough=.08)
# Curved bracken leaves with folded leaflets under a rotting log.
# Reuse two-sided triangles, keeping the entire group in one draw.
def bracken(x,y,length,turn):
    for j in range(6):
        a = turn+2.4*j
        u,v = cos(a),sin(a)
        h = length*(.86+.14*cos(a*3))
        def p(t,w):
            return (x+h*(u*t-v*w), y+h*(v*t+u*w), -.05+h*(2.32*t-1.74*t*t+.36*abs(w)))
        for k in range(4):
            t=.11+.195*k
            width=.145-.021*k
            first=len(vertices)
            vertices.extend([p(t,0),p(t+.13,width),p(t+.29,0),p(t+.13,-width)])
            faces.append(((first,first+1,first+2),['48633c','6f8447','58763e'][j%3]))
            faces.append(((first+2,first+3,first),['749050','95a75d','7d994d'][j%3]))
bracken(.76,.19,.68,1.3)
bracken(-.02,-.31,.78,.2)
# Preserve downstream asset seeds.
for _ in range(14): rand(0,1)
scene_piece('copse')

# Short rows of grain with gaps between the planted strips.
for j in range(4):
    x = (j-1.5)*.51
    for i in range(4):
        y = (i-1.5)*.66
        h = rand(.39,.66)
        loft([(-.18,.19,.47,x,y),(h,.088,.43,x+.06,y)],['aa9247','c3a959','d1b76c'][(j+i)%3],4,tau/8)
scene_piece('barley')

# Small orchard tractor, exhaust, steering wheel, cab and mudguards.
for x,r in [(-.68,.64),(.95,.39)]:
    for s in [-1,1]:
        tube((x,s*.5,r-.07),(x,s*.88,r-.07),r,r,'3d3b34',10)
        tube((x,s*.89,r-.07),(x,s*.91,r-.07),r*.57,r*.57,'ddd2ac',8)
        tube((x,s*.92,r-.07),(x,s*.94,r-.07),r*.26,r*.26,'9a452f',6)
block(.06,0,.57,2.52,.92,.44,'693d32')
block(.71,0,.99,1.32,.93,.53,'bd4935')
block(1.38,0,1.02,.04,.74,.38,'313637')
block(-.58,0,1.49,1.2,1.08,1.21,'456370')
block(-.58,0,2.15,1.41,1.29,.12,'e6d3ad')
for s in [-1,1]:
    block(-.61,.64*s,1.28,1.36,.51,.11,'b24731')
    for x in [-1.17,0]:
        block(x,.55*s,1.67,.077,.07,.87,'673d31')
    block(1.39,.36*s,1.17,.06,.12,.1,'fff1c1')
tube((.48,.33,1.18),(.48,.33,1.94),.055,.046,'4e483d')
scene_piece('tractor')

# A touring bike with open wheels and a rider resting on a low stone wall.
def cycle(x,y):
    for c in [-.54,.54]:
        start = len(vertices)
        for i in range(14):
            a = tau*i/14
            for r in [.296,.352]:
                vertices.append((x+c+r*cos(a),y,.34+r*sin(a)))
        for i in range(14):
            a,b = start+2*i,start+2*((i+1)%14)
            faces.append(((a,b,b+1,a+1),'2e3031'))
    a,b,c,d,e = [(x+u,y+.012,h) for u,h in [(-.54,.34),(-.18,.77),(0,.31),(.35,.76),(.54,.34)]]
    for u,v in [(a,b),(b,c),(c,d),(a,c),(b,d),(d,e)]:
        tube(u,v,.026,.026,'bd5434',4)
    tube(b,(x-.24,y,.93),.019,.019,'42403d',4)
    block(x-.24,y,.94,.24,.1,.047,'433e3c')
    tube(d,(x+.33,y,.95),.024,.019,'434549',4)
    block(x+.42,y,.96,.16,.37,.036,'45413e')

cycle(-.57,-.39)
block(.01,.08,.23,2.65,.43,.7,'948577')
block(.01,.08,.62,2.69,.55,.13,'c1ae93')
loft([(.66,.21,.18,.72,0),(1.17,.246,.18,.71,-.11)],'347286',6)
loft([(1.17,.126,.118,.7,-.14),(1.43,.14,.138,.7,-.15)],'b7734e',7)
loft([(1.36,.185,.18,.7,-.14),(1.52,.121,.118,.7,-.12)],'eee8d8',7)
for s in [-1,1]:
    x = .72+s*.124
    tube((x,0,.74),(x,-.41,.63),.115,.094,'354154',5)
    tube((x,-.41,.63),(x,-.51,.155),.08,.054,'b5724b',5)
    block(x,-.56,.114,.145,.27,.112,'eeeadd')
    tube((.72+s*.214,-.1,1.13),(.72+s*.265,-.35,.93),.072,.062,'347286',5)
    tube((.72+s*.265,-.35,.93),(x,-.5,.75),.057,.042,'c28462',5)
scene_piece('rest-stop')

# A garden gate with a blue enamel letterbox and terracotta geranium pots.
for s in [-1,1]:
    block(s*1.38,.22,.33,.53,.73,.96,'978570')
    block(s*1.38,.22,.83,.57,.76,.092,'c3ac8b')
    loft([(.82,.31,.32,s*1.33,.24),(1.2,.22,.25,s*1.34,.27)],'677639',5,rough=.12)
    block(s*1.04,0,.49,.35,.37,1.36,'a89379')
    block(s*1.04,0,1.2,.43,.43,.13,'d8c5a6')
for j in range(7):
    block((j-3)*.244,0,.52,.193,.085,.99-.055*abs(j-3),'627b76')
for z in [.26,.74]:
    block(0,-.076,z,1.83,.08,.087,'475f56')
block(-1.04,-.233,.84,.325,.174,.26,'345266')
block(-1.04,-.325,.9,.214,.02,.025,'f5ddaf')
for x in [.71,1.14]:
    loft([(-.07,.14,.14,x,-.36),(.33,.2,.2,x,-.36)],'b45b3a',6)
    tuft(x,-.36,.29,.62)
    for i in range(4):
        u,v = x+.113*cos(1.57*i),-.36+.1*sin(1.57*i)
        loft([(.49,.047,.05,u,v),(.61,.092,.084,u,v)],'d75551' if i%2 else 'efa09a',4)
scene_piece('garden-gate')

# Local limestone trough with a pair of fluted courses, brass tap and a
# continuous bead of water. Negative Y faces the street.
block(0,0,.03,2.38,1.24,.42,'857565')
for s in [-1,1]:
    block(0,s*.49,.37,2.21,.18,.51,'bca88c')
    block(s*1.04,0,.37,.18,.9,.51,'ae9a83')
    block(0,s*.49,.65,2.29,.21,.115,'dcceb4')
    block(s*1.04,0,.65,.21,.85,.115,'d1bea2')
block(0,0,.57,1.95,.85,.08,'579a93')
block(0,.63,1,.85,.42,2.41,'b8aa96')
for z,w in [(1.89,.95),(2.14,1.05)]:
    block(0,.63,z,w,.57,.13,'e0d1b3')
loft([(2.17,.52,.34,0,.63),(2.52,.11,.08,0,.63)],'9c8371',4,.78)
tube((0,.45,1.42),(0,-.11,1.42),.095,.071,'93703b',6)
tube((0,-.10,1.4),(0,-.14,.6),.022,.032,'b4e3de',4)
scene_piece('fontaine')

# A striped parasol, seated club rider, espresso and a bike against the rail.
cycle(-.28,-.85)
block(-.24,-.71,.56,2.39,.075,.09,'495349')
for x in [-1.34,.9]:block(x,-.71,.24,.085,.085,.7,'495349')
tube((0,.26,-.13),(0,.26,2.61),.043,.038,'8b6947',5)
for j in range(12):
    a,b=tau*j/12,tau*(j+1)/12
    first=len(vertices)
    vertices.extend([(0,.26,2.68)]+[(r*cos(t),.26+r*sin(t),z) for r,t,z in
                     [(1.28,a,2.22),(1.28,b,2.22),(1.28,a,2.09),(1.28,b,2.09)]])
    ink='f4ead1' if j%2 else 'b34430'
    faces.extend([((first,first+1,first+2),ink),((first+1,first+3,first+4,first+2),ink)])
loft([(.72,.49,.48,0,.26),(.79,.49,.48,0,.26)],'f3dfb2',8)
loft([(.79,.045,.045,-.21,.05),(.9,.062,.062,-.21,.05)],'fffbef',6)
block(.79,.29,.45,.45,.49,.09,'775139')
block(.98,.29,.66,.08,.49,1.04,'775139')
for s in [-1,1]:
    y=.28+s*.135
    block(.8,y,.2,.08,.08,.52,'775139')
    tube((.79,y,.54),(.43,y,.48),.116,.083,'292d3b',4)
    tube((.43,y,.48),(.34,y,.105),.07,.05,'bc795b',4)
    block(.29,y,.08,.24,.095,.105,'dfded8')
    tube((.65,y,1.05),(.46,y,.85),.072,.053,'27687c',4)
    tube((.46,y,.85),(.23,y,.85),.052,.044,'bf805d',4)
tube((.8,.28,.52),(.62,.28,1.09),.18,.207,'307e91',6)
tube((.6,.28,1.07),(.53,.28,1.33),.13,.14,'ba805e',6)
tube((.54,.28,1.27),(.56,.28,1.41),.17,.13,'e5dbbe',6)
scene_piece('cafe')

# Bread stall. Baguettes and round loaves, chalkboard and canvas valance.
for x in [-1.06,1.06]:
    block(x,0,1.07,.081,.086,2.53,'75543b')
block(0,0,.37,2.22,.84,1.02,'946645')
block(0,0,.9,2.35,.96,.092,'c59158')
block(.51,-.445,.54,.79,.05,.43,'2f4641')
for i in range(3):block(.51,-.478,.64-.094*i,.44-.067*i,.02,.025,'f4ead2')
for j in range(9):
    x=(j-4)*.273
    ink='4c7f73' if j%2 else 'f3e5bf'
    block(x,0,2.3,.275,1.87,.09,ink)
    block(x,-.89,2.15,.275,.093,.25,ink)
    if j<4:
        tube((x,-.15,.94),(x+.09,.15,1.49),.066,.054,'daa34c',5)
    else:
        loft([(.94,.141,.161,x,0),(1.07,.108,.13,x,0)],'ca883e',6)
scene_piece('boulangerie')

# Small parked two-seat car. Wheels and roof stay in the 1.85 m envelope.
block(0,0,.49,3.04,1.43,.57,'546e76')
block(.07,0,.95,1.73,1.32,.56,'324751')
block(.07,0,1.28,1.87,1.39,.13,'dfded2')
for s in [-1,1]:
    block(.04,s*.67,.98,.12,.048,.61,'dddccc')
    for x in [-1.,1.]:
        tube((x,s*.63,.27),(x,s*.79,.27),.31,.31,'292a31',8)
        tube((x,s*.79,.27),(x,s*.81,.27),.15,.15,'b2aba1',6)
    block(1.53,s*.49,.58,.055,.32,.13,'eee9c8')
    block(-1.53,s*.48,.6,.055,.27,.12,'b0422d')
scene_piece('voiture')

# Brown hare, crouched hindquarters, black-tipped ears and a pale tail.
loft([(.084,.233,.091,-.04,0),(.21,.32,.14,-.045,0),(.375,.174,.102,-.106,0)],'926347',7,.13,.06)
tube((.097,0,.24),(.22,0,.39),.104,.117,'ac7c55',6)
tube((.22,0,.38),(.36,0,.38),.107,.046,'b18c66',5)
for s in [-1,1]:
    tube((.181,.065*s,.435),(.089,.12*s,.658),.036,.025,'946345',4)
    tube((.089,.12*s,.658),(.082,.13*s,.698),.025,.008,'382f2e',4)
    tube((.26,.078*s,.411),(.269,.094*s,.412),.015,.014,'292428',5)
    tube((-.178,.084*s,.172),(-.071,.08*s,.036),.07,.037,'875538',4)
    tube((.14,.073*s,.2),(.235,.073*s,.032),.037,.023,'ad8157',4)
tube((-.316,0,.214),(-.397,0,.257),.066,.045,'ece3cb',5)
scene_piece('hare')

# Subalpine stone pine, Jura spruce and orchard elm. Wind-sheared
# crowns assembled around a bent leader. Each companion model uses
# the same source dimensions and wind direction for its silhouette.
for species,height,width,lean,deciduous in [
        ('arolla',9.4,2.1,1.05,False), ('jura-spruce',9.75,2.27,.28,False),
        ('orchard-elm',8.4,2.58,.44,True)]:
    blades = []
    for i in range(7):
        a = i*2.39
        z = height*(.32+i*.083 if not deciduous else .45+i*.061)
        r = width*(1-i*.086 if not deciduous else .72)
        blades.append((z,r,lean*z/height + cos(a)*r*.31,sin(a)*r*.33,a))
    for far in [False, True]:
        tube((0,0,-.17),(lean*.78,0,height*.78),.235,.097,'62554a',3 if far else 5)
        for i in ([0,3,6] if far else range(7)):
            z,r,x,y,a=blades[i]
            top = height if i==6 else min(height-.6,z+height*(.35 if far else .23))
            rings=[(z,r*.93,r*.83,x,y)]
            if deciduous and not far: rings.append(((z+top)*.5,r,r*.89,x+.16,y))
            rings.append((top,.085,.078,lean*top/height,0))
            loft(rings,'ffffff' if i else '394f3f',3 if far else 5,a,.09)
        save(species+'-far' if far else species)

# Small village scenes, all within the tested wayside cylinder.
# Iberian azulejo wash house, arched cap and weathered tile bands.
block(0,.35,.82,2.25,.25,1.92,'d8bc91')
for i in range(-4,5):
    x=i*.24
    block(x,.35,1.79+.31*(1-(i/5)**2),.245,.31,.16,'ae6948')
    for j in range(3):
        block(x,.211,.68+j*.24,.233,.04,.233,'397087' if (i+j)%2 else 'ebe0c2')
block(0,-.18,.24,2.38,1.06,.53,'b89e79')
block(0,-.18,.52,2.06,.83,.03,'579298')
for x in [-.66,.66]:
    tube((x,.2,1.24),(x,-.15,1.24),.044,.044,'716044')
    tube((x,-.15,1.26),(x,-.15,.51),.019,.011,'b9dbe0')
scene_piece('lavadero')

# Italian bar terrace with striped awning and outdoor menu.
for s in [-1,1]:
    block(s*1.04,.43,1.12,.075,.075,2.57,'506758')
    block(s*.88,-.43,.48,.44,.47,.091,'996344')
    for y in [-.61,-.23]:
        block(s*1.05,y,.29,.055,.055,.74,'574434')
        block(s*.71,y,.29,.055,.055,.74,'574434')
    block(s*1.08,-.42,.78,.063,.5,.5,'a26745')
for i in range(-5,6):
    x=i*.214
    ink='3f7163' if i%2 else 'f2dfb6'
    block(x,0,2.32,.216,1.62,.11,ink)
    block(x,-.78,2.19,.216,.07,.22,ink)
tube((0,-.42,0),(0,-.42,.91),.082,.054,'45524b')
tube((0,-.42,.9),(0,-.42,.96),.56,.56,'e1c798',10)
for x in [-.28,.28]:
    tube((x,-.41,.96),(x,-.41,1.08),.068,.086,'f5eddb')
block(.02,-.31,1.14,.28,.05,.36,'374741')
for i in range(4):block(.02,-.34,1.24-i*.064,.19-i*.015,.02,.014,'f7e8d2')
scene_piece('trattoria')

# French roadside wayshrine on a fieldstone plinth, boxwood and poppies.
for z,w in [(.05,.97),(.34,.75),(.68,.81)]:
    block(0,0,z,w,w,.36,'a79a83' if z<.5 else 'cabda3')
block(0,0,1.62,.18,.18,1.67,'665c4d')
block(0,0,2.03,1.08,.18,.16,'665c4d')
for i in range(5):
    a=tau*i/5
    x=.74*cos(a)
    y=.74*sin(a)
    loft([(-.06,.41,.42,x,y),(.37,.31,.33,x,y),(.54,.16,.17,x,y)],'536739',5,a,.09)
    tube((x,y,.51),(x,y,.62),.068,.09,'bd5943')
scene_piece('calvaire')

# Lines of washing over a garden wall. Pegged corners carry the cloth.
block(0,.26,.23,2.72,.35,.68,'a9997c')
for s in [-1,1]:block(s*1.27,.26,1.12,.07,.07,2.45,'695541')
tube((-1.27,.26,2.26),(1.27,.26,2.26),.018,.018,'674939',4)
for i,ink in enumerate(['faf0df','af6c45','9ab3bb','e3d1a5']):
    x=(i-1.5)*.57
    block(x,.25,1.89,.51,.035,.74,ink)
    block(x,.25,1.47,.5,.034,.18+i*.06,ink)
    for s in [-1,1]:block(x+s*.18,.25,2.25,.045,.089,.115,'795139')
scene_piece('linge')

# A club rider rolling up to meet the group at the terrace.
cycle(0,0)
tube((-.23,0,.98),(.13,0,1.37),.145,.187,'356778',6)
tube((.127,0,1.36),(.21,0,1.52),.084,.097,'aa6844',5)
tube((.21,0,1.47),(.26,0,1.65),.109,.125,'b37550',6)
loft([(1.59,.157,.128,.26,0),(1.72,.099,.085,.244,0)],'efca66',7)
for side in [-1,1]:
    y=side*.128
    tube((-.23,y,.99),(.089,y,.696),.106,.084,'232f40',5)
    tube((.089,y,.696),(-.026,y,.335),.066,.045,'b87850',5)
    block(.01,y,.301,.22,.115,.076,'ecdfc8')
    tube((.12,y,1.33),(.232,y,1.126),.071,.047,'356778',5)
    tube((.232,y,1.126),(.446,y,.95),.05,.038,'ae7349',5)
scene_piece('visitor')

# Surveyed skyline sites use metre-scale meshes all the way to the roadside.
# Below-ground plinths key the structures into the sloped summit DEM.
summits = {}
def summit_piece(name):
    save(name)
    bake_contacts(name)
    summits[name] = library.pop(name)
    bpy.data.objects[name].location = (len(summits)*100, -180, 0)

def antenna(z, tip, radius, bands):
    for i in range(bands):
        def section(j):
            return z+(tip-z)*j/bands, radius*(1-.79*j/bands)
        a, r = section(i)
        b, s = section(i+1)
        tube((0,0,a),(0,0,b),r,s,'cd4234' if i%2==0 else 'f4ede0',8)

chalk, shade, glazing = 'efe9d7', 'abb4b5', '344858'
# Ventoux: white weather station, two strip windows, cantilevered watch room.
block(-1.6,0,1.3,15.4,11,15,shade)
block(-1.6,0,6.1,15.6,11.2,4.2,chalk)
block(-1.6,0,7,15.7,11.3,1.1,glazing)
block(-1.6,0,8.8,16,11.9,.65,'cbc6b4')
block(0,0,16,8.4,8.4,14.2,chalk)
for level in [12,16,20]:
    for s in [-1,1]:
        block(0,4.21*s,level,4.8,.12,1.25,glazing)
        block(4.21*s,0,level,.12,4.8,1.25,glazing)
for z,r,h,ink in [(23,6.7,.76,shade),(23.7,6.1,2.1,chalk),(25,6.3,1.8,glazing),
                  (26.2,6.8,.67,chalk),(27,4.2,1.5,shade),(28.7,2.9,2.4,chalk)]:
    tube((0,0,z-h/2),(0,0,z+h/2),r,r,ink,12)
for i in range(12):
    x,y = 6.29*cos(tau*i/12),6.29*sin(tau*i/12)
    tube((x,y,24),(x,y,26),.17,.17,chalk,4)
antenna(29.8,50,1.55,7)
summit_piece('ventoux')

# Collserola: three corners hung from the needle, alternating steel and glass.
tube((0,0,-10),(0,0,184),5.2,4.1,'d4cfc1',10)
for i in range(13):
    z = 94+i*4.2
    loft([(z,22,22,0,0),(z+3.9,22,22,0,0)],'476478' if i in (0,1,6,9) else '657c87',3)
    loft([(z+3.55,23,23,0,0),(z+4.2,23,23,0,0)],'dce0db',3)
for i in range(3):
    x,y = cos(tau*i/3),sin(tau*i/3)
    tube((22*x,22*y,94),(22*x,22*y,149),.8,.8,shade,5)
    for sign in (-1,1):
        tube((21*x,21*y,146),(4*x-sign*2*y,4*y+sign*2*x,181),.26,.26,glazing,4)
tube((0,0,181),(0,0,224),2.75,1.85,'b3bfc1',8)
antenna(224,266,1.9,9)
summit_piece('collserola')

# Pic du Midi: paired telescope cupolas with slit shutters and a broadcast mast.
block(-4,0,-1,35,16,18,'9e9283')
block(-4,0,8,36,17,1.1,'dfd6bf')
for x,y,r in [(-14,1,6.2),(7,-2,4.4)]:
    tube((x,y,8),(x,y,12),r,r,shade,12)
    tube((x,y,11.4),(x,y,12.6),r*1.04,r*1.04,glazing,12)
    loft([(12.6+r*sin(tau*i/20),r*cos(tau*i/20),r*cos(tau*i/20),x,y)
          for i in range(5)]+[(12.6+r,.15,.15,x,y)],'f6f2e7',12)
    block(x,y,12.6,.19*r,2.03*r,.28*r,glazing)
    for i in range(6):
        def shutter(j):
            return (x,y+r*cos(tau*j/12),12.6+r*sin(tau*j/12))
        tube(shutter(i),shutter(i+1),.093*r,.093*r,glazing,4)
tube((0,0,8),(0,0,53),3.1,1.85,chalk,8)
for z in [25,41,50]:
    tube((0,0,z),(0,0,z+1.6),4.6,4.6,shade,10)
antenna(53,100,1.65,11)
summit_piece('pic-du-midi')

# Roadside vignettes. Each fits one cleared 1.85 m circle.
timber, rail, reed = '76543d', '987653', 'd4ac6c'
def uprights(half, height, ink=timber):
    for x in [-half, half]:
        block(x,0,(height-.24)/2,.135,.15,height+.24,ink)

# Jura milk collection shelter with copper and tinned churns.
uprights(1.02,1.76)
block(0,0,.54,2.4,.95,.16,rail)
gable(0,0,1.73,2.4,1.12,.36,'75483a',.1)
block(0,0,2.1,2.61,.12,.09,'a96849')
for x,r,col in [(-.62,.24,'af633e'),(.03,.26,'a7b3b0'),(.61,.2,'cf8551')]:
    loft([(.62,r,r,x,0),(1.05,r,r,x,0),(1.17,.65*r,.65*r,x,0),(1.25,.65*r,.65*r,x,0)],col,8)
    tube((x,0,1.25),(x,0,1.31),r*.81,r*.73,'596975',8)
    for sign in [-1,1]:
        tube((x+sign*r,0,.97),(x+sign*(r+.06),0,1.1),.027,.023,iron,4)
tuft(-1.06,0,0,.9)
scene_piece('milk-shelter')

# A step stile, winding limestone capstones and two timbers.
for side in [-1,1]:
    for j in range(5):
        for i in range(2):
            x = side*(.59+.56*i)
            block(x,0,j*.225-.03,.55,.65-.046*j,.24,['877e69','b1aa94','a09b84'][(i+j)%3])
    block(side*.32,0,.62,.13,.15,1.72,timber)
    block(0,side*.35,.27,.68,.23,.54,'9d977d')
for j in range(3):
    block(0,0,.44+.29*j,.71,.135,.13,rail)
block(0,0,.65,.79,.78,.15,timber)
tuft(1.12,.42,0,.7)
scene_piece('stone-stile')

# Vines trained along two wires, dusty violet grape clusters.
uprights(1.39,1.59,rail)
for z in [.74,1.25]:
    block(0,0,z,2.8,.034,.034,iron)
for i in range(4):
    x = -.96+.64*i
    tube((x-.12,0,-.18),(x,0,1.13),.082,.054,timber)
    for j in range(2):
        a,b = x-.16+j*.32,.94+rand(-.08,.14)
        loft([(b,.23,.19,a,0),(b+.29,.37,.31,a,0),(b+.53,.24,.14,a+.03,0)],
             ['6e823e','839141','506a40'][(i+j)%3],6,rough=.17)
        tube((a,-.16,b-.15),(a,-.16,b+.09),.041,.124,'514361',5)
scene_piece('vine-rack')

# Timber drying rail with net floats and a lobster pot.
uprights(1.35,1.73,'5b625e')
block(0,0,1.56,2.87,.13,.13,rail)
for i,col in enumerate(['d77932','ede7d4','357688','cb4a39','e0a939']):
    x = -.99+.34*i
    z = .72+i*.1
    tube((x,0,z),(x,0,1.57),.02,.024,reed,4)
    loft([(z-.19,.06,.06,x,0),(z-.1,.155,.155,x,0),(z+.12,.155,.155,x,0),(z+.2,.06,.06,x,0)],col,6)
    tube((x,0,z),(x,0,z+.049),.161,.161,'fff2d6',6)
for i in range(3):
    tube((.88,0,i*.16-.1),(.88,0,i*.16+.048),.49-i*.06,.44-i*.06,rail,9)
scene_piece('fishery')

# A rock cairn, trail blaze and cushions of saxifrage.
for j in range(6):
    x,r,z = rand(-.09,.09),.62-.083*j,j*.23
    loft([(z-.24 if j==0 else z-.05,r*.74,r*.64,x,0),(z+.12,r,r*.79,x,0),(z+.24,.7*r,.53*r,x+.03,0)],
         ['767479','908986','aba294'][j%3],6,rough=.13)
for i in range(3):
    block(.04,-.39,.27+i*.061,.29,.052,.065,'c54439' if i==1 else 'eee9d9')
for x in [-.84,.85]:
    tuft(x,0,0,.94)
    for i in range(5):
        a,b=x+rand(-.2,.2),rand(-.18,.18)
        tube((a,b,.18),(a,b,.28),.038,.075,'efdaad',4)
scene_piece('trail-cairn')

# A corrugated stock tank with an iron feed pipe.
tube((0,0,-.27),(0,0,1.38),1,1,'89918a',12)
for i in range(7):
    z=.08+.21*i
    tube((0,0,z),(0,0,z+.064),1.042,1.042,'ac6943' if i in (0,5) else 'b4b1a0',12)
tube((0,0,1.38),(0,0,1.61),1.08,.25,'995539',12)
tube((1.22,0,-.22),(1.22,0,1.77),.072,.072,iron)
tube((1.23,0,1.76),(.09,0,1.76),.081,.081,iron)
scene_piece('stock-tank')

# Pink proteas, woody stems with pale centres.
for i in range(7):
    x,y = .92*cos(i*2.4),.6*sin(i*2.4)
    z = rand(.74,1.28)
    tube((x*.43,y*.44,-.21),(x,y,z),.075,.034,timber)
    loft([(.04,.22,.21,x*.7,y*.7),(z*.61,.48,.41,x,y),(z-.06,.24,.22,x,y)],['54613d','7b8349','737947'][i%3],6,rough=.13)
    loft([(z-.16,.055,.05,x,y),(z,.158,.158,x,y),(z+.2,.116,.116,x,y)],'c75d5d',6)
    tube((x,y,z+.2),(x,y,z+.25),.095,.055,'f1cb84',6)
scene_piece('protea')

# Cut spruce stacked under a bark roof, exposed end grain.
for j in range(3):
    for i in range(4-j):
        x,z = (i-(3-j)*.5)*.57,.14+j*.49
        tube((x,-.66,z),(x,.66,z),.285,.28,'61493a',7)
        for side in [-1,1]:
            tube((x,.65*side,z),(x,.68*side,z),.235,.23,reed,7)
gable(0,0,1.398,2.46,1.49,.28,'51463c',.06)
scene_piece('log-stack')

# Bundles of rice straw hung over a bamboo field rail.
for x in [-1.22,1.22]:
    for y in [-.54,.54]:
        tube((x,y,-.19),(x,0,1.69),.056,.041,'8a7a48')
tube((-1.49,0,1.45),(1.49,0,1.45),.073,.073,timber)
for i in range(6):
    x = -1.02+.41*i
    for side in [-1,1]:
        tube((x,.37*side,.52+rand(-.08,.09)),(x,0,1.57),.215,.09,reed if i%2 else 'b39050',6)
        tube((x,.105*side,1.26),(x,.088*side,1.33),.144,.137,timber,5)
scene_piece('rice-dryer')

# Split the large cliff meshes into a separate cacheable asset. Each Vite
# chunk must stay below the service worker's 2 MiB precache limit.
dest = Path(os.environ['TERRAE_DIR']) / 'src/shared-scene'
cliffs = {name: library.pop(name) for name in ('cingles', 'falaise', 'jura-bluff', 'sandstone-rim', 'red-dome', 'teide', 'roque', 'lava-wall', 'lava-fan', 'izana')}
for name, data in [('ride-models', library), ('ride-cliffs', cliffs), ('ride-landmarks', landmarks), ('ride-wayside', wayside), ('ride-summits', summits)]:
    folder = root/'packages/terrae-worlds/src/shared-scene' if name in ('ride-cliffs', 'ride-landmarks') else dest
    (folder/(name+'.json')).write_text(json.dumps(data,separators=(',',':'))+'\n')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'tools/ride-models.blend'),compress=True)
