"""Regional street fronts and landmarks. Coordinates match the live Y-up pivots."""
import sys
from math import cos, sin, tau, pi
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import face, points, parts, box, loft, save, export

stone, trim, dark, iron = 'af865e', 'f4ddb1', '493642', '343344'
slate, brick, glass, timber = '43495a', 'ad462d', '263e4d', '76422e'
ochre, brass = 'cf995f', 'ffc657'


def quad(a, b, c, d, ink):
    v = len(points)
    points.extend([a,b,c,d])
    face((v,v+1,v+2),ink)
    face((v,v+2,v+3),ink)


# A local wall frame makes doors, courses and windows face both directions
# of travel. Put the origin on a facade, positive depth projects outwards.
def wall(i, d, cx=0, cz=0):
    c,s = cos(pi*i/2), sin(pi*i/2)
    def p(x,y,z=0):
        return cx+c*x+s*(d+z), y, cz+c*(d+z)-s*x
    def tile(x,y,w,h,ink,z=.03,lean=0):
        a,b = x-w/2,x+w/2
        quad(p(a,y,z),p(b,y+lean,z),p(b,y+h+lean,z),p(a,y+h,z),ink)
    def block(x,y,w,h,depth,ink,z=0):
        u,_,v=p(x,y,z)
        box(u,y,v,depth if i%2 else w,h,w if i%2 else depth,ink)
    def fan(x,y,r,ink,z=.06,whole=False,n=10):
        count = n if whole else n//2
        start=len(points)
        points.append(p(x,y,z))
        for j in range(count+1):
            t=tau*j/n
            points.append(p(x+cos(t)*r,y+sin(t)*r,z))
            if j:
                face((start,start+j,start+j+1),ink)
    def arch(x,y,w,h,frame=trim,fill=dark,z=.06):
        r=w*.5
        tile(x,y,w+.34,h,frame,z)
        fan(x,y+h,r+.17,frame,z)
        tile(x,y,w,h,fill,z+.036)
        fan(x,y+h,r,fill,z+.036)
    def rose(x,y,r,z=.09):
        fan(x,y,r,trim,z,True,16)
        fan(x,y,r*.83,'27506a',z+.04,True,16)
        for j in range(8):
            a=tau*j/8
            fan(x+.54*r*cos(a),y+.54*r*sin(a),.154*r,brass if j%2 else 'b2dfd8',z+.08,True,6)
        fan(x,y,.23*r,brick,z+.08,True,8)
    return tile,block,fan,arch,rose


# A Tuscan gate tower, two rings of corbels, battlements and forked
# pennants. All four faces sit inside the existing 5.1 m site radius.
box(0,-4,0,5.86,18,5.86,stone)
box(0,-4,0,6.53,5.5,6.53,'836146',.91)
for y,width,h,colour in [(1.37,6.22,.25,trim),(9.82,6.08,.24,'e0b278'),
                         (13.65,6.49,.38,dark),(14,6.9,1.08,'bf8254'),
                         (15,7.02,.22,trim)]:
    box(0,y,0,width,h,width,colour)
for i in range(4):
    tile,block,fan,arch,_=wall(i,2.93)
    for x in [-2.27,-.99,.99,2.27]:
        block(x,15.2,.83,1.24,.63,stone,.21)
        block(x,13.01,.46,.88,.72,'e5ba85')
    for x in [-1.47,0,1.47]:
        arch(x,10.96,.68,1.57,'d4a675')
    for j in range(8):
        tile(-2.78,1.73+j, .37+(j%2)*.24,.88,'c5986c')
        tile(2.78,1.73+j, .37+(j%2)*.24,.88,'c5986c')
    arch(0,.63,1.74,2.31)
    for x in [-1.78,1.78]:
        tile(x,6.5,.19,1.78,iron)
    tile(0,5.45,1.46,4.24,'8e1c32',.11)
    tile(0,5.58,.22,3.98,brass,.15)
    tile(0,7.8,1.38,.22,brass,.15)
    block(0,9.56,2,.14,.22,timber,.12)
box(0,15,0,.14,5.75,.14,timber)
for j in range(2):
    a=j*1.1
    quad((a,18.75-j*.16,0),(a+1.1,18.59-j*.16,.23),(a+1.1,20.18-j*.16,.23),(a,20.34-j*.16,0),'ad2434')
    quad((a,20.34-j*.16,0),(a+1.1,20.18-j*.16,.23),(a+1.1,18.59-j*.16,.23),(a,18.75-j*.16,0),'ad2434')
save('castello')

# A small Tuscan Romanesque abbey. A striped west front, inset portal,
# high oculus and a campanile with a tiled, pyramidal cap.
box(0,-4,0,9.4,11.85,10,'dcb37c')
loft([(0,7.82,0,9.4,10),(0,10.92,0,.08,10)],'dcb37c')
for s in [-1,1]:
    loft([(s*5.1,7.55,0,.39,10.9),(s*.03,11.23,0,.42,10.9)],brick)
    box(0,7.46,s*5.03,9.57,.26,.23,trim)
for i in (0,2):
    tile,block,fan,arch,rose=wall(i,5)
    for j in range(9):
        tile(0,1+j*.68,9.32,.19,'9b664a')
    for x in [-4.25,-2.14,2.14,4.25]:
        block(x,0,.32,7.57,.4,trim)
    arch(0,.06,3.15,3.72,trim,timber,.12)
    arch(0,.06,2.44,3.56,'bd885b',dark,.22)
    tile(0,.06,.085,3.48,ochre,.32)
    rose(0,7.17,1.32,.26)
    for x in [-3.16,3.16]:
        arch(x,2.95,.61,1.93,trim,glass,.11)
for i in (1,3):
    _,block,_,arch,_=wall(i,4.7)
    for x in [-3.5,-1.15,1.15,3.5]:
        arch(x,3.6,.89,2.23)
        block(x-1.08,0,.44,7.52,.46,trim)
box(-3,-4,3,3.6,19.1,3.6,stone)
for y in [10.94,14.9]:
    box(-3,y,3,4,.37,4,trim)
loft([(-3,15.2,3,4.36,4.36),(-3,18.7,3,.18,.18)],brick)
for i in range(4):
    _,_,_,arch,_=wall(i,1.8,-3,3)
    for x in [-.63,.63]:
        arch(x,11.86,.75,1.99)
box(-3,18.6,3,.14,1.5,.14,iron)
box(-3,19.62,3,.89,.12,.12,iron)
save('stone-abbey')

def pane(tile, x, y, w, h, z):
    first = len(points)
    tile(x,y,w,h,glass,z)
    parts.append(['pane',first,len(points)])


# Accessories below attach to the native close building mesh. They keep
# the original foundations, stacks, lit panes and smoke pivots untouched.
for name,width,depth,levels in [('casa',9,8,2),('casa-blue',9,8,2),
                                ('casa-red',8,8,2),('casa-tall',8.5,9,3),('house',8,6,2)]:
    # Shaded back streets were blank on the original plaster houses.
    tile,block,_,_,_=wall(2 if name=='house' else 0,depth/2)
    for j in range(levels):
        for x in [-width*.31,0,width*.31]:
            y=1.03+j*3.2
            if j==0 and x==0:
                tile(x,.07,1.47,2.45,timber)
                tile(x,.12,.07,2.32,dark,.061)
            else:
                tile(x,y-.07,1.96,1.55,'36625a')
                tile(x,y+1.48,1.38,.13,trim,.075)
                tile(x,y+.86,1,.065,trim,.12)
                tile(x,y,1.06,1.42,trim,.06)
                pane(tile,x,y+.10,.88,1.21,.09)
                tile(x,y+.1,.071,1.21,trim,.112)
                block(x,y-.14,1.42,.16,.28,trim)
    for i in (1,3):
        tile,block,_,_,_=wall(i,width/2)
        for x in [-depth*.31,depth*.31]:
            for j in range(levels):
                y=1.09+j*3.2
                tile(x,y-.12,1.44,1.58,'3a6454')
                tile(x,y+1.4,1.19,.13,trim,.087)
                tile(x,y+.8,.89,.06,trim,.116)
                if j == 0:
                    # Terracotta sill boxes and pelargoniums.
                    block(x,.82,1.07,.22,.21,'ad542c',.16)
                    for k in range(5):
                        tile(x+.2*(k-2),1.04,.18,.12+.03*(k%2),'b63239' if k%2 else '476638',.24)
                pane(tile,x,y,.86,1.32,.08)
                tile(x,y,.081,1.32,trim,.11)
                tile(x,y-.2,1.52,.16,trim,.11)
    save(name)

# The inns already have a pair of tall windows on each side.
# Frame those panes and put one more pair either side of them.
for name,half,depth,levels in [('locanda',4.2,3,2),('casa_torre',2.8,2.6,3)]:
    for side in [1,3]:
        tile,block,_,_,_=wall(side,half)
        for corner in [-1,1]:
            for j in range(4):
                tile(corner*(depth-.16),.69+j*.34,.39 if j%2 else .26,.316,'c89168',.046)
        for i in range(levels):
            y=1.37+i*2.55
            tile(0,y-.1,1.63,1.46,'34716b',.069)
            tile(0,y,.07,1.28,trim,.16)
            tile(0,y+.82,.88,.065,trim,.17)
            block(0,y-.13,1.19,.14,.29,trim,.068)
            tile(0,y+1.29,1.14,.16,trim,.15)
            for x in [-.63*depth,.63*depth]:
                tile(x,y-.08,1.36,1.4,'254b55',.035)
                tile(x,y,.89,1.26,trim,.071)
                pane(tile,x,y+.06,.74,1.13,.098)
                tile(x,y,.068,1.26,trim,.125)
                tile(x,y+.8,.83,.062,trim,.13)
                tile(x,y-.15,1.24,.15,trim,.14)
                if i == 0:
                    block(x,y-.28,1.06,.22,.31,'9c4929',.18)
                    for j in range(5):
                        tile(x+(j-2)*.185,y-.06,.16,.13+.06*(j%2),'c62935' if j%2 else '3f6538',.29)
        tile(0,.68,2*depth,.12,trim,.105)
    save(name)


# Stone cottages, farmhouses and the timber balconies of mountain villages.
for name,w,d,h in [('cottage',9,6.6,4.8),('bastide',12,8.4,7.2),('chalet',9,7,4.7)]:
    for i in (0,2):
        tile,block,_,_,_=wall(i,d/2)
        for s in [-1,1]:
            for j in range(6):
                tile(s*(w/2-.24),.4+j*.7,.45 if j%2 else .63,.62,trim if name!='chalet' else dark,.075)
            if name=='chalet':
                block(3*s,2.53,1.65,.3,.28,'84472c',.84)
                for k in range(5):
                    tile(3*s+(k-2)*.27,2.83,.23,.26+.12*(k%2),'b63239' if k%2 else '638139',1.0)
        if name=='cottage':
            block(0,2.29,1.96,.18,.65,slate)
            for x in [-.82,.82]:
                block(x,1.76,.14,.56,.14,timber,.16)
        tile(0,h-.19,w,.15,timber,.106)
    if name=='chalet':
        for i in (1,3):
            tile,block,_,_,_=wall(i,w/2)
            for x in (-3,0,3):
                tile(x,1.36,.07,1.48,'bd8045',.105)
                tile(x,2.19,1,.082,'bd8045',.11)
                tile(x,1.23,1.18,.13,'693f2c',.145)
                tile(x,2.84,1.21,.135,'693f2c',.14)
            for x in (-1.5,1.5):
                tile(x,.18,.175,2.99,'6a4537',.055)
                tile(x,1.7,.45,.45,'854233',.083)
                tile(x,1.81,.22,.22,trim,.101)
    if name=='cottage':
        for i in (1,3):
            tile,block,_,_,_=wall(i,w/2)
            for x in [-1.37,1.37]:
                for y in [1.01,3.24]:
                    tile(x,y,1.16,1.29,trim)
                    pane(tile,x,y+.08,.99,1.09,.065)
                    tile(x,y+.08,.08,1.09,trim,.11)
                    tile(x,y+.61,1.04,.08,trim,.115)
    save(name)


# Coastal crofts and Scandinavian timber houses. Projecting gable boards,
# a small canopy, painted door trim and window boxes.
for name in ['croft','polar-cabin','falu-house','ochre-house']:
    roof='eef3ff' if name=='polar-cabin' else slate if name=='croft' else brick
    for i in [0,2]:
        tile,block,fan,_,_=wall(i,4)
        for s in [-1,1]:
            tile(2.48*s,6.65+s*1.86,9.94/2,.2,trim,.74,-s*3.72)
            block(.93*s,2.7,.16,.78,.26,trim,.51)
            block(2.59*s,1.34,2.09,.21,.4,timber,.28)
            if name!='polar-cabin':
                for j in range(6):
                    tile(2.59*s+(j-2.5)*.28,1.54,.21,.24+(j%3)*.07,'ae3346' if j%2 else '4c7234',.51)
        block(0,3.41,2.48,.21,.92,roof,.49)
        fan(0,7.53,.22,iron,.06,True)
    save(name)

# Boarded hay doors and tie beams on the ends of the limestone field barn.
for i in [1,3]:
    tile,block,fan,arch,rose=wall(i,4.52)
    tile(0,.01,2.38,2.57,'685043')
    for j in range(7):
        tile((j-3)*.33,.06,.29,2.41,'775041' if j%2 else '805d49',.063)
    tile(0,.14,.08,2.42,dark,.094)
    for s in [-1,1]:
        tile(s*.58,.35,1.05,.11,timber,.106,s*1.7)
        tile(s*1.49,2.41,.4,.89,'352f38',.25)
        tile(s*1.51,2.37,.78,.12,trim,.29)
        for j in range(5):
            tile(s*2.52,.23+.8*j,.43 if j%2 else .54,.67,'917b62')
    block(0,2.59,2.74,.22,.35,'594130')
    block(0,4.12,5.63,.18,.28,'684b38')
    for j in range(-2,3):
        tile(j*.27,4.64,.13,.69-.15*abs(j),'43373a',.08)
for i in [0,2]:
    tile,block,_,_,_=wall(i,2.8)
    block(-2,2.61,2.09,.22,.37,timber)
    for s in [-1,1]:
        tile(-2+s*.39,.16,.68,2.19,timber,.19)
        tile(2.6+s*.47,3.18,.27,.87,'516349',.14)
    block(0,4.1,9.12,.18,.21,timber)
save('field-barn')

# Stone banding, clock faces and bells on existing churches.
for i in range(4):
    tile,block,fan,arch,_=wall(i,3.4)
    fan(0,10.38,1.55,dark,.045,True,16)
    fan(0,10.38,1.37,trim,.08,True,16)
    tile(0,10.36,.1,1.09,iron,.11)
    tile(.42,10.32,.93,.12,iron,.117)
    arch(0,.01,1.56,2.87)
    for s in [-1,1]:
        tile(s*2.88,.18,.34,12.86,'a3724e')
    block(0,6.94,6.88,.22,.21,trim)
    tile(0,5.3,.49,1.14,iron)
save('campanile')

for i in range(4):
    tile,block,fan,arch,rose=wall(i,2.25,-4)
    arch(0,9.19,1.54,2.09,trim,dark,.13)
    for j in range(4):
        tile(0,9.35+j*.38,1.4,.13,'906345',.19)
    if i!=1:
        rose(0,7.55,.91,.08)
    block(0,8.64,4.78,.21,.41,slate)
for i in [0,2]:
    tile,block,fan,arch,rose=wall(i,3)
    for x in [-1,1,3]:
        fan(x,4.4,.62,'c39365',.091)
        fan(x,4.4,.45,'536372',.13)
        tile(x,2.13,.09,2.48,trim,.139)
        tile(x,3.27,.91,.09,trim,.141)
    for x in [-2,0,2,4.54]:
        block(x,.18,.29,5.04,.46,'ae927a')
    block(0,.19,10.23,.37,.31,'746266')
    block(0,5.12,10.3,.22,.38,timber)
tile,block,fan,arch,rose=wall(1,5)
arch(0,0,1.85,2.66,'946549',timber)
rose(0,5.25,.84)
tile(0,0,.09,2.9,iron,.17)
save('alpage-chapel')

for i in [0,2]:
    tile,block,_,arch,_=wall(i,2.9)
    for x in [-2,0,2]:
        arch(x,1.49,.79,1.52,'8e3431',glass,.13)
        tile(x,1.5,.07,1.89,trim,.18)
        tile(x,2.48,.77,.07,trim,.18)
    block(0,.57,8.1,.19,.18,'963527')
for i in [1,3]:
    tile,block,fan,arch,rose=wall(i,4)
    block(0,2.92,1.67,.17,.49,brick,.21)
    rose(0,4.52,.64,.45)
save('red-chapel')

for i in range(4):
    tile,block,fan,_,rose=wall(i,4.25,9)
    rose(0,10.44,1.38)
    for x in [-1.03,1.03]:
        for y in range(4):
            tile(x,14.7+y*.69,1.17,.23,timber,.74)
    for s in [-1,1]:
        tile(s*2.58,1.2,.56,6.21,'846c58')
save('dale-church')

# Slate roofs and crow-step gables tucked within Scotland's curtain walls.
for x,z,w,d,y in [(-4,-2,19,17,26),(8,3,14,14,16),(-11,7,10,12,13)]:
    loft([(x,y+1,z,w*.78,d*.69),(x,y+5.16,z,w*.72,.41)],slate)
    box(x,y+5.12,z,w*.71,.28,.5,'775744')
    for s in [-1,1]:
        box(x+w*.29*s,y+2,z,1.04,4.26,1.2,'94765c')
        box(x+w*.29*s,y+6.15,z,1.39,.4,1.56,'c0a184')
        for j in range(4):
            box(x+w*.38*s,y+1,z,.55,1.73+j*1.15,d*(.67-.15*j),'917a61')
    for i in range(4):
        tile,block,fan,arch,rose=wall(i,(w if i%2 else d)*.5,x,z)
        extent=d if i%2 else w
        block(0,3.31,extent,.44,.7,'88674e')
        for j in [-1,0,1]:
            for level in range(5,y-3,5):
                mid=extent*j*.29
                tile(mid,level-.16,1.36,.28,'dbbf93',.24)
                tile(mid,level+2.01,1.21,.24,'d1ac7d',.25)
                tile(mid,level,.105,2.17,'998063',.22)
        for s in [-1,1]:
            for j in range(4,y-2,2):
                tile(s*(extent*.5-.51),j,.58 if j%4 else .89,.94,'c7aa83',.12)
        if i==0 and x!=-4:
            arch(0,.1,2.58,3.67,'e1c192',timber,.42)
save('loch-keep')
export('ride-architecture','ride-architecture')
