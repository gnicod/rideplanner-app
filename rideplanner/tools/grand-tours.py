"""Build the two 2027 stage collections. Run blender -b -t 2 -P tools/grand-tours.py."""
import os
import sys
from pathlib import Path
from math import sin, cos, pi, tau

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root))
sys.dont_write_bytecode = True
os.environ['TERRAE_DIR'] = str(root.parent / 'packages/terrae-worlds')
from ride_mesh import box as b, loft, save as record, export


# Load the two detailing passes once. Each receives the base geometry
# immediately before it is recorded as a single editable Blender object.
for tour in ('giro', 'regions'):
    script = root / ('grand-' + tour + '.py')
    exec(compile(script.read_text(), str(script), 'exec'))


def save(name):
    detail_giro(name)
    detail_regions(name)
    record('gt-' + name)

ivory, stone, sand, gold = 'fff6df','d1af86','eed29a','ffbc35'
slate, ink, glass, pine = '425371','262539','245268','21614f'
red, clay, brick, wood = 'd83730','c55736','9f4533','673738'
teal, blue, lime = '279994','2965bf','abcb44'


def drum(x,y,z,d,h,c,t=1,n=16):
    loft([(x,y,z,d,d),(x,y+h,z,d*t,d*t)],c,n)


def dome(x,y,z,w,h,c):
    loft([(x,y+v*h,z,w*r,w*r) for v,r in [(0,1),(.34,.95),(.64,.76),(.91,.42),(1,.11)]],c,20)


def bar(x,y,u,v,z,w,c,depth=None):
    """Beam in the facade plane, including horizontal and diagonal bracing."""
    from ride_mesh import points
    from math import atan2
    a = atan2(v-y,u-x)
    first = len(points)
    length = ((u-x)**2+(v-y)**2)**.5
    b(length/2,-w/2,z,length,w,depth or w,c)
    for i in range(first,len(points)):
        px,py,pz = points[i]
        points[i] = (x+px*cos(a)-py*sin(a),y+px*sin(a)+py*cos(a),pz)


def arch(x,y,z,r,w,c,depth):
    for i in range(12):
        a,beta=i*pi/12,(i+1)*pi/12
        bar(x+r*cos(a),y+r*sin(a),x+r*cos(beta),y+r*sin(beta),z,w,c,depth)


def colonnade(n,r,h,c,base=0,z=0):
    for i in range(n+1):
        x=(i-n/2)*r*2
        b(x,base-3,z,r*.55,h+3,3,c)
        b(x,base+h-.5,z,r*.7,.6,3.3,ivory)
        if i<n: arch(x+r,base+h,z,r,r*.49,c,3)
    b(0,base+h+r-.2,z,2*n*r+1,.95,3.6,c)


def cross(x,y,z,s=1,c=gold):
    b(x,y,z,.32*s,4*s,.3*s,c)
    b(x,y+2.55*s,z,2.4*s,.31*s,.32*s,c)


def flag(x,y,z,c):
    b(x,y,z,.15,6,.15,ink)
    b(x+1.6,y+4,z,3.2,2,.14,c)
    b(x+1.6,y+4.8,z+.08,3.2,.35,.08,ivory)


def windows(x,y,z,n,step=3,c=glass):
    for i in range(n):
        xx=x+(i-(n-1)/2)*step
        b(xx,y,z,1.58,2.4,.24,ivory)
        b(xx,y+.2,z+.15,1.17,2.08,.14,c)


def hall(x,z,w,h,c,roof,d=8):
    b(x,-6,z,w,h+6,d,c)
    b(x,h-.5,z,w+.6,.6,d+.6,ivory)
    loft([(x,h,z,w+1,d+1),(x,h+3,z,max(.3,w-6),.25)],roof)
    for y in range(2,h-1,4): windows(x,y,z+d/2,int(w/3.3))
    b(x,0,z+d/2+.1,2.6,4,.3,wood)
    for sign in (-1,1):
        for y in range(2,h-1,4):
            for dz in [-2,1.5]:
                b(x+sign*w/2,y,z+dz,.26,2,1.25,glass)
        b(x+sign*(w/2-.35),-3,z+d/2,.61,h+2.5,.4,stone)
    b(x+w*.28,h+1,z,1.3,3,1.3,brick)


def tower(x,z,h,w,c,roof):
    b(x,-6,z,w,h+6,w,c)
    for side in (-1,1):
        b(x+side*w*.5,h-5,z,.24,3.4,w*.35,glass)
        b(x+side*w*.45,-3,z+w*.5,.34,h-3,.35,stone)
    for y in [h-6,h-.75]: b(x,y,z,w+.9,.8,w+.9,ivory)
    for i in [-1,1]:
        b(x+i*w*.19,h-5,z+w/2,.84,3.5,.15,ink)
    for y in range(2,int(h)-7,5): b(x,y,z+w/2,.7,2,.2,ink)
    if roof:
        b(x,h,z,w+1,w*1.35,w+1,roof,.035)
        drum(x,h+w*1.35,z,.68,.8,gold)
    else:
        for i in range(4):
            for side in [-1,1]:
                b(x+w*(i/3-.5),h,z+side*w*.5,w*.18,1.25,1,c)


def fort(n,h,c,roof=None):
    b(0,-7,-1,26,15,6,c)
    for i in range(13): b(-12+2*i,8,1,1,1,2,c)
    for i in range(n): tower(-11+i*22/(n-1),0,h+3*(i%2),5.8,c,roof)
    for i in [-7,-4,4,7]:
        b(i,4,2.1,.7,2.8,.4,ink)
    b(0,7.6,2.1,22,.55,.5,stone)
    b(0,-2,2.1,5,7,.2,wood)
    arch(0,5,2.3,2.55,.65,ivory,.4)
    flag(-11,h+1+(8 if roof else 0),0,red)


def shrine(w,h,c,cap):
    hall(0,0,w,h,c,clay)
    tower(-w*.4,2,h+6,4,c,cap)
    cross(0,h+2.6,0)
    arch(0,4,4.4,1.6,.6,ivory,.5)


def light(h,c,hat):
    drum(0,-9,0,9,h+9,ivory,.52)
    for j in [1,3]:
        drum(0,h*j/5,0,7.6-j*.66,h/5,c,.89)
    drum(0,h,0,7,1.1,slate)
    drum(0,h+1,0,4.4,4,gold)
    for i in range(8):
        a=i*pi/4
        b(2.2*sin(a),h+1,2.2*cos(a),.22,4,.22,ink)
    drum(0,h+5,0,6,3,hat,.01)
    hall(6,-2,8,6,ivory,hat)


def bike(x,y,r,c):
    for xx in [x-r*1.65,x+r*1.65]:
        for i in range(24):
            a=i*pi/12
            bar(xx+r*cos(a),y+r*sin(a),xx+r*cos(a+pi/12),y+r*sin(a+pi/12),0,.46,ink)
            if i%3==0: bar(xx,y,xx+r*cos(a),y+r*sin(a),0,.09,stone)
    path=[(-1.65,0),(-.42,1.47),(1,1.47),(1.65,0),(1,1.47),(0,0),(-1.65,0),(0,0),(-.6,2),(-.99,2)]
    for (a,d),(u,v) in zip(path,path[1:]): bar(x+r*a,y+r*d,x+r*u,y+r*v,.1,.56,c)
    bar(x+r,y+1.47*r,x+1.4*r,y+1.94*r,0,.52,ink)


def lift(c):
    for x in [-9,9]:
        bar(x,-6,x*.4,20,0,1.2,slate)
        for i in range(4): bar(x*.72,5*i,-x*.62,5*i+5,0,.4,slate)
    b(0,19,0,28,2,2,slate)
    for x in [-11,11]:
        b(x,11,0,6,5,4,c)
        b(x,12.7,0,6.2,2.5,4.2,glass)
        b(x,16,0,.55,4,.55,ink)


def balloon(x,y,z,r,c):
    for i in range(12):
        a=i*pi/6
        loft([(x+r*d*cos(a),y+h*r,z+r*d*sin(a),s*r,s*r)
              for h,d,s in [(0,.12,.12),(.85,.62,.49),(1.48,.77,.53),(2.12,.54,.42),(2.42,.09,.24)]],
             c if i%2 else ivory,7)
    b(x,y-3,z,2,2,2,wood)
    b(x,y-1,z,.8,2,.8,gold)


def racehouse(c,n):
    b(0,-3,0,25,9,7,slate)
    for i in range(n):
        b(0,6+4*i,0,26,4,8,glass)
        b(0,6+4*i,0,27,.85,9,c)
        for j in range(8): b(-12+j*3.4,6+4*i,4,.22,4,.3,ivory)
    b(0,6+4*n,0,29,1,10,c)
    for i in range(16):
        for j in range(2): b(-12+i*1.6,2+j*1.6,3.6,1.6,1.6,.2,ivory if (i+j)%2 else ink)
    flag(0,7+4*n,0,c)


# Italian edition, from the Adriatic to the Roman amphitheatre.
fort(2,12,ivory); tower(4,-3,21,6,ivory,None); save('miramare')
hall(0,0,20,9,sand,clay); tower(8,1,22,5,stone,teal); save('koper')
drum(0,-5,-3,18,17,ivory); dome(0,12,-3,19,7,teal)
for i in range(8): drum(i*3-10.5,-4,6,1.6,14,ivory)
b(0,10,6,24,1,6,stone)
loft([(0,11,6,24,6),(0,16,6,.1,6)],ivory)
save('canova')
racehouse(red,2); save('misano')
lift(red); save('sibillini')
colonnade(4,3,8,brick); hall(-3,-4,16,16,sand,clay); save('lanciano')
shrine(13,9,stone,slate); hall(8,-5,9,7,ivory,red); save('campo')
for i,c in enumerate([gold,clay,ivory,teal,sand]): hall(-12+i*6,0,6,10+(i*7)%11,c,clay)
save('napoli')
hall(0,0,20,9,wood,slate)
for i in [-1,1]: bar(0,23,11*i,0,4.3,1.4,red)
b(0,10,2,12,12,1,wood,.01); windows(0,12,2.6,2); save('livata')
fort(2,11,stone); drum(0,8,-2,10,10,brick); dome(0,18,-2,11,6,clay); save('norcia')
racehouse(lime,1); tower(-10,0,19,5,red,None); save('mugello')
hall(0,0,22,9,wood,red); bike(0,13,4,gold); save('due-santi')
hall(0,0,24,13,sand,clay); colonnade(6,2,5,ivory,z=6); flag(0,16,0,pine); save('reggio')
b(0,-7,0,18,9,9,stone); cross(0,2,0,5,wood); arch(0,12,0,7,.7,gold,1); save('bobbio')
hall(0,0,25,12,ivory,slate)
for i in range(-4,5): tower(i*3,3,14+(4-abs(i))*1.6,2.3,ivory,stone)
tower(0,1,25,3,ivory,gold); save('milano')
# A ski lodge under two crossed vintage skis.
hall(-5,-2,15,8,wood,red)
for y in (3,7): b(-5,y,2,16,.45,2,ivory)
for sign,c in [(-1,teal),(1,red)]:
    bar(5+sign*7,-3,5-sign*6,20,5,1.9,c,1)
    bar(5-sign*6,20,5-sign*6.6,22,5,1.85,c,1)
    bar(5-sign*4.3,17,5-sign*5,18.3,5.6,1.91,ivory,.18)
    b(5+sign,7,5.8,1.7,2,.7,ink)
save('aprica')
hall(0,0,22,10,sand,red); dome(0,12,0,12,6,clay)
for i in range(6): drum(i*3-7.5,0,6,1,10,ivory)
b(0,10,6,19,2,5,ivory); save('veneto')
hall(0,0,24,14,ivory,wood); tower(8,2,17,5,brick,pine)
for i in [3,7,11]: b(0,i,5,24,.65,3,wood)
save('campiglio')
colonnade(5,2.6,4,stone); tower(-9,0,18,5,brick,teal); save('sacile')
b(0,-6,0,22,10,6,slate); bike(0,8,4,red)
for i in [-1,1]: bar(0,23,i*13,1,-1,1.2,red)
save('zoncolan')
for level in range(3):
    for j in range(8-level):
        a=(j-3.5)*.24
        x,z=22*sin(a),22*cos(a)-19
        b(x,level*6-3,z,1.5,7,2,stone)
        if j: arch(x-2.5,level*6+3,z,2.6,1.2,sand,2.8)
        b(x,level*6+5,z,5.6,1.1,3,ivory)
save('colosseo')

# British and French edition.
fort(3,10,brick); save('carlisle')
for i in [-1,1]:
    tower(i*8,0,20,6,ivory,teal)
    drum(i*8,26,0,3,2,pine)
hall(0,0,13,13,stone,slate); save('mersey')
fort(2,14,'92847d',red); cross(0,8,1,1,red); save('cardiff')
light(23,slate,red); save('cherbourg')
shrine(19,8,'948881',slate); tower(0,4,14,4,stone,slate); save('plumelec')
for x in [-12,-4,4,12]:
    drum(x,-7,0,8,22,stone)
    for y in range(0,15,3): drum(x,y,0,8.1,1.3,slate)
    for i in range(10):
        a=i*pi/5
        b(x+3.5*sin(a),15,3.5*cos(a),1.25,1.3,1.25,stone)
save('angers')
hall(0,0,24,12,ivory,slate)
for x in [-11,11]:
    drum(x,-6,3,6,20,ivory); drum(x,14,3,7,9,slate,.015)
    for y in (3,7,11): windows(x,y,6,1)
for x in [-7,-4,0,4,7]: tower(x,1,17 if x else 21,2.4,ivory,slate)
# Expand the keep into the whole estate. The central lantern stands
# well behind the low south-west curtain wall on the Route Charles X axis.
detail_regions('chambord')
from ride_mesh import points
for i,(x,y,z) in enumerate(points):
    points[i]=(x*2.02,y*1.72,z*2.82-10)
lead, tuffeau, shadow = '474657','e5d7bb','423e38'
def chateau_turret(x,z,h,r):
    drum(x,-4,z,2*r,h+4,tuffeau,1,24)
    for y in [1.8,h*.51,h-.75,h]:
        drum(x,y,z,2*r+.64,.5,ivory,1,24)
    for k in range(12):
        a=k*tau/12
        first=len(points)
        for y in [3,h*.51+1]:
            b(0,y,r,1.67,h*.31,.31,shadow)
            b(0,y,r+.19,.14,h*.31,.16,ivory)
            b(0,y+h*.18,r+.19,1.77,.16,.17,ivory)
        b(r*.23,2,r*.971,.36,h-2,.42,ivory)
        if k%2==0:
            b(0,h,r-.48,2.7,3.8,1.49,tuffeau)
            b(0,h+.25,r+.33,1.49,2.27,.25,shadow)
            b(0,h+3.62,r-.48,3.15,2.04,1.96,lead,.05)
        for j in range(first,len(points)):
            u,v,w=points[j]
            points[j]=x+u*cos(a)+w*sin(a),v,z+w*cos(a)-u*sin(a)
    drum(x,h+.42,z,2*r+1,h*.71,lead,.16,24)
    drum(x,h*1.71,z,2.59,2.1,ivory)
    dome(x,h*1.71+2,z,2.98,2.64,lead)
    drum(x,h*1.71+4.5,z,.26,2.24,gold)
for side in [-1,1]:
    # The outer corner towers, chapel and royal wing enclose the donjon.
    chateau_turret(side*67,-28,20,8.35)
    chateau_turret(side*67,39,12,8.35)
    chateau_turret(side*22,-29,24,7.53)
    hall(side*45,-25,38,19,tuffeau,lead,13)
    b(side*67,-4,5,11,14,65,tuffeau)
    loft([(side*67,10,5,12,66),(side*67,16,5,.24,61)],lead)
    for j in range(12):
        b(side*72.56,2,-20+j*4.8,.29,5.1,1.95,shadow)
        b(side*72.62,1,-17.85+j*4.8,.38,8,.37,ivory)
    hall(side*36,40,58,8,ivory,lead,9)
    for j in range(10):
        x=side*(9+j*5.56)
        b(x,1,44.76,1.64,4.76,.39,shadow)
        b(x,1,45,.18,4.76,.21,tuffeau)
        b(x,3.71,45,1.69,.2,.17,tuffeau)
        b(x+side*2.4,0,44.66,.59,8,.52,tuffeau)
        b(x,8.22,43.74,2.2,2.67,1.54,ivory)
        b(x,8.44,44.57,1.24,2.02,.16,shadow)
        b(x,10.8,43.86,2.76,1.68,1.94,lead,.06)
    for j in range(6):
        x=side*(31+j*4.91)
        b(x,18,-23,1.56,9+j%3,2,ivory)
        b(x,27+j%3,-23,2.22,.63,2.51,tuffeau)
b(0,-2,40,15,12,11,tuffeau)
b(0,.01,45.68,5.88,5.26,.42,shadow)
first=len(points)
drum(0,0,0,5.86,.23,shadow,1,20)
for j in range(first,len(points)):
    u,v,w=points[j]
    points[j]=(u,5.18-w,45.82+v)
arch(0,5.18,46.21,3.15,.42,ivory,.74)
b(0,10,40,16,6.51,12,lead,.04)
# A pierced lantern and gilded finial above the double staircase.
for j in range(8):
    a=j*tau/8
    drum(2.46*cos(a),37,-10+2.46*sin(a),.58,8.36,ivory)
for y in [38,42,45]:
    drum(0,y,-10,6.64,.77,tuffeau)
dome(0,45.75,-10,6.65,4.95,lead)
drum(0,50.5,-10,.41,3.18,gold)
record('gt-chambord')
for i in [-1,1]: bar(0,19,i*12,-3,0,2.4,ink)
b(0,15,0,26,3,4,brick)
bar(-3,19,10,24,0,1.5,ink)
b(9,18,0,3,5,4,ink)
b(-3,-5,0,6,19,6,brick)
save('forge')
b(0,-6,0,10,9,7,'8996a6',.72); cross(0,3,0,6,ivory)
for i in [-1,1]: bar(0,17,i*7,4,0,.42,slate)
save('colombier')
hall(0,0,15,9,ivory,slate)
b(4,0,1,5,16,5,stone); dome(4,16,1,6,5,teal); drum(4,21,1,1,4,teal,.01)
save('sallanches')
lift(blue); hall(-6,-3,12,6,wood,red); save('saisies')
b(0,-4,0,18,6,12,stone)
for i in range(10):
    a=i*pi/5
    drum(8*sin(a),2,8*cos(a),.55,9,pine)
drum(0,11,0,20,1,pine); dome(0,12,0,20,5,teal); flag(0,17,0,red)
save('valence')
# The Porte du Peyrou, modelled in metres. +Z faces Rue Foch.
def lettering(text, x, y, z, width, colour):
    """Use Blender's own font outlines for lintels and painted signs."""
    import bpy
    from ride_mesh import points, face
    font = bpy.data.curves.new('inscription', 'FONT')
    font.body = text
    font.align_x = 'CENTER'
    font.resolution_u = 1
    obj = bpy.data.objects.new('inscription', font)
    bpy.context.collection.objects.link(obj)
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    scale = width / max(v.co.x for v in mesh.vertices) / 2
    first = len(points)
    for v in mesh.vertices:
        points.append((x + scale*v.co.x, y + scale*v.co.y, z))
    for tri in mesh.loop_triangles:
        face([first+i for i in tri.vertices], colour)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(font)


def roundel(x,y,z,r,depth,c):
    from ride_mesh import points
    first = len(points)
    drum(0,0,0,2*r,depth,c,1,24)
    for i in range(first,len(points)):
        u,v,w = points[i]
        points[i] = (x+u,y-w,z+v)


def bronze(x,y,z,k,sign):
    """Horse and rider in profile, facing the centre of the composition."""
    verdigris, patina = '23584e', '367365'
    def limb(a,b1,c,d,w):
        bar(x+sign*a*k,y+b1*k,x+sign*c*k,y+d*k,z,w*k,verdigris,w*k)
    for j in [-1,1]:
        limb(j*.68,.98,j*.78+.11,.06,.14)
        limb(j*.69,1.08,j*.99+.1,.48,.15)
        limb(j*.99+.1,.48,j*.86,.10 if j==-1 else .56,.12)
    loft([(x,y+v*k,z,w*k,d*k) for v,w,d in [(.84,1.45,.42),(1.2,2,.77),(1.59,1.43,.46)]],verdigris,10)
    limb(.63,1.17,.98,2.1,.48)
    limb(.89,2.12,1.43,1.78,.31)
    limb(-.81,1.37,-1.23,.56,.24)
    limb(-.11,1.57,.1,2.43,.45)
    limb(.1,2.12,.86,1.84,.17)
    limb(.08,2.1,-.38,1.56,.18)
    drum(x+.12*k*sign,y+2.35*k,z,.43*k,.44*k,patina, .84,8)
    limb(-.38,1.47,.26,.81,.19)
    if sign < 0: limb(.76,1.8,.87,3.8,.09)


def medal(cx, cy, side, sign):
    """Miniature reliefs. The two seas meet on the Palais de Justice side."""
    z = side*2.72
    def stroke(x,y,u,v,w=.1,c=trim):
        bar(cx+x,cy+y,cx+u,cy+v,z,w,c,.14)
    def figure(x,y,d,w,reach):
        roundel(cx+x,cy+y+.52*w,z,.14*w,.11*side,trim)
        stroke(x,y+.39*w,x-.12*d*w,y-.18*w,.26*w)
        stroke(x,y+.24*w,x+d*.27*w,y+reach*.6*w,.11*w)
        stroke(x+d*.27*w,y+reach*.6*w,x+d*.57*w,y+reach*w,.1*w)
        stroke(x-.12*d*w,y-.16*w,x+.18*d*w,y-.33*w,.16*w)
        stroke(x+.18*d*w,y-.33*w,x+.28*d*w,y-.68*w,.11*w)
        stroke(x-.12*d*w,y-.16*w,x-.32*d*w,y-.56*w,.15*w)
    if side==1 and sign==1:
        for d in [-1,1]:
            figure(-d*.54,.04,d,1,.05)
            for i in range(3):
                stroke(d*(.14+i*.2),-.79,d*(.34+i*.2),-.67,.065)
    elif side==1:
        figure(-.29,.04,1,1.22,.09)
        stroke(.38,-.47,.38,.84,.09)
        stroke(.14,.55,.63,.55,.09)
        stroke(-.48,-.72,.51,-.72,.19)
        roundel(cx+.67,cy-.52,z,.17,.1,trim)
    elif sign==1:
        figure(-.05,-.21,1,.98,.14)
        figure(.48,.21,-1,.87,.38)
        stroke(-.32,.56,.14,.56,.13,gold)
    else:
        figure(-.48,.06,1,1.1,.33)
        for i in range(3):
            b(cx+.2+i*.23,cy-.6,z,.19,.68+.13*(i%2),.15,trim)
        stroke(.13,.5,.68,.78,.08)


honey, ashlar, trim = 'e4c48c','cfab77','f5ddb1'
for sign in [-1,1]:
    # The arch starts 4.65 m above the road, clear width 4.70 m.
    b(sign*5.675,-2,0,6.65,13.43,4.56,honey)
    for j in range(19):
        for face_sign in [-1,1]:
            b(sign*5.68,j*.50,face_sign*2.28,6.59,.465,.12, [honey,'dcbb88','edce97'][j%3])
    for u in [3.28,8.06]:
        for face_sign in [-1,1]:
            b(sign*u,0,face_sign*2.44,1.25,9.82,.55,ashlar)
            for i in range(13):
                b(sign*u,1.41+i*.596,face_sign*2.46,1.33,.55,.72,honey)
            for v,w,h in [(0,1.78,1.17),(1.17,1.61,.26),(9,1.61,.23),(9.23,1.72,.35)]:
                b(sign*u,v,face_sign*2.5,w,h,.86,trim)
    for side in [-1,1]:
        b(sign*5.69,1.45,side*2.36,2.93,3.37,.27,ashlar)
        b(sign*5.69,1.69,side*2.49,2.49,2.86,.19,'bc9561')
        b(sign*5.69,0,side*2.37,3.12,1.41,.4,trim)
        # Sculpted medals, with a wreath and the profiles in relief.
        for r,d,c in [(1.533,2.42,trim),(1.37,2.53,'aa7849'),(1.23,2.6,'cb9755')]:
            roundel(sign*5.69,7,side*d,r,.095*side,c)
        for i in range(14):
            a=i*tau/14
            roundel(sign*5.69+1.26*cos(a),7+1.26*sin(a),side*2.68,.084,.085*side,trim)
        medal(sign*5.69,7,side,sign)
        b(sign*5.69,4.85,side*2.41,3.29,.34,.52,trim)
# Stone barrel vault, spandrels, keystone and the shadow lines under the attic.
for j in range(24):
    from ride_mesh import points, face
    a1,a2=j*pi/24,(j+1)*pi/24
    first = len(points)
    for depth in [-2.32,2.32]:
        for a in [a1,a2]:
            points.extend([(2.35*cos(a),4.65+2.35*sin(a),depth),(2.35*cos(a),10,depth)])
    for tri in [(4,5,7),(4,7,6),(0,2,3),(0,3,1),(0,4,6),(0,6,2)]:
        face([first+v for v in tri], honey)
for side in [-1,1]:
    arch(0,4.65,side*2.45,2.59,.46,trim,.42)
    b(0,6.72,side*2.6,.59,1.22,.55,trim,1.52)
    for x in [-2.64,2.64]: b(x,4.5,side*2.46,.55,.3,.49,trim)
for y,w,h,d,c in [(9.46,18,.27,6.23,trim),(9.73,18,.93,5.61,honey),(10.66,18,.28,5.94,ashlar),
                  (10.94,18,.38,6.4,trim),(11.32,17.42,2.47,5.1,honey),(13.79,18,.44,5.8,trim)]:
    b(0,y,0,w,h,d,c)
for side in [-1,1]:
    for j in range(-19,20):
        b(.448*j,10.43,side*2.95,.22,.33,.32,trim)
    for j in [-1,1]:
        b(j*7.9,11.31,side*2.64,1.37,2.54,.48,trim)
        bar(0,14.9,j*3,13.83,side*2.69,.27,trim,.5)
    b(0,13.6,side*2.51,4.8,.66,.46,honey,.69)
    b(0,14.13,side*2.55,3,.67,.42,honey,.23)
    roundel(0,13.31,side*2.83,1.17,.27*side,ashlar)
    roundel(0,13.31,side*3.13,.91,.15*side,'164493')
    for xx,yy in [(-.32,13.57),(.32,13.57),(0,12.96)]:
        b(xx,yy-.17,side*3.35,.10,.46,.12,gold,.42)
        for d in [-1,1]:
            bar(xx,yy,xx+d*.14,yy+.12,side*3.35,.065,gold)
            bar(xx+d*.14,yy+.12,xx+d*.18,yy+.03,side*3.35,.055,gold)
        b(xx,yy-.054,side*3.37,.22,.06,.12,gold)
    b(0,14.2,side*3.03,1.21,.48,.4,gold,1.31)
for x,lines in [(-4.46,['LVDOVICO MAGNO LXXII','ANNOS REGNANTE','DISSOCIATIS REPRESSIS','CONCILIATIS GENTIBVS']),
                (4.46,['QVATVOR DECENNALI BELLO','CONIVRATIS PAX','TERRA MARIQVE PARTA','MDCCXV'])]:
    for j,line in enumerate(lines):
        lettering(line,x,13.21-j*.44,2.58,min(len(line)*.208,4.96),'603b24')
# The tricolour above the attic and the paired scroll lights of Rue Foch.
drum(0,14.4,0,.087,3.54,'454446',1,8)
for j in range(12):
    x=.103+j*.194
    b(x,16.31+.087*sin(j*.76),.135*sin(j*.87),.207,1.52,.112,
      ['173973','fff7e6','d2372c'][j//4])
for sign in (-1,1):
    for j in range(3):
        z=10+j*7.9
        x=sign*3.94
        drum(x,-.25,z,.13,6.6,'302d27',.72,8)
        drum(x,.05,z,.29,.8,'373633',.5,8)
        cx=x-sign*.74
        for k in range(30):
            def curl(t):
                r=.74*(1-t/35)
                return (cx+sign*cos(t*.318)*r,6.35+sin(t*.318)*r)
            bar(*curl(k),*curl(k+1),z,.051,'302d27')
        drum(x,6.29,z,.095,.48,'302d27')
        drum(x,5.75,z,.26,.56,'f9d79c',1.22,6)
        dome(x,6.31,z,.48,.26,'302d27')
# Radiating joints of the voussoirs and small dentils below the cornice.
for side in [-1,1]:
    for j in range(1,24):
        a=j*pi/24
        bar(2.38*cos(a),4.65+2.38*sin(a),2.81*cos(a),4.65+2.81*sin(a),side*2.67,.031,'b9976b',.05)
    for j in range(-23,24):
        b(.38*j,10.48,side*2.83,.21,.23,.33,trim)
    for x in [-2.46,2.46]:
        b(x,0,side*1.11,.22,4.52,2.17,'e1c48f')
save('peyrou')

# The royal promenade, with its mounted statue on the perspective axis.
for v,w,h,c in [(-2,6,2.46,stone),(.46,5.5,.58,ivory),(1.04,4.3,4.52,stone),(5.56,5.07,.6,ivory)]:
    b(0,v,0,w,h,w*.79,c)
bronze(0,6.16,0,2.26,1)
record('fr-louis')
for j in range(6):
    x,z=7*sin(j*pi/3),7*cos(j*pi/3)
    drum(x,-2,z,1.46,14,stone,.83)
    drum(x,11.68,z,2.1,1.1,ivory)
for h,w in [(0,18),(1,17),(12.66,17.3),(13.75,16.9)]:
    drum(0,h,0,w,1.2,honey,1,6)
dome(0,14.92,0,15,4.6,slate)
record('fr-chateau-eau')

balloon(-6,13,-4,8,red); balloon(11,24,2,6,gold); save('mende')
hall(0,0,21,16,brick,clay)
for x in [-10,-6,-2,2,6,10]: drum(x,-5,4,2,22,'ba5338')
tower(-8,0,25,7,brick,None); save('albi')
hall(0,0,27,13,'da8062',slate)
for x in [-12,12]: dome(x,14,0,6,5,slate)
for x in range(-7,8,2): drum(x,1,4.5,.9,12,'ad5841')
b(0,13,4,17,1,3,ivory); flag(0,16,0,red); save('capitole')
hall(0,0,23,10,ivory,slate); tower(-9,0,19,6,brick,None); tower(10,0,14,5,stone,slate); save('pau')
for i in range(3):
    b(i*7-7,-7,0,6,18+5*(i%2),6,[red,ivory,red][i],.44)
    flag(i*7-7,11+5*(i%2),0,red)
for x in [-7,7]:
    for y in (3,7): b(x,y,0,4.7-y*.1,1.3,4.7-y*.1,ivory)
bike(0,7,3,blue)
save('portet')
for x in [-8,0,8]: hall(x,0,8,8+int(x/4),ivory,red)
for y in [4,8]: b(0,y,4.2,22,.55,.44,red)
tower(7,-2,16,4,ivory,slate); save('laruns')
hall(0,0,21,9,stone,slate)
for x in [-8,8]: tower(x,0,11,6,sand,slate)
for i in range(-2,3):
    loft([(i*3,y,7,w,w) for y,w in [(-1,2.5),(1,3),(3,2.5)]],wood,12)
    for y in [0,2]: drum(i*3,y,7,3,.18,ink)
save('libourne')

# Sacré-Cœur, looking north from the parvis. The local origin is at street
# level. The stair flights, risers and terrace are part of the actual mesh.
travertine, lightstone, warmstone = 'fff9ec', 'f2ecdc', 'cfbfab'
bronze_green, recess = '30675d', '384554'
stairs, rise = 42,.187
floor = stairs*rise
# Broad parvis and wing walls with two intermediate landings.
b(0,-5,1,44,5+floor,26,warmstone)
b(0,floor-.37,1,44.3,.42,26.5,lightstone)
for j in range(stairs):
    z = 14.28+j*.445+1.6*(j//14)
    width = 24+.095*j
    depth = .46 + (1.6 if j in (13,27) else 0)
    top = floor-(j+1)*rise
    b(0,-4,z+(depth-.46)*.5,width,4+top,depth,warmstone)
    b(0,top-.08,z+(depth-.46)*.5,width+.09,.08,depth+.045,lightstone)
    for sign in (-1,1):
        x=sign*(width/2+.63)
        b(x,-4,z+(depth-.46)*.5,1.3,4+top+.79,depth+.04,'baa890')
        b(x,top+.75,z+(depth-.46)*.5,1.52,.23,depth+.11,travertine)
        if j%7==0 or j==41:
            for h,w,c in [(0,1.72,warmstone),(1.6,1.94,lightstone)]:
                b(x,top+h,z,w,1.65 if h==0 else .19,w,c)
        if j%3==0:
            b(4.85*sign,top,z,.068,1.07,.068,ink)
        if j in [0,14,28]:
            # Wrought iron handrails on each flight
            from ride_mesh import points
            first=len(points)
            bar(z-.25,top+1.08,z+6.04,top-1.54,0,.098,ink)
            for i in range(first,len(points)):
                u,v,w=points[i]
                points[i]=(4.85*sign-w,v,u)
# Planted slope either side of the main steps. These terraces support
# separate lamp standards, stone parapets and hedges.
for sign in [-1,1]:
    for j in range(9):
        z=15.3+2.42*j
        y=floor-j*.94-.31
        b(sign*20.8,-6,z,13,6+y,2.52,'a99780')
        b(sign*20.8,y,z,13,.23,2.52,'739641')
        b(sign*17.6,y+.23,z,3.8,.82,2.65,'395e33',.84)
        if j%3==1:
            x=sign*14.8
            b(x,y-.8,z,1.5,1.85,1.5,lightstone)
            drum(x,y+1,z,.23,3.37,ink,.68,8)
            drum(x,y+4.33,z,.56,1.14,'ffe5a4',1.31,6)
            drum(x,y+5.42,z,1,.57,ink,.13,6)
    # Retaining galleries in the upper garden, either side of the main stair.
    for j in range(3):
        u=sign*(15.7+3.99*j)
        b(u,floor-4.1,14.07,4.12,4,.65,warmstone)
        roundel(u,floor-3.1,14.42,1.59,.23,recess)
        arch(u,floor-3.1,14.68,1.74,.34,lightstone,.41)
        b(u,floor-.79,14.32,4.13,.26,1,travertine)
    b(19.2*sign,floor,13.7,6.6,.38,.9,travertine)
    for j in range(9): drum(sign*(16+j*.8),floor+.36,13.7,.32,.94,lightstone,1,8)
    b(19.2*sign,floor+1.26,13.7,6.96,.29,.88,travertine)
# White crossing, lateral chapels and campanile.
from ride_mesh import points
base_index=len(points)
b(0,-.8,-5,31,16,19,lightstone)
b(0,14.7,-5,32,1,20,travertine)
for sign in [-1,1]:
    for x,z,d in [(16,-4,8),(13,2,7)]:
        drum(sign*x,0,z,d,10,lightstone)
        drum(sign*x,9.82,z,d+.55,.52,travertine)
        dome(sign*x,10.32,z,d+1,4,lightstone)
    for j in range(6):
        x=sign*(15.9+3.99*cos(j*pi/5))
        z=-4+3.99*sin(j*pi/5)
        drum(x,1,z,.58,9,warmstone,1,8)
for y,w,h,c in [(0,5.9,24,lightstone),(24,6.53,1,travertine),(25,5.5,7,lightstone),(32,6.12,.8,travertine)]:
    b(9,y,-13,w,h,w,c)
for x in [7.6,9,10.4]: b(x,26,-10.2,.86,5,.22,recess)
dome(9,32.8,-13,5.9,3.6,travertine)
cross(9,36,-13,.48,warmstone)
# South transept roses with radial tracery and the recessed arcade.
for side in [-1,1]:
    x=side*10.94
    for radius,z,col in [(2.61,5.66,warmstone),(2.34,5.78,travertine),(2.07,5.93,recess)]:
        roundel(x,7.63,z,radius,.16,col)
    for k in range(12):
        a=k*tau/12
        bar(x,7.63,x+cos(a)*2,7.63+sin(a)*2,6.13,.098,warmstone)
    roundel(x,7.63,6.16,.52,.11,travertine)
    for j in range(3):
        u=x+(j-1)*1.69
        b(u,.4,5.84,1.32,3.37,.42,recess)
        roundel(u,3.73,5.99,.66,.11,recess)
        arch(u,3.73,6.14,.81,.19,travertine,.25)
# Fluted drums, fenestration and pronounced Byzantine cupolas.
for x,z,w,h,top in [(0,-3,14,28,13.3),(-11,-1,8.5,19.5,8.1),(11,-1,8.5,19.5,8.1),(-8.6,4.6,5.6,14,4),(8.6,4.6,5.6,14,4)]:
    drum(x,7,z,w,h-7,lightstone)
    for j in range(16):
        a=j*pi/8
        u,v=w*.5*sin(a), w*.5*cos(a)
        drum(x+u,h-w*.51,z+v,w*.054,w*.5,travertine,.86,8)
        a+=pi/16
        drum(x+w*.491*sin(a),h-w*.39,z+w*.491*cos(a),w*.049,w*.296,recess,1,8)
    for delta,r in [(-.55,1.12),(0,1.07)]: drum(x,h+delta,z,w*r,.54,travertine)
    loft([(x,h+.45+top*v,z,w*r,w*r) for v,r in [(0,1.06),(.28,1),(.56,.85),(.83,.57),(1,.18)]],travertine,24)
    # Stone ribs following the curved profile of each ovoid dome.
    for j in range(12):
        a=tau*j/12
        loft([(x+.5*w*r*sin(a),h+.45+top*v,z+.5*w*r*cos(a),.12,.12)
              for v,r in [(0,1.06),(.28,1),(.56,.85),(.83,.57),(1,.18)]],lightstone,5)
    drum(x,h+top,z,w*.16,w*.15,lightstone,.84,10)
    dome(x,h+top+w*.15,z,w*.19,w*.084,lightstone)
    cross(x,h+top+w*.225,z,w*.047,warmstone)
# Arched upper tympanum with the blessing figure. Bronze riders stand
# above the projecting portico, Saint Louis left, Joan of Arc right.
b(0,7,5.2,14.5,6.8,4,lightstone)
# The tympanum is a shallow arched wall, flush with the porch.
loft([(0,13.65+y,5.2,w,4) for y,w in [(0,14.4),(2,13.3),(4,10.6),(5.5,6.4),(6,.72)]],lightstone)
for r,z,c in [(6.6,7.15,travertine),(5.76,7.38,warmstone),(4.92,7.55,travertine)]:
    arch(0,12.65,z,r,.61,c,.65)
b(0,9.6,7.26,5.4,3.7,.72,recess)
roundel(0,13,7.3,2.72,.23,recess)
roundel(0,14.49,7.59,.88,.14,'c8a05d')
b(0,9.48,7.84,2.67,4.56,.81,travertine,.48)
drum(0,13.92,7.9,.94,.98,lightstone,1,10)
bar(-.48,13.47,-2.14,14.23,7.94,.52,travertine)
bar(.46,13.48,2.16,14.23,7.94,.52,travertine)
for sign in [-1,1]:
    for i in range(3): drum(sign*(3.28+i*.84),8,7.41,.4,4.85,travertine,1,10)
    b(sign*8.6,0,6.1,4.3,10,5.1,lightstone)
    b(sign*8.6,9.73,6.1,4.78,.53,5.53,travertine)
    bronze(sign*8.6,10.26,8.12,1.41,-sign)
# Recessed doors, a three-bay porch and colonnaded balustrade.
b(0,-.1,6.8,16.3,8.2,3.35,lightstone)
for x in (-5.05,0,5.05):
    b(x,0,8.56,4.35,4.28,.34,'342c2a')
    roundel(x,4.21,8.58,2.18,.18,'342c2a')
    for r,z,c in [(2.25,8.82,warmstone),(2.44,9.13,travertine)]:
        arch(x,4.2,z,r,.37,c,.6)
    b(x,0,8.84,.105,4.1,.11,wood)
for x in [-7.56,-2.52,2.52,7.56]:
    for j in [-1,1]:
        drum(x+.21*j,0,9.13,.45,4.16,travertine,1,10)
    for y in (0,3.94): b(x,y,9.13,1.14,.42,1.2,lightstone)
b(0,6.9,9,16.7,.42,1.62,travertine)
for x in range(-13,14): drum(x*.608,7.29,9.32,.23,.91,lightstone,1,6)
b(0,8.17,9.13,16.77,.29,1,travertine)
# Fanlights, bronze door leaves and sculpted capitals at the three portals.
for bay in (-5.05,0,5.05):
    for j in range(1,10):
        a=j*pi/10
        bar(bay,4.19,bay+2.02*cos(a),4.19+2.02*sin(a),8.86,.064,warmstone)
    for d in (-1,1):
        for r in range(3):
            b(bay+d*.94,.26+1.23*r,8.76,1.5,1.03,.095,'5e4d3e')
            b(bay+d*.94,.34+1.23*r,8.82,1.32,.86,.036,'473b35')
for i in range(base_index,len(points)):
    u,v,w=points[i]
    points[i]=(u,v+floor,w)
save('sacre-coeur')

# Timber windmill at the top bend of Rue Lepic.
b(0,-4,0,13,8,7.7,'eee2cd')
for x in [-4.6,-2.3,0,2.3,4.6]: b(x,0,3.88,1.7,3,.18,'244535')
b(0,3,4,13.6,1.12,.49,'203a32')
lettering('LE MOULIN DE LA GALETTE',0,3.29,4.29,11.38,'ffe4a1')
for x in [-5,-3,3,5]: b(x,3.94,0,.46,4.45,.49,wood)
b(0,7,0,8.2,.49,6.6,wood)
b(0,7.45,0,6.8,6.1,5.89,'654332')
for x in range(-6,7): b(.53*x,7.47,2.97,.085,6,.1,'a07a57')
loft([(0,13.5,0,7.6,6.6),(0,16.64,0,2.7,.4)],slate)
for j in range(4):
    a=j*pi/2+.55
    def vane(u,v):
        return u*cos(a)-v*sin(a),11.7+u*sin(a)+v*cos(a)
    for v in [0,1.54]: bar(*vane(.42 if v==0 else 2.4,v),*vane(9,v),3.7,.16,wood)
    for i in range(12): bar(*vane(2.4+i*.6,0),*vane(2.4+i*.6,1.54),3.7,.12,'b18761')
roundel(0,11.7,3.78,.6,.4,'56322c')
record('fr-galette')
export('grand-tours','grand-models')
