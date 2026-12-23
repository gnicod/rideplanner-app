"""Regional architecture, wildlife and border passes for Ride Around the World."""
import sys
from pathlib import Path
from math import sin, cos, pi

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import box, loft, save, export, points, face

chalk, blue, wood, honey, gold = 'fff9ef', '1642af', '643828', 'df923f', 'ffc041'
ink, flame, glass = '24233b', 'c2382b', '324467'


def drum(y, w, h, c, taper=1, n=10, x=0, z=0):
    loft([(x,y,z,w,w),(x,y+h,z,w*taper,w*taper)], c,n)


def ball(x,y,z,w,h,d,c,n=8):
    loft([(x,y+a*h,z,b*w,b*d) for a,b in [(-.5,.4),(-.21,.93),(.18,1),(.5,.42)]],c,n)


def facade(w,d,count,y,frame=blue):
    for i in range(count):
        x=w*((i+.5)/count-.5)
        box(x,y,d/2,1.22,1.69,.2,frame)
        box(x,y+.12,d/2+.1,.82,1.37,.1,glass,lamp=True)


# Raised timber homes with open galleries and stairs
for x in [-4,0,4]:
    for z in [-3,3]:
        box(x,-2,z,.36,7.9,.36,wood)
box(0,2,0,9,.34,7,wood)
box(0,2.3,-.6,8.35,3.55,4.84,honey)
for x in [-3,-1,1,3]:
    box(x,3,1.83,1.2,1.92,.1,wood,lamp=True)
for i in range(15):
    box(-4.2+i*.6,2.3,3.33,.11,1,.1,honey)
box(0,3.27,3.33,9,.14,.16,honey)
for i in range(9):
    box(-3,i*.266,6-i*.3,1.6,.18,.33,wood)
box(0,5.7,0,11,.33,8,'ae4425')
loft([(0,6,0,11,8),(0,8.9,0,7,.26)],'ce6129')
# Bamboo braces, carved gable screens and ridge tiles.
for s in [-1,1]:
    for j in range(5):
        box(4.21*s,3.2,-2.16+j*.81,.095,1.76,.53,wood)
        box(4.27*s,3.44,-2.16+j*.81,.065,1.34,.33,glass,lamp=True)
    for x in [-2,2]:
        loft([(x,2.38,3,.18,.17),(x+1.79*s,5.51,3,.18,.17)],wood)
for j in range(7):
    box(0,6.11+j*.43,0,10.8-j*.62,.12,7.88-j*1.14,'8f301b')
save('rice-house')

for i in range(8):
    w=39-3.85*i
    drum(i*1.52-2,w,3.5,'729d26',.96,15,i*.57)
    drum(i*1.52+1.26,w*.983,.46,'bed832',1,15,i*.57)
save('rice-steps')

# A group of rounded limestone needles with a forest cap
for x,z,s in [(0,0,1),(-13,-3,.72),(10,5,.55)]:
    loft([(x,y*s,z,w*s,w*s*.86) for y,w in [(-18,37),(14,30),(38,19),(45,12)]],'798d7c',9)
    loft([(x,y*s,z,w*s,w*s*.86) for y,w in [(28,25),(42,18),(48,10),(50,4)]],'417942',9)
    # A stone buttress and hanging mats of jungle break up the bare flanks.
    for i in range(8):
        a = i*pi/4+.21
        r = (8+i%4)*s
        u,v = x+r*cos(a),z+r*.87*sin(a)
        h = (19+13*sin(i*3.93)+6*s)*s
        loft([(u,-9*s,v,11*s,10*s),(u,h,v,8*s,8*s),(u,h+4*s,v,4*s,3*s)],
             ['536763','9b997d','487951'][i%3],6)
        ball(u,h+3*s,v,10*s,9*s,9*s,['3e773a','6a9c33','255c3f'][i%3],5)
save('karst-pillar')

box(0,-5,0,17,11,11,chalk,.92)
for y in [1.1,3.6]:
    facade(16,11,7,y,wood)
box(0,5.8,0,17.4,.65,11.4,wood)
box(0,6.45,0,14,4,9,flame)
facade(14,9,5,7.6,wood)
for x in [-5.3,0,5.3]:
    for y,k in [(10,.98),(12.45,.64)]:
        box(x,y,0,6*k,.45,10*k,wood)
        box(x,y+.44,0,6*k,1.34,10*k,gold,.46)
        box(x,y+1.78,0,3*k,.8,4*k,flame)
    drum(14.7,.78,1.9,gold,.1,6,x)
save('gompa-hall')

for i in range(3):
    box(0,i*.47-.8,0,5-i*.45,1.27,5-i*.45,chalk)
ball(0,2.48,0,4,3.25,4,chalk,12)
box(0,3.8,0,1.9,1,1.9,gold)
for i in range(9):
    drum(4.8+i*.32,1.89-i*.19,.34,gold,.76)
drum(7.6,.51,.85,gold,.16)
save('chorten')

for s in [-1,1]:
    box(0,-2,s*8,.31,12,.31,wood)
for i in range(25):
    z=(i-12)*.64
    y=7.8+.033*z*z
    box(0,y,z,.075,.09,.69,ink)
    box(0,y-.85,z,.055,.87,.54,[blue,chalk,flame,'14974c',gold][i%5])
save('mantra-flags')

box(0,-4,0,8,9,6.5,chalk)
box(1.3,4.9,-.6,5.33,3.05,5.1,chalk)
facade(8,6.5,4,2.4)
box(-1,.03,3.27,1.4,2.85,.21,blue)
box(2,5.69,2,1.23,1.78,.27,blue)
for i in range(10):
    box(-4.6,-.4,3.2-i*.61,1.34,.9+i*.5,.62,chalk)
for i in range(7):
    ball(-3.33+sin(i),4.4-i*.38,3.55,1.55,1.3,.96,['e21679','f54b8d'][i%2])
# Blue shutters face both approaches to the narrow street.
for s in [-1,1]:
    for i in range(2):
        box(4.01*s,1.9,-1.7+i*2.7,.14,1.6,1.2,blue)
        box(4.11*s,3.45,-1.7+i*2.7,.35,.17,1.54,'f5ddbb')
        box(4.1*s,1.95,-1.7+i*2.7,.19,1.47,.66,glass,lamp=True)
box(.62,4.92,2.95,6.83,.56,.27,chalk)
save('aegean-home')

box(0,-4,0,8,11,9,chalk)
facade(8,9,3,3.4)
box(0,0,4.56,2,3.8,.26,blue)
drum(7,7.4,2.6,chalk,1,14)
for i in range(10):
    a=2*pi*i/10
    drum(7.3,.52,1.72,blue,1,6,3.62*cos(a),3.62*sin(a))
loft([(0,9.5+3.45*sin(a),0,7.9*cos(a),7.9*cos(a)) for a in [0,.38,.77,1.19,1.52]],'154fcd',14)
box(0,12.85,0,.24,1.84,.22,chalk)
box(0,13.87,0,1.27,.24,.22,chalk)
box(4.89,-4,3,2.4,12,2.1,chalk)
for i in [-1,1]:
    box(4.89+i,8,3,.43,3.4,1.95,chalk)
drum(8.9,1.23,1.52,gold,.42,8,4.89,3)
box(4.89,11.4,3,2.6,1.8,2.3,chalk,.48)
for i in [-2,0,2]:
    box(-4,2.48,i,.22,2.53,.81,blue)
    drum(4.83,.9,.52,blue,.58,8,-4,i)
box(0,6.85,0,8.52,.38,9.43,'f2e4cc')
box(0,9.36,0,8.15,.28,8.16,chalk)
save('blue-chapel')

box(0,-5,0,20,5,11,'dcc492')
for i in range(7):
    for z in [-4,4]:
        x=i*3-9
        drum(0,1.39,8,chalk,.78,10,x,z)
        box(x,8,z,1.8,.55,1.8,chalk)
    if i<6:
        box(i*3-7.5,8.54,0,3,1.7,10,'fce6bd')
loft([(0,10.2,0,20,10),(0,13.7,0,.4,10)],'efcf99')
save('marble-temple')

for i in range(4):
    drum(i*4-3,6.6-i*.5,4,chalk if i%2==0 else flame,.925,12)
drum(13,6.9,.65,ink)
drum(13.65,4.25,3,glass)
drum(16.65,5.55,2.3,flame,.2)
for i in range(8):
    a=pi*i/4
    box(2.07*cos(a),13.7,2.07*sin(a),1.2,2.44,1.2,gold,lamp=True)
save('cape-light')

ball(0,.52,0,.57,.97,.56,ink)
ball(0,.5,.122,.45,.77,.48,chalk)
ball(0,1,.03,.43,.45,.42,ink)
box(0,.95,.26,.092,.084,.28,wood,.55)
for s in [-1,1]:
    ball(s*.153,1.035,.175,.094,.108,.073,chalk,6)
    ball(s*.132,.07,.092,.19,.12,.43,'725054')
    loft([(s*.39,.27,-.11,.1,.16),(s*.245,.79,.05,.18,.28)],ink,6)
save('cape-penguin')

box(0,-3,0,15,7.7,7,chalk)
facade(15,7,6,1.55,'254740')
loft([(0,4.7,0,15.3,7.4),(0,8,0,15.3,.26)],'423432')
box(0,-1,3.7,4.26,7.5,1.2,chalk)
box(0,6.5,3.7,4.26,2,1.2,chalk,.55)
box(0,8.5,3.7,2.34,.49,1.2,chalk)
box(0,0,4.36,2,3.44,.22,'254740')
drum(6.7,.91,1,wood,1,8,0,4.18)
save('cape-gable')

for name,c in [('sun','ffae25'),('rose','e75178'),('lagoon','1ec4bc')]:
    box(0,-5,0,7,12,7,c)
    box(0,6.95,0,7.58,.44,7.58,chalk)
    for y in [1.4,4.47]:
        facade(7,7,3,y,wood)
    box(1.66,7.4,-1.66,3.2,2.7,3,c)
    drum(7.41,1.83,1.36,'345982',1,9,-1.94,-1)
    for s in [-1,1]:
        for y in [1.65,4.94]:
            for i in [-1.51,1.51]:
                box(s*3.51,y,i,.15,1.5,1.56,wood)
                box(s*3.61,y+.1,i,.11,1.28,1.26,glass,lamp=True)
    box(0,3.87,3.96,6.4,.21,1.3,chalk)
    for i in range(8):
        box(-3+.85*i,4,4.54,.085,.99,.085,ink)
    box(0,4.92,4.54,6.2,.094,.1,ink)
    save('rio-'+name)
for i in range(18):
    box(0,-2,-i*.48,5,2+(i+1)*.31,.51,[blue,flame,gold,'0ca37a'][i%4])
    for s in [-1,1]:
        box(s*2.7,-2,-i*.48,.6,3.2+i*.31,.53,flame)
save('tile-stairs')

# Four-metre pavement tile. The phase and slope match at both ends.
# Follow the sinuous joints with a single surface. The two sides and
# the return at each end are the only exposed vertical faces.
for i in range(17):
    x = i*.25 - 2
    for j in range(6):
        z = -2 + .8*j + (.47*sin(x*pi*.5) if 0 < j < 5 else 0)
        points.append((x,.06,z))
    if i == 0:
        continue
    for j in range(5):
        a = (i-1)*6+j
        col = chalk if j%2==0 else ink
        face((a,a+1,a+6),col)
        face((a+1,a+7,a+6),col)
for z in [-1.99,1.99]:
    box(0,-.52,z,4,.58,.04,chalk)
for x in [-1.99,1.99]:
    box(x,-.52,0,.03,.58,4,chalk)
save('wave-mosaic')

# A stone snow shed / cave portal with 7.5 metres of centre clearance
for s in [-1,1]:
    box(0,-3,s*8.6,6,11.8,3.5,'78695e')
    box(0,6.8,s*7.78,6,2,2.1,'9f8c79')
    box(0,-2,s*6.79,6,2.85,1.08,chalk)
box(0,8.4,0,6,3.8,20.7,'968372')
for i in range(7):
    ball(0,12,-9+i*3,7,5+2*cos(i),6,'7b7467')
save('rock-gallery')

# Polychrome enamel summit medallion and stone plinth
box(0,-1,0,2.6,2,2.6,'534950')
box(0,1,0,1.94,3.1,1.94,'927863',.64)
for i in range(16):
    a=i*pi/8
    box(1.55*sin(a),5.58+1.55*cos(a),0,.64,.65,.66,gold)
box(0,4.76,0,1.35,1.75,.39,chalk,.09)
save('col-sun')

# Small steam locomotive, +X along the viaduct, centred above the rails.
box(0,.71,0,10.6,.59,2.88,flame)
box(-3.3,1.3,0,3.38,2.7,2.87,'215143')
box(-3.3,3.93,0,3.9,.26,3.1,ink)
for s in [-1,1]:
    box(-3.3,2.44,1.43*s,2.25,1.07,.08,'ffd986',lamp=True)
    for x in [-3.6,-1.7,.3,2.3,4.2]:
        ball(x,.72,1.35*s,1.42,1.42,.3,'242434')
        ball(x,.72,1.55*s,.61,.61,.1,'a93d2b')
ball(1.43,2.27,0,7.95,2.54,2.54,'242732')
drum(3.21,.67,1.24,ink,1.7,8,3.62)
drum(3.44,.88,.68,gold,.78,8,.35)
box(5.15,2.3,0,.4,.6,.62,gold,lamp=True)
save('border-engine')

# Swaying pennant line between village stalls
for z in [-7,7]:
    box(0,-2,z,.17,10,.17,wood)
for i in range(-11,12):
    z=i*.61
    y=6.9+z*z*.02
    box(0,y,z,.063,.071,.68,wood)
    loft([(0,y-.82,z,.05,.03),(0,y,z,.05,.59)],[blue,flame,gold,'088b7d',chalk][i%5])
save('fiesta')

export('ride-horizons','horizon-models')
