"""Regional walls, fences and bridges, in metres with +Y up. Run from rideplanner with Blender.

Each mesh is sculpted in three passes. The exported triangle boundaries
let the renderer drop small details while keeping the main silhouette.
"""
from pathlib import Path
from math import sin, cos, tau, pi
from random import Random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import points, faces, face, box, loft, save, export, library

# Paint slots in the editable collection. The runtime keeps white for
# per-instance pigments such as the local masonry colour.
WHITE, DEEP, LEAF, BARK = 'ffffff', '254d39', '83a13d', '77523b'
SEAM, STRATA, EDGE = '665667', '9c8976', 'ead5aa'
IRON, BOLT = '394457', 'ffbd66'
levels = []


def tier():
    levels.append(len(faces))


def finish(name):
    assert len(levels) == 2 and 0 < levels[0] < levels[1] < len(faces)
    save(name, 14)
    library[name]['levels'] = levels.copy()
    levels.clear()


def tri(a, b, c, ink):
    i = len(points)
    points.extend([a, b, c])
    face((i, i+1, i+2), ink)


def beam(a, b, radius, tip, colour, sides=4):
    # Tapered stems, braces and roots. Cross sections face down the beam.
    from mathutils import Vector
    axis = Vector(b)-Vector(a)
    up = Vector((0,1,0)) if abs(axis.normalized().y) < .96 else Vector((0,0,1))
    u = axis.cross(up).normalized()
    v = axis.normalized().cross(u)
    k = len(points)
    for p,r in [(a,radius),(b,tip)]:
        for i in range(sides):
            ang = tau*(i+.5)/sides
            points.append(tuple(Vector(p)+r*(u*cos(ang)+v*sin(ang))))
    for i in range(sides):
        j = (i+1)%sides
        face((k+i,k+j,k+i+sides),colour)
        face((k+j,k+j+sides,k+i+sides),colour)
    for i in range(1,sides-1):
        face((k,k+i+1,k+i),colour)
        face((k+sides,k+i+sides,k+i+1+sides),colour)


def crown(x,y,z,rx,ry,rz,a,col=WHITE,shade=DEEP,n=6):
    k = len(points)
    for i in range(n):
        t = a+tau*i/n
        r = 1+.17*sin(7.7*t)
        points.append((x+rx*r*cos(t),y+.29*ry*sin(t*4.3),z+rz*r*sin(t)))
    points.extend([(x+.14*rx,y+ry,z+.13*rz),(x-.08*rx,y-.66*ry,z)])
    for i in range(n):
        j = k+(i+1)%n
        face((k+i,k+n,j),col)
        face((k+i,j,k+n+1),shade)


# Four-metre units with buried toes and staggered joints. The upper faces
# are deliberately uneven. Lichens and vines occupy the shaded side.
for name in ['dryStone','slate','adobe','ashlar']:
    rng=Random(469)
    box(0,-.55,0,4,.55+.86,.45,SEAM,.79)
    tier()
    count=4 if name=='slate' else 2 if name=='adobe' else 3
    for j in range(count):
        u=-2
        while u<1.98:
            size=rng.uniform(.57,1.03)*3/count
            if j%2 and u==-2: size*=.54
            v=2 if u+size>1.82 else u+size
            h=.86/count
            w=rng.uniform(.56,.71)
            col=WHITE if rng.random()>.51 else STRATA
            a=(u+v)*.5
            loft([(a,j*h-.11,0,v-u+.008,w),(a,(j+1)*h-.119,0,(v-u)*.984,w*.94)],
                 col,4,rng.uniform(-.041,.041))
            u=v
    tier()
    for j in range(8):
        x=-1.75+j*.5
        h=rng.uniform(.14,.28) if name=='dryStone' else rng.uniform(.14,.18)
        loft([(x,.76,0,.51,.73),(x,.87+h*.38,0,.49,.69),
              (x,.87+h,0,.41,.58)],EDGE if j%3 else WHITE,4,.035*sin(j*4.86))
    if name in ('slate','dryStone'):
        for i in range(6):
            crown(-.87-.05*i,.94-i*.11,.34,.18,.13,.1,i,LEAF,DEEP,4)
    finish(name)


for name in ['chestnut','cedarRail','bambooRail','pastureGate']:
    gate = name=='pastureGate'
    for s in [-1,1]:
        x=s*1.91
        loft([(x,-.5,0,.2,.2),(x,1.04,0,.18,.18),(x+.03,1.16,0,.14,.13)],BARK,4)
    for h in [.39,.87]:
        box(0,h,0,4,.129,.114,STRATA)
    tier()
    if name in ('cedarRail','pastureGate'):
        for side in [-1,1]:
            beam((side*1.85,.45,.069),(-side*1.85,.95,.069),.071,.071,BARK)
    else:
        box(0,.64,0,4,.08,.08,BARK)
    if gate:
        for i in range(-2,3):
            box(i*.67,.29,-.042,.125,.79,.095,EDGE)
    for s in [-1,1]:
        for y in [.38,.9]:
            box(1.91*s,y,0,.225,.087,.232,IRON)
    tier()
    for s in [-1,1]:
        for f in [-1,1]:
            for y in [.42,.94]:
                crown(s*1.91,y,f*.114,.047,.046,.039,.2,BOLT,IRON,4)
    if name=='bambooRail':
        for i in range(5):
            for h in [.39,.86]: box(.73*(i-2),h,0,.043,.15,.13,EDGE)
    if gate:
        box(1.47,.85,.1,.79,.075,.086,IRON)
    finish(name)

# Eight-metre outer face on a hillside crossing. The top sits on the
# outer shoulder. The carriageway and all trainer samples are independent.
for name in ['rubble','dressed','lattice','iron','lashed']:
    masonry = name in ('rubble','dressed')
    timber = name in ('lattice','lashed')
    body = STRATA if masonry else BARK if timber else IRON
    box(0,-.52,0,8,.64,.78,body)
    box(0,.92,0,8,.14,.27,EDGE if masonry else BARK if timber else BOLT)
    for x in [-3.6,3.6]:
        box(x,-4.1,0,1.08,4.21,.97,SEAM,.79)
        box(x,.08,0,.49,1.14,.49,body,.91)
        box(x,1.18,0,.59,.19,.59,EDGE if masonry else BOLT,.88)
    if masonry:
        box(0,.09,0,7.23,.84,.37,SEAM)
    else:
        for i in [-2,-1,0,1,2]: box(1.2*i,.09,0,.14,.92,.16,body)
    tier()
    if masonry:
        for i in range(12):
            def arch(j,r,z):
                t=j*pi/12
                return (r*cos(t),-3.23+r*.86*sin(t),z)
            for s in (-1,1):
                a,b=arch(i,3.17,s*.38),arch(i+1,3.17,s*.38)
                c,d=(a[0],-.39,a[2]),(b[0],-.39,b[2])
                tri(a,b,c,STRATA)
                tri(c,b,d,STRATA)
                # Both sides of the spandrel face outwards.
                if s > 0:
                    for l in [-1,-2]:
                        p,q,r,mat = faces[l]
                        faces[l] = (q,p,r,mat)
                beam(arch(i,3.07,s*.38),arch(i+1,3.07,s*.38),.25,.25,
                     EDGE if i%2 else WHITE)
        for j in range(9):
            box(j*.79-3.16,.11,0,.774,.76,.421,WHITE if j%3 else STRATA)
    else:
        box(0,.49,0,8,.085,.134,IRON)
        for j in range(6):
            a=1.2*j-3.6
            beam((a,.12,0),(a+1.2,.92,0),.074,.074,body)
            beam((a+1.2,.12,0),(a,.92,0),.074,.074,body)
        for s in (-1,1):
            beam((3.61*s,-3,0),(1.15*s,-.37,0),.25,.25,body)
    tier()
    for i in range(-4,5):
        if masonry:
            box(i*.84,1,0,.823,.157+(.03*sin(i) if name=='rubble' else 0),.51,EDGE)
        else:
            box(.9*i,-.37,0,.146,.41,.9,BARK if timber else BOLT)
            for z in [-.46,.46]:
                crown(.9*i,-.18,z,.067,.067,.052,.1,EDGE,IRON,4)
        if name=='lashed' and abs(i)<=3:
            box(i*1.17,.82,0,.206,.15,.25,EDGE)
    if name=='dressed':
        for s in [-1,1]:
            for j in range(3): box(3.6*s,.31+j*.29,0,.535,.09,.535,EDGE)
    finish(name)

export('ride-landscape','landscape-models')
