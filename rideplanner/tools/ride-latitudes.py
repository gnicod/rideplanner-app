"""Regional scenery. Run blender --background --factory-startup --python tools/ride-latitudes.py."""
import sys
from pathlib import Path
from math import cos, sin, tau
from random import Random

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import box, loft, save, export

rng = Random(2512)
cream, slate, dark, wood = 'fff3d4', '394355', '342132', '744332'


def store(name):
    save(name, 95)


def drum(x,y,z,w,h,ink,taper=1,n=10):
    loft([(x,y,z,w,w),(x,y+h,z,w*taper,w*taper)],ink,n)


def ellipsoid(x,y,z,w,h,d,c,n=8):
    loft([(x,y+a*h,z,b*w,b*d) for a,b in [(-.5,.4),(-.21,.93),(.18,1),(.5,.42)]],c,n)


def beam(a,b,w,c):
    x,y,z = a
    u,v,t = b
    if abs(y-v)<.04:
        box((x+u)/2,y-w/2,(z+t)/2,abs(x-u)+w,w,abs(z-t)+w,c)
    else:
        loft(sorted([(x,y,z,w,w),(u,v,t,w,w)],key=lambda p:p[1]),c)


# Lapland. Heavy folded caps of snow and bits of exposed dark needles.
for i in range(5):
    y = 1+2*i
    w = 5.3-.72*i
    loft([(0,y,0,w,w),(.2,y+2.7,0,w*.35,w*.35)],'29515a',7,i)
    loft([(0,y+.34,0,w*1.04,w*1.04),(.11,y+1.4,0,w*.84,w*.84),
          (.28,y+3.46,0,.32,.32)],'e4efff' if i%2 else 'd0e3fa',7,i)
drum(0,-2,0,.55,10,wood,.5,6)
store('snow-ghost')

# Transparent-looking segmented dome. The mullions sit outside the glass.
drum(0,-4,0,9.3,4.6,'695250',n=16)
for j in range(3):
    y0,w0 = [(0.56,9),(2.6,8),(4.25,5.3)][j]
    y1,w1 = [(2.6,8),(4.25,5.3),(5.05,.38)][j]
    loft([(0,y0,0,w0,w0),(0,y1,0,w1,w1)],['ffb759','e89357','6fa4ce'][j],16,lamp=j<2)
    drum(0,y0,0,w0+.19,.12,slate,n=16)
    for i in range(16):
        a=tau*i/16
        beam((w0*.5*cos(a),y0,w0*.5*sin(a)),(w1*.5*cos(a),y1,w1*.5*sin(a)),.12,slate)
store('glass-igloo')

for j,c in enumerate(['c48653','713a35','e8cb89','a54430','f0d7a1']):
    y,h = [(0,3.8),(3.8,.33),(4.13,.37),(4.5,.24),(4.74,2.1)][j]
    drum(0,y,0,9-y*1.18,h,c,(9-(y+h)*1.18)/(9-y*1.18),12)
loft([(0,0,4.52,2.2,.25),(0,3.8,2.24,.44,.28)],'ffbd4e',lamp=True)
for i in range(6):
    a=tau*i/6
    beam((3*cos(a),3,3*sin(a)),(-cos(a),8.6,-sin(a)),.13,wood)
store('lavvu')


def cottage(name, walls, roof, log=False):
    box(0,-5,0,9,5.34,8,'6d6261')
    box(0,.3,0,9,4.65,8,walls)
    loft([(0,4.93,0,9,8),(0,8.35,0,.08,8)],walls)
    for s in [-1,1]:
        loft([(5.19*s,4.72,0,.43,9.43),(.02*s,8.68,0,.46,9.43)],roof)
        for t in [-1,1]:
            box(4.4*t,.3,4*s,.25,4.72,.26,cream)
        for i in range(8):
            if log:
                box(0,.45+i*.58,4.02*s,9.4,.11,.14,'824038')
            else:
                box((i-3.5)*1.1,.42,4.02*s,.09,4.36,.1,walls)
        for x,y in [(-2.59,1.56),(2.59,1.56),(0,5.59)]:
            k=.72 if y>5 else 1
            box(x,y,4.09*s,1.92*k,2.12*k,.24,cream)
            box(x,y+.13,4.23*s,1.58*k,1.82*k,.1,'ffb647' if log else '44708a',lamp=True)
            box(x,y,4.32*s,.11,2.12*k,.08,cream)
            box(x,y+k,4.32*s,1.82*k,.11,.08,cream)
        box(0,.3,s*4.12,1.77,3.23,.25,cream)
        box(0,.3,s*4.28,1.49,3.06,.17,wood if log else '346984')
        box(0,.08,s*4.59,2.24,.39,1.13,'98867e')
        for z in [-2,1.5]:
            box(4.54*s,1.5,z,.19,2.1,2.25,cream)
            box(4.65*s,1.61,z,.1,1.86,2,'ffc562' if log else '496580',lamp=True)
            box(4.76*s,1.5,z,.1,2.1,.12,cream)
    box(2.2,5.5,-1.96,1.14,3.63,1.09,'735053')
    box(2.2,9.12,-1.96,1.4,.34,1.35,roof)
    store(name)


cottage('polar-cabin','ad3929','e9f4ff',True)
cottage('falu-house','bf3226','bc572d')
cottage('ochre-house','edaa35','b84b26')
cottage('croft','fff5dc','3f4146')

# Two wreaths hang from the flower-covered midsummer pole.
drum(0,-1,0,.58,13,'44622a',.6,7)
box(0,8.85,0,8.7,.45,.46,'2b7134')
for s in [-1,1]:
    for j in range(20):
        a=tau*j/20
        x,y=s*3+1.1*cos(a),7.6+1.1*sin(a)
        ellipsoid(x,y,0,.61,.62,.48,'437632',5)
        box(x,y,.23,.22,.21,.17,['ffc334','f77899',cream][j%3])
    for i,c in enumerate(['1362b4','ffd72f']):
        beam((0,11.67,i*.13),(s*(4.5-i*.76),9.2,0),.26,c)
        beam((s*4,9,0),(s*(4.7-i*.5),5.41,.7),.22,c)
for j in range(19):
    ellipsoid(-4+j*.44,9,.21,.54,.49,.59,['ffd831','4f9323',cream][j%3],5)
    box(.22*cos(j),2.3+j*.49,.25,.24,.31,.17,['f091a5','fed138',cream][j%3])
store('midsummer-pole')

for i,c in enumerate([cream,'dd3a24',cream,'dd3a24',cream]):
    drum(0,i*4.2,0,7-i*.72,4.2,c,(7-(i+1)*.72)/(7-i*.72),12)
drum(0,-7,0,8,7,'6f655e')
drum(0,21,0,5.5,.7,slate)
loft([(0,21.7,0,3.1,3.1),(0,25.15,0,3.1,3.1)],'ffe899',10,lamp=True)
drum(0,25.15,0,4.5,2,'a73225',.08)
for i in range(8):
    a=tau*i/8
    drum(1.59*cos(a),21.7,1.59*sin(a),.18,3.5,slate,n=5)
store('skerry-light')

# Hand-painted Dala horse monument.
red='df3820'
ellipsoid(0,4,0,6.6,3.56,2.82,red)
loft([(1.35,4,0,3.2,2.5),(2.38,8.59,0,1.48,1.36)],red,7)
ellipsoid(3.55,7.44,0,3.69,1.65,1.65,red)
for s in [-1,1]:
    for t in [-1,1]:
        loft([(s*2.15,0,.86*t,.82,.59),(s*1.87,4,.72*t,1.48,1.07)],red)
    box(2.23,8,.5*s,.65,1,.43,red,.2)
    box(3.05,7.83,s*.86,.26,.23,.12,dark)
    for j,col in enumerate([cream,'268b97','ffc032','1867ad']):
        box(-.22,3.82+j*.4,1.37*s,3.85-j*.31,.43,.21,col)
        beam((1.91+j*.38,5.37,1.21*s),(1.2+j*.37,7.2,1.02*s),.27,col)
    for j in [-1,0,1]:
        ellipsoid(-.22+1.12*j,4.55,s*1.52,.68,.59,.19,cream,6)
store('dala-horse')

# A keep and curtain walls on a granite outcrop.
stone='a18e76'
for x,z,w,d,h in [(-4,-2,19,17,26),(8,3,14,14,16),(-11,7,10,12,13)]:
    box(x,-7,z,w,7+h,d,stone)
    box(x,h-1,z,w+.68,1.3,d+.68,'86725f')
    box(x,h+.1,z,w*.83,1.07,d*.83,slate)
    for side in [-1,1]:
        for i in range(7):
            off=(i-3)/6
            box(x+w*off,h,z+side*d/2,1.1,1.65,.91,stone)
            box(x+w*side/2,h,z+d*off,.91,1.65,1.13,stone)
        for i in [-1,0,1]:
            for y in range(5,h-3,5):
                box(x+i*w*.29,y,z+side*d/2,.83,2.1,.31,dark)
                box(x+w*side/2,y,z+i*d*.29,.31,2.1,.82,dark)
    for i in [-1,1]:
        u,v=x+i*w*.5,z+i*d*.5
        drum(u,-5,v,4.25,h+7,stone,n=8)
        drum(u,h+1,v,5.23,1.52,'8e735d',n=8)
        drum(u,h+2.5,v,5.4,5.4,slate,.06,8)
store('loch-keep')

# Petra facade. The sandstone cliff continues above and behind the colonnade.
rose, trim, shade='e88b60','ffc08a','953f3e'
box(0,-9,-5,35,52,10,'bb5544')
for i in range(7):
    box(0,-2+i*.55,2.6,38-i*.7,.6,13-i*.95,trim if i%2 else rose)
box(0,1.7,.1,6.38,11,.74,'492334')
for x in [-15,-10,-4.5,4.5,10,15]:
    for y,h,w,c in [(1.6,1.45,3.35,trim),(3,13,2.29,rose),(15.9,.76,2.95,trim),(16.64,1.08,3.42,rose)]:
        drum(x,y,3.38,w,h,c,.91 if h>2 else 1,10)
for y,h,w,d,c in [(17.7,2.38,35,6,rose),(20,.75,36,6.4,trim),(23.1,1.1,34,4,shade),(24.14,.91,35,5,trim)]:
    box(0,y,d/2,w,h,d,c)
loft([(0,20.72,3.8,23,5.7),(0,24.49,3.8,.33,5.7)],rose)
for s in [-1,1]:
    beam((s*12,20.7,6.67),(0,24.5,6.67),.77,trim)
    box(11.9*s,25,1.26,9.7,11,2.58,rose)
    box(11.9*s,26,2.57,5,8,.27,shade)
    for x in [8.14,15.46]:
        drum(x*s,25,3,1.86,11.23,trim,.84,8)
    box(11.8*s,35,2.33,10.7,1.4,5.24,trim)
    beam((17*s,36.57,3.7),(7*s,40.5,3.7),1.06,trim)
drum(0,25,1,7.3,11.44,rose)
for i in range(7):
    a=tau*i/12
    drum(4.54*cos(a),25,1+4.54*sin(a),1.45,11.22,trim,.86,8)
drum(0,36,1,11,1.31,trim)
drum(0,37.31,1,11,3.8,rose,.21)
ellipsoid(0,42,1,2.5,3.4,2.5,trim)
store('treasury')

# Eroded stacks with offset sandstone beds.
for j,(x,z,w,h) in enumerate([(0,0,25,68),(12,-4,19,54),(-11,1,16,45),(4,9,14,41)]):
    last=(x,-26,z,w*1.38,w*1.3)
    for k,c in enumerate(['9a3e34','ba523e','d47650','b35748','df8253','bd5941','e09468']):
        width=w*(1-.073*k+rng.uniform(-.06,.06))
        row=(x+rng.uniform(-1,1),h*(k+1)/7,z+rng.uniform(-1,1),width,width*.82)
        loft([last,row],c,7,j*.52)
        last=row
store('siq-wall')

for s in [-1,1]:
    for i in [-1,0,1]:
        box(5.5*s,-1,4*i,.24,4,.24,wood)
    for j in range(12):
        z=j*.7-4
        loft([(5.89*s,2.7,z,.3,.75),(.04*s,4.89,z,.31,.75)],
             ['412034','902b2b','e9b46b','322530'][j%4])
        box(s*5.7,.05,z,.21,2.71,.75,'923239' if j%3 else dark)
    box(3*s,0,2.61,4,.61,1.61,'cf4528')
box(0,-1,0,.27,6.2,.27,wood)
store('caravan-tent')

# The pyramid itself uses the actual diagonal silhouette, with a light cap.
for i in range(18):
    w=100-5.5*i
    loft([(0,i*3.48,0,w,w),(0,(i+1)*3.48,0,w-5.19,w-5.19)],
         'ffe2a0' if i>=15 else ['eaba71','edba76','e7b46b'][i%3])
box(0,-18,0,100,18,100,'c68e4a')
store('giza-pyramid')

gold='dfa556'
box(0,-8,0,38,10,14,'bf8343')
ellipsoid(-5,5,0,27,9,12,gold)
for s in [-1,1]:
    box(10,2,s*3.81,17,2.6,3.14,'e9b567')
    ellipsoid(17,3.46,s*3.71,4,2.66,3.86,'edc07c')
    loft([(6,6,s*4,8,5),(6,14,s*3,6,5),(6,17,s*2.7,5,4)],gold)
loft([(6,7,0,11,10),(7,11,0,7,6),(7,16,0,8,9),(6,18,0,7,8)],'efbc74',8)
for s in [-1,1]:
    box(10.49,14,1.36*s,.65,.38,1.24,'885237')
    box(10.49,14.61,1.54*s,.69,.29,1.73,gold)
box(11.02,12.15,0,.86,.27,2.19,'a26641')
box(10.99,13,0,1.21,1.03,.82,gold,.78)
store('sphinx')

for s in [-1,1]:
    box(s*10,-8,0,15,28,10,gold,.8)
    box(s*10,19.5,0,13.43,1.36,9.27,'ffcf7e',1.06)
    for i in [-1,1]:
        box(10*s,17.92,i*4.38,12,.91,.32,'266779')
        for j in range(-2,3):
            box(10*s+j*2.16,4,i*4.9,.57,9,.41,'bd783e')
box(0,11.64,0,9,3.5,6,'e8ac55')
box(0,15,0,9.5,.66,6.74,'32717a')
store('nile-temple')
box(0,-4,0,5,6,5,'976346')
box(0,2,0,3.3,25,3.3,'bc6e3d',.56)
box(0,27,0,1.89,2.62,1.89,'ffce57',.024)
for j in range(11):
    for s in [-1,1]:
        box(0,3+j*2,(1.64-j*.056)*s,.67,.91,.16,'774232')
store('obelisk')

# The animals face +X. Keep the legs separate against the snow and grass.
for animal, coat, height in [('reindeer','796051',1),('highland-cow','be5723',.92),('camel','cf9248',1.45)]:
    camel=animal=='camel'
    shag=animal=='highland-cow'
    h=height
    ellipsoid(0,h,0,1.93 if not camel else 2.64,.78 if not shag else 1.16,.83 if shag else .68,coat)
    for i in [-1,1]:
        for j in [-1,1]:
            x=i*(.85 if camel else .62)
            z=j*.22
            loft([(x+.08*j,0,z,.113,.1),(x-.08*i,h*.45,z,.12,.1),(x,h,z,.29,.26)],coat,5)
            box(x+.08*j,-.05,z,.19,.16,.135,dark)
    if camel:
        ellipsoid(-.04,1.86,0,1.34,.9,.75,coat)
        for j in range(7):
            box(j*.16-.54,1.37,0,.165,.49,.79,['d04123','522435','e6ab55'][j%3])
        loft([(.74,1.34,0,.77,.68),(1.54,1.16,0,.69,.36),(1.94,2.38,0,.38,.31)],coat,7)
        ellipsoid(2.07,2.37,0,.71,.37,.31,coat)
    elif shag:
        for j in range(9):
            x=-.86+j*.2
            loft([(x,.14+.14*rng.random(),0,.07,.87),(x,.99,0,.33,1.02)],rng.choice(['cd6126','d5732a','a64119']))
        ellipsoid(1.02,1.05,0,.75,.91,.86,coat)
        ellipsoid(1.35,.86,0,.42,.31,.51,'d89876')
        for s in [-1,1]:
            loft([(1,1.24,.24*s,.24,.21),(.95,1.37,.79*s,.11,.14),(1.1,1.61,.94*s,.02,.02)],cream,6)
            box(1.55,.88,.12*s,.055,.061,.09,dark)
        for j in range(6):
            loft([(1.48,1.11+.13*rng.random(),j*.12-.3,.06,.045),(1.19,1.53,j*.12-.3,.34,.23)],'de762b')
    else:
        loft([(.57,.84,0,.64,.48),(1.04,1.68,0,.38,.28)],'d6c6af',7)
        ellipsoid(1.21,1.73,0,.66,.42,.34,coat)
        ellipsoid(1.53,1.63,0,.23,.17,.22,dark,5)
        for s in [-1,1]:
            box(1.3,1.78,s*.161,.064,.061,.05,dark)
            beam((1,1.81,s*.15),(.66,2.11,s*.43),.08,coat)
            for a,b in [((1,1.86,.11),(.73,2.23,.37)),((.73,2.23,.37),(.34,2.57,.54)),
                        ((.34,2.57,.54),(.52,2.89,.59)),((.78,2.19,.34),(1.09,2.55,.43)),
                        ((.57,2.37,.47),(.79,2.72,.47)),((1,1.91,.16),(1.31,2.22,.21))]:
                beam((a[0],a[1],s*a[2]),(b[0],b[1],s*b[2]),.057,'835c3e')
    store(animal)

# Egyptian lateen rig, one sloping spar and a long asymmetric triangular sail.
loft([(0,-.8,0,9,2.3),(0,.74,0,15,3.8)],'75432b',8)
loft([(0,.74,0,15.2,3.94),(0,1,0,15.4,4.07)],'297780',8)
drum(-1,1,0,.26,11,wood,n=6)
beam((-6,1.6,0),(3.8,16,0),.18,wood)
loft([(0,2,.15,10.48,.082),(1.42,8.5,.57,5.3,.102),(3.78,15.86,.1,.07,.064)],'fff1cb')
store('felucca')
export('ride-latitudes', 'latitude-models')
