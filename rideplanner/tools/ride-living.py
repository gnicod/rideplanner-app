"""Blender source for the Living Worlds travelling scenery collection."""
import sys
from pathlib import Path
from math import cos, sin, tau

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import box, loft, save, export

wood, bronze, slate, lime, ivory = '754331','eeab38','324054','88a742','fff2cd'


def bulb(x, y, z, w, h, d, ink, n=7):
    loft([(x, y+a*h, z, b*w, b*d) for a,b in
          [(-.5,.38),(-.21,1),(.2,.94),(.5,.31)]], ink, n)


# Roof edges rise at the corners, overlapping ridge tiles catch the light.
for name, wall, roof in [('watch-pavilion','ae3525','264458'),('tea-room','74452e','44525c')]:
    box(0,-.8,0,4.7,1.15,3.8,'807769')
    box(0,.35,0,3.5,2.7,2.85,wall)
    for s in [-1,1]:
        for x in [-1.96,0,1.96]:
            box(x,.34,s*1.72,.23,2.89,.23,wall)
            box(x,2.72,s*1.72,.36,.25,.36,bronze)
        for x in [-.81,.81]:
            box(x,.74,s*1.45,1.31,1.73,.11,'ffce73',lamp=True)
            for i in [-1,0,1]:
                box(x+i*.34,.68,s*1.53,.045,1.91,.042,wood)
        box(s*1.77,1.01,0,.12,1.21,1.71,'ffc969',lamp=True)
    for i in range(-4,5):
        h=2.91+(abs(i)*.138)**2
        loft([(i*.59,h,0,.65,4.66),(i*.57,h+.42,0,.63,2.46),
              (i*.54,4.29,0,.61,.25)], roof)
    box(0,4.26,0,5.31,.17,.23,bronze)
    save(name,26)

for name, wall, roof, shutter in [('trattoria','edaf62','a7462a','308776'),
                                   ('croft-shop','dbd2b7','4a4350','8f302d'),
                                   ('boathouse','ad3028','373749','e9ebe5')]:
    box(0,-1.23,0,5.12,1.45,3.82,'706b67')
    box(0,.2,0,5,4.37,3.7,wall)
    loft([(0,4.51,0,5.58,4.42),(0,6.14,0,5.34,.4)],roof)
    box(1.7,4.6,.47,.54,1.85,.56,wall)
    box(1.7,6.34,.47,.73,.19,.74,roof)
    for s in [-1,1]:
        for j in [-1,0,1]:
            x=1.55*j
            if j:
                box(x,.6,s*1.86,1.13,1.38,.13,'ffc968',lamp=True)
            else:
                box(0,.2,s*1.86,1.04,2,.18,wood)
            box(x,2.83,s*1.86,.74,1.14,.11,'ffd882',lamp=True)
            for sign in [-1,1]:
                box(x+.529*sign,2.75,s*1.9,.26,1.3,.14,shutter)
        for j in range(-4,5):
            box(j*.56,2.23,s*2.35,.57,.18,1.31,ivory if j%2 else shutter)
        box(2.51*s,2.51,0,.096,1.25,1.42,'ffd187',lamp=True)
    save(name,26)

for name, leaf, shade in [('fig','72a644','426736'),('judas','f28eae','af4674'),('frost','e7f2fe','8397bd')]:
    loft([(0,-.88,0,.58,.54),(.16,2.21,0,.36,.33),(-.45,4.4,.11,.13,.16)],wood,6)
    for i in range(5):
        a=i*2.4
        x,z=1.36*cos(a),1.42*sin(a)
        y=3.35+i*.5
        loft([(.12,1.63+i*.23,0,.22,.21),(x,y,z,.17,.18)],wood,5)
        bulb(x,y+.4,z,3.1,2.41,2.44,shade if i%2 else leaf)
        bulb(x+.39,y+1.24,z,2.28,1.64,2,leaf)
    save(name,26)

# Fans of pine on cliffs, with the leeward side shortened by the wind.
for name, leaf, tip in [('cedar','285648','548657'),('spruce-snow','314f5d','e5eef5')]:
    box(0,-.91,0,.48,7.77,.48,wood,.55)
    for i in range(5):
        w=4.2-i*.61
        loft([(.27,1+i*1.18,0,w,.96*w),(0,3.97+i*1.18,0,.11,.17)],leaf,7,i)
        loft([(.27,1.68+i*1.18,0,w*.85,w*.8),(0,4.05+i*1.18,0,.1,.15)],tip,7,i)
    save(name,26)

# One bay with hieroglyph relief and a paired oil bowl.
loft([(0,-1,0,2.25,2.22),(0,6.83,0,1.61,1.61)],'c98346',10)
for h,w,c in [(.15,2.45,'ebad57'),(5.95,1.9,slate),(6.35,2.21,bronze),(6.81,2.78,'267c83')]:
    loft([(0,h,0,w,.98*w),(0,h+.43,0,w*1.12,w*1.12)],c,10)
for i in range(5):
    box(0,1+i*.87,-.99,.22,.62,.11,slate)
    box(0,1.25+i*.87,-1,.67,.11,.11,bronze)
save('lotus',26)

loft([(0,-1,0,.81,.81),(0,1.66,0,.36,.36),(0,1.99,0,1.32,1.32)],slate,8)
loft([(0,1.89,0,1.32,1.32),(0,2.06,0,1.42,1.42)],bronze,8)
for i in [-1,0,1]:
    loft([(i*.32,2,0,.49,.5),(i*.27,2.4,.12,.43,.33),(i*.35+.2,3.4-abs(i)*.6,0,.04,.05)],'ff9224',6,lamp=True)
save('brazier',26)

# The rig is assembled in local metres. Legs pivot independently at the shoulder and hip.
for name, coat in [('bay','8c3d21'),('grey','d8caba'),('chestnut','bf642d')]:
    bulb(0,1.35,0,1.93,.89,.76,coat,9)
    loft([(.59,1.41,0,.81,.63),(1.04,2.24,0,.46,.39)],coat,7)
    loft([(.46,1.65,0,.37,.31),(.87,2.35,0,.4,.19)],'352434',6)
    bulb(1.16,2.22,0,.65,.49,.39,coat)
    bulb(1.48,2.02,0,.45,.32,.36,'594039')
    for s in [-1,1]:
        box(.99,2.36,s*.14,.16,.28,.1,coat,.28)
        box(1.24,2.24,s*.18,.067,.067,.035,'151323')
    loft([(-1.59,.66,0,.21,.23),(-1.31,1.36,0,.47,.31),(-.8,1.56,0,.34,.29)],'402735',6)
    save(name,26)
    loft([(0,-1.22,0,.17,.14),(-.1,-.58,0,.18,.18),(0,.12,0,.33,.23)],coat,5)
    box(.02,-1.33,0,.26,.17,.19,'312534')
    save(name+'-leg',26)

export('ride-living','living-models')
