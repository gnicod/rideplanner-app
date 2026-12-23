"""Generate the editable journey assets and Terrae's indexed, Y-up palette meshes.
Run blender --background --factory-startup --python tools/ride-journeys.py in rideplanner.
"""
import sys
from pathlib import Path
from math import cos, sin, tau
from random import Random

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import box, loft, save, face, points, export

rng = Random(6218)

# Inti Punku. Battered ashlar walls, recessed niches, a sun medallion and
# red, ochre and turquoise woven friezes flanking a 12 m road opening.
for s in (-1,1):
    box(9*s,-9,0,6.6,10,5,'746555')
    for j in range(8):
        for i in range(3):
            x = s*(6.85+i*2.08+j*.093)
            box(x, .92+j*1.16, 0, 2.08, 1.15, 5-j*.17, rng.choice(['c19c6e','bb8855','b19170','d8b27f']),.97)
        for k in (-1,1):
            box(s*(8.9+j*.085),1.1+j*1.16,k*(2.5-j*.085),1.49,.78,.15,'654534',.81)
    box(9.6*s,10,0,6.6,.59,4.6,'e0b56d')
    for i in range(4):
        box((13.2+i*1.45)*s,-5,0,1.56,14-i*1.83,4.46,'ab835e',.94)
box(0,8.48,0,16.9,1.53,3.8,'926044')
box(0,9.96,0,22.9,.65,4.65,'e6b56f')
for i in range(-9,10):
    box(i*1.13,10.58,0,1.14,.6,3.54,['ca4930','edaf32','347e7a'][i%3])
for s in (-1,1):
    for i in range(16):
        a,b = tau*i/16,tau*(i+1)/16
        n=len(points)
        def ray(t,r):
            points.append((cos(t)*r,11.31+sin(t)*r,s*2.47))
        ray(a,1.48)
        ray(b,1.48)
        ray((a+b)/2,2.1 if i%2 else 2.51)
        ray(0,0)
        face((n,n+2,n+1) if s==1 else (n+1,n+2,n),'ffad24')
        face((n,n+1,n+3) if s==1 else (n+1,n,n+3),'f6bf39')
save('sun-portal')

# Split Balinese candi bentar with moss courses, flanking steps and niches.
for s in (-1,1):
    for j in range(8):
        x=s*(7.9+1.52*j)
        box(x,-7,0,1.6,12.7-.64*j,8,'625951',.99)
        box(x,5.63-.64*j,0,1.68,.22,8.1,'9fa745')
    for j in range(10):
        w=7.21-j*.65
        x=s*(5.82+w/2)
        y=5.56+j*1.48
        box(x,y,0,w,1.23,w*.88,'493d3a' if j%2 else '644a3c',.95)
        box(x,y+1.16,0,w+.57,.32,w*.88+.61,'a46a42')
        box(x,y+1.45,0,w+.49,.18,w*.88+.58,'72702e')
        for edge in (-1,1):
            if j<6:
                box(x,y+.13,edge*w*.44,.65,.88,.4,'dba061',.57)
    for edge in (-1,1):
        box(s*8.15,-3,edge*4.8,1.24,6.33,1.24,'594d46')
        box(s*8.15,3.29,edge*4.8,1.13,1.32,1.13,'ffd87a',lamp=True)
        box(s*8.15,4.56,edge*4.8,2,.97,2,'433736',.19)
save('split-gate')

# Seven tiers of dark thatch on an ochre timber sanctuary.
box(0,-8,0,10,9.15,10,'65544a',.91)
for j in range(7):
    y=1+j*2.49
    w=11.6-j*1.22
    box(0,y,0,w*.5,1.52,w*.5,'9f431e')
    for k in (-1,1):
        for s in (-1,1):
            box(k*w*.17,y+.2,s*w*.25,.48,1.14,.13,'edc373',lamp=True)
    box(0,y+1.42,0,w,.26,w,'291f21')
    box(0,y+1.66,0,w*.99,.88,w*.99,'504039',.56)
    box(0,y+1.35,0,w+.05,.11,w+.05,'b77528')
box(0,18.43,0,2.66,3.5,2.66,'d19b34',.08)
save('meru')

# Painted adobe with an arcade, open gallery, braced doors and clay tile roof.
box(0,-6,0,9.65,7,7.44,'875c49')
box(0,.82,0,9.46,5.1,7.34,'fff1c4')
for s in (-1,1):
    for i in range(-2,3):
        x=i*1.85
        box(x,.88,s*3.68,1.16,2.16,.22,'496170',.93)
        box(x,3.76,s*3.68,.92,1.38,.2,'ffc765',lamp=True)
        box(x,3.7,s*3.88,.18,1.67,.24,'573d31')
        box(x,0,s*4.68,.22,5.91,.24,'724230')
    box(0,3.17,s*4.1,10.3,.28,1.8,'974925')
    box(0,4.24,s*4.9,10.3,.17,.13,'754138')
    for i in range(-13,14):
        box(i*.38,3.35,s*4.9,.08,.92,.11,'6e4537')
loft([(0,5.7,0,11.3,10.8),(0,7.8,0,10,.21)],'b34323')
box(0,7.74,0,10.6,.33,.41,'da7846')
save('adobe')

# Broken blue glacier with an open barrel vault. Every low block stays
# outside the shoulders, including at the narrowest end of the taper.
for s in (-1,1):
    for j in range(5):
        h=rng.uniform(14,26)
        x=s*(9.6+j*3.45)
        loft([(x,-18,0,6.4,14),(x,6,0,6.45,13),(x-s*2,h*.85,0,4.9,11),
              (x-s*2.1,h,0,3.6,8)],rng.choice(['6db5db','87cde0','beddee']),6)
        loft([(x-s*2,h*.85,0,5.1,11.25),(x-s*2.1,h+.7,0,3.6,8)],'ecf9fc',6)
        for edge in (-1,1):
            loft([(x,0,edge*6,3.2,3.1),(x-s*.8,h*.7,edge*6,1.3,1.32)],'427da6',5)
for j in range(-3,4):
    x=j*2.91
    box(x,12-abs(j)*.98,0,3.4,7+abs(j)*.86,14.7,'87cee8' if j%2 else '9ee1f1')
    box(x,18.54-abs(j)*.12,0,3.63,2+rng.random()*2,14.9,'e4f7ff',.76)
    for k in (-1,1):
        for t in range(3):
            loft([(x+t-1,8.72+rng.random()*1.55,k*7,.04,.04),(x+t-1,13,k*7,.96,.89)],'b8eeff',5)
save('ice-vault')

# Timber truss footbridge above a forest lane.
for s in (-1,1):
    for k in (-1,1):
        box(s*8.3,-13,k*2,1.32,26.6,1.37,'714934')
        box(s*8.3,13.43,k*2,1.7,.56,1.74,'b86d38')
        box(s*8.3,-8,k*2,2.75,11.6,2.78,'8d8874')
    box(0,8.91,s*2.04,48,.26,.27,'965232')
    box(0,11.15,s*2.04,48,.26,.27,'87452c')
    for i in range(-8,8):
        loft([(3*i,9,s*2,.4,.32),(3*i+3,11.21,s*2,.4,.32)],'ad703a')
        loft([(3*i+3,9,s*2,.4,.32),(3*i,11.21,s*2,.4,.32)],'ad703a')
box(0,8,0,48,1.11,4.4,'664538')
save('bush-bridge')

# Gondola cabin pivots at the carriage. Two opposing banks of glass.
box(0,-.28,0,1.1,.36,.33,'393438')
box(0,-2.18,0,.16,2,.16,'504849')
box(0,-2.44,0,2.93,.44,2.05,'f5ddaf',.84)
box(0,-4,0,2.79,1.57,1.96,'23465c')
box(0,-4.38,0,3.01,.71,2.04,'e4482b')
box(0,-4.62,0,2.39,.31,1.69,'433e40')
for s in (-1,1):
    for i in range(-2,3):
        box(i*.664,-3.84,s*.98,.082,1.48,.08,'eed9bc')
    box(0,-3.51,s*.993,2.78,.09,.08,'e79551')
    box(s*1.4,-3.89,0,.12,1.63,.18,'efbe7b')
save('gondola')

# A pack animal in a woven saddle cloth.
for s in (-1,1):
    for k in (-1,1):
        box(.51*s,-.22,.19*k,.126,1.14,.126,'8c573a')
        box(.512*s,-.12,.19*k,.16,.29,.15,'432f29')
loft([(0,.68,0,1.14,.35),(0,1.07,0,1.51,.71),(0,1.36,0,1.31,.45)],'ead5a9',8)
loft([(.55,1,0,.48,.51),(.77,1.94,0,.32,.31)],'e5cba1',7)
box(.89,1.86,0,.57,.31,.36,'efd3a7')
box(1.13,1.86,0,.28,.2,.29,'9d7358')
for s in (-1,1):
    box(.73,2.11,s*.11,.11,.32,.095,'d8ae87',.3)
    box(.94,2.03,s*.181,.06,.073,.028,'322630')
box(-.13,.77,0,.75,.66,.68,'d83629')
for j in range(3):
    box(-.13,.85+.14*j,0,.76,.072,.69,'facc38' if j%2 else '177c79')
save('llama')

# Round lookout on three fitted courses. Leave the clerestory open between
# pillars so sunlight and distant ridges can be seen through the monument.
loft([(0,-18,0,29,29),(0,0,0,29,29)],'665746',16)
for j in range(5):
    w=29-j*1.71
    y=j*1.6
    loft([(0,y,0,w,w),(0,y+1.6,0,w-.6,w-.6)],['b98b5b','93734e','dfad70'][j%3],16)
    loft([(0,y+1.52,0,w-.22,w-.22),(0,y+1.78,0,w-.24,w-.24)],'829442',16)
for i in range(12):
    a=tau*i/12
    x,z=8*cos(a),8*sin(a)
    loft([(x,8,z,2.4,2.7),(x,14.4,z,1.87,2.16)],'d7a971' if i%2 else 'b8895f',4,a)
    loft([(x,14.4,z,2.35,4.52),(x,15.2,z,2.35,4.52)],'815840',4,a)
    loft([(x,15.2,z,2.4,4.44),(x,15.85,z,2.4,4.44)],['c73b25','e8ae29','327378'][i%3],4,a)
loft([(0,8,0,4.6,4.6),(0,18,0,2.16,2.16)],'935736',7)
loft([(0,18,0,2.46,2.46),(0,20,0,.7,.7)],'ffc24c',7)
save('sun-observatory')

# A penjor bows over the lane. The gold leaf fan and pendant catch
# the first light from both directions on the temple road.
loft([(0,-1,0,.23,.23),(0,6.8,-.4,.15,.15),(0,9.3,-1.7,.11,.11),(0,10.1,-3.6,.09,.09)],'b57824',5)
loft([(0,9.15,-5.7,.08,.08),(0,10.1,-3.6,.11,.11)],'e7b243',5)
for j in range(7):
    z=-.4-j*.194
    y=6.8+j*.373
    for s in (-1,1):
        loft([(0,y,z,.11,.19),(s*.68,y+.56,z-.28,.13,.06)],'ffcb32' if j%2 else 'e85b28')
loft([(0,7.44,-5.7,.13,.13),(0,9.22,-5.7,.08,.08)],'b68537',5)
for j,(width,ink) in enumerate([(1.25,'fa7c24'),(.92,'fff49a'),(.68,'d14a20')]):
    y=8.24-j*.38
    loft([(0,y,-5.7,width,width),(0,y+.42,-5.7,.13,.13)],ink,8,lamp=j==1)
for x in [-.24,0,.24]:
    box(x,6.6-abs(x),-5.7,.14,1.14,.11,'ffcc44')
for j in range(5):
    box(0,.63+j*.64,-.07-j*.04,.35,.34,.36,'eb5832' if j%2 else 'f2c952')
save('penjor')

# A granite needle with split faces and a snow lip, in metres. Its
# neighbours vary in height and rotation so whole ranges can be instanced.
for j,(x,z,h,w) in enumerate([(0,0,121,26),(-11,3,101,15),(10,4,87,14),(1,-9,73,17),(-6,11,65,13)]):
    c=['66576a','836c76','927e83','67748b','706878'][j]
    angle=j*.71
    tip=x+4-j
    loft([(x,-48,z,w*1.4,w*1.32),(x,24,z,w*1.16,w*1.15),
          (x+3,.68*h,z,w*.76,w*.77),(tip,.93*h,z,w*.52,w*.48)],c,7,angle)
    loft([(tip,.926*h,z,w*.544,w*.52),(tip-2,h,z,.29*w,.31*w),
          (tip-3,h+4,z+1,.15*w,.13*w)],'e8f4ff',7,angle)
    for k in (-1,1):
        edge=z+k*w*.368
        loft([(x,7,edge,w*.79,w*.62),(x+3,.64*h,edge,w*.36,w*.32),
              (tip,.89*h,edge-k*w*.17,.74,.62)],'aaa4b5' if k<0 else '90818d',5,angle)
save('granite-spire')

# Red backcountry hut, triangular gable windows, narrow porch and chimney.
box(0,-7,0,10,7.55,9,'686562')
box(0,.54,0,9.8,4,8.5,'bf3c2b')
loft([(0,4.5,0,10,8.55),(0,8.7,0,.19,8.55)],'d8422e')
for s in [-1,1]:
    loft([(s*5.61,3.8,0,.49,9.64),(s*.05,8.9,0,.45,9.64)],'343f47')
    for j in [-1,1]:
        box(j*3,1.64,s*4.3,2.37,1.96,.14,'f7e6be')
        box(j*3,1.8,s*4.4,2.09,1.67,.11,'ffc86a',lamp=True)
        box(j*3,1.8,s*4.48,.13,1.67,.11,'fff3d4')
    box(0,.6,s*4.36,1.87,3.05,.32,'563b29')
    box(0,5.04,s*4.31,1.65,1.69,.13,'ffd876',lamp=True)
box(0,.35,5.4,9.93,.36,2.44,'b77d4e')
box(2.68,5,-2,1.04,4.26,.98,'5d4843')
box(2.68,9.24,-2,1.4,.28,1.3,'482e2d')
save('alpine-hut')

export('ride-journeys', 'journey-models')
