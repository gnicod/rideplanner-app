"""Silhouette, masonry and light details for Ride's 34 signature itineraries."""
from pathlib import Path
import sys
from math import sin, cos, tau
sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from ride_mesh import loft, box, save, export

stone, slate, dark, ivory, ochre, brass = '998577','38475a','30263b','fff2ce','c6804a','f6b93c'

def frustum(y,h,d,top,c,n=4):
    loft([(0,y,0,d,d),(0,y+h,0,top,top)],c,n)

def panes(y,d,n=3,w=.65,h=1.6):
    for i in range(n):
        x=(i-(n-1)/2)*d/n*.84
        for sign in (-1,1):
            box(x,y,sign*d/2,w,h,.12,'ffc167',lamp=True)
            box(sign*d/2,y,x,.12,h,w,'ffc167',lamp=True)

# Granite keep with corbels, battlements and copper bartizans.
frustum(-4,16,10.5,8,stone)
frustum(11.9,1,8,9.3,'826f68')
panes(8.7,8.35,3,.48,1.94)
for s in [-1,1]:
    for j in range(5):
        box((j-2)*1.8,12.85,s*4.18,1.2,1.2,.9,'bdab91')
        box(s*4.18,12.85,(j-2)*1.8,.9,1.2,1.2,'bdab91')
    for z in [-3.8,3.8]:
        x=s*3.8
        loft([(x,9,z,1.1,1.1),(x,11,z,2.9,2.9),(x,15,z,2.85,2.85)],'af9985',8)
        loft([(x,14.95,z,3.45,3.45),(x,19,z,.1,.1)],'42606a',8)
        box(x,13,z-1.42,.3,.92,.1,brass,lamp=True)
save('keep')

# Gatehouse and pagoda tiers share curved projecting corners.
for name,tiers in [('gatehouse',1),('pagoda-spire',5),('meru-spire',7)]:
    frustum(-2,3,10,8,'8f7565')
    for j in range(tiers):
        scale=1-.074*j
        y=1+j*4.3
        d=7.8*scale
        box(0,y,0,d,3.45,d,'9e3026' if name!='meru-spire' else '623836')
        panes(y+.95,d,3,.81*scale,1.62)
        box(0,y+2.94,0,d+.75,.32,d+.75,brass)
        for k in range(-3,4):
            x=k*1.72*scale
            h=y+3.16+.63*(k/3)**4
            loft([(x,h,0,1.85*scale,11.8*scale),(x*.95,h+.52,0,1.88*scale,9*scale),
                  (x*.76,y+5.23,0,1.61*scale,(1 if tiers==1 else 4)*scale)],'33435b' if name!='meru-spire' else '293341')
    box(0,y+5,0,.24,tiers*.82,.24,brass)
    save(name)

# Yucatán pyramid. The broad, light centre stairs face both approaches.
for i in range(9):
    d=26-i*2.08
    box(0,i*1.63-.23,0,d,1.86,d,'c2ac82' if i%2 else 'b29974',.968)
    box(0,i*1.63+1.36,0,d,.28,d,'e3cda4')
    for k in range(4):
        box(0,i*1.63+k*.41,0,3.35,.43,d+2.65-.51*k,'f8dfaf')
box(0,14.56,0,7.44,4.14,6.56,'bd9065')
box(0,18.55,0,8.25,.78,7.45,'ead3a3')
for i in [-1,0,1]:
    box(i*2,14.72,0,1.12,3,6.65,dark)
save('pyramid')

# Colonnades. Twin pink sandstone registers in Jordan, limestone in Greece.
for name,c in [('treasury','da8862'),('marble','ece1c7')]:
    for j in range(4):
        box(0,j*.43-.33,0,18-j*.61,.51,12-j*.6,c)
    for i in range(2 if name=='treasury' else 1):
        y=i*8.92+1.34
        box(0,y,0,13,7.85,5.1,'94513b' if i or name=='treasury' else 'b7a795')
        box(0,y,0,3,6.14,5.34,dark)
        for s in [-1,1]:
            for k in range(6):
                x=k*2.64-6.6
                z=s*4.35
                loft([(x,y,z,1.4,1.4),(x,y+.56,z,.98,.98),(x,y+7.13,z,.85,.85),(x,y+7.55,z,1.47,1.47)],c,8)
        box(0,y+7.52,0,15.2,1.4,10.3,c)
    loft([(0,y+8.85,0,16.3,11.4),(0,y+12.9,0,.12,11.4)],c)
    loft([(0,y+9.22,0,12.2,11.65),(0,y+12.05,0,.12,11.65)],'b86e4e' if name=='treasury' else 'bfaf9d')
    save(name)

for i in range(5):
    frustum(-2+i*4.9,4.9,8-i*.81,7.19-i*.81,'b53433' if i%2 else ivory,12)
frustum(22.5,.9,6.6,6.6,slate,12)
frustum(23.4,3.6,4.32,4.32,'ffd487',12)
for i in range(8):
    box(2.1*cos(tau*i/8),23.45,2.1*sin(tau*i/8),.73,3.4,.74,'ffaf33',lamp=True)
frustum(27,2.23,6,.37,slate,12)
save('beacon')

# Open bow vehicle ferry, superstructure kept outboard of the bicycle lane.
box(0,-2.5,0,22,1.92,4.8,'1d465e')
box(0,-.7,0,22,.86,4.9,ivory)
box(0,.1,0,9.65,4.42,4.43,'e8e1c4')
box(0,4.4,0,10.3,.52,5.22,'cc402b')
box(0,4.86,0,8.8,2.49,4.17,ivory)
box(0,7.24,0,9.81,.42,4.87,slate)
for s in [-1,1]:
    for j in range(-2,3):
        box(1.63*j,5.44,s*2.12,1.33,1.54,.1,'336387')
        box(1.63*j,2.38,s*2.24,1.04,1.18,.1,'ffd898',lamp=True)
    box(s*4.47,5.24,0,.13,1.68,3.3,'284b62')
box(0,7.65,0,.22,4,.22,slate)
box(0,10.1,0,3,.18,.2,slate)
for i in [-1,1]:
    box(i*8,.12,0,.36,3,.36,'b73a29')
    box(i*8,3.1,0,.39,.39,.39,'ffae33',lamp=True)
save('fjord-ferry')
export('ride-signatures','signature-models')
