"""Italian stage reliefs. Loaded once by grand-tours.py, before mesh export.
Local +Z faces the street. The lower masonry continues below the verge.
"""


def detail_giro(name):
    from ride_mesh import points, faces, colours, parts

    def replace():
        for data in (points, faces, colours, parts):
            data.clear()

    def opening(x,y,z,w,h,colour=glass,point=False):
        # A single profiled reveal, with a round or Venetian lancet head.
        rows = [(x,y,z,w,.16), (x,y+h,z,w,.16)]
        if point:
            rows += [(x,y+h+w*.32,z,w*.78,.16), (x,y+h+w*.92,z,.03,.16)]
        else:
            rows += [(x,y+h+w*t,z,w*k,.16) for t,k in ((.25,.87),(.43,.5),(.5,.03))]
        loft(rows,colour)
        b(x,y-.16,z,w+.32,.19,.4,ivory)

    def side_light(side,x,y,z,w,h,colour=glass,point=False):
        first=len(points)
        opening(0,y,0,w,h,colour,point)
        for i in range(first,len(points)):
            u,v,d=points[i]
            points[i]=(x+side*d,v,z-side*u)

    def wheel(x,y,z,r,c,n=10):
        first=len(points)
        drum(0,0,0,2*r,.15,c,1,n)
        for i in range(first,len(points)):
            u,v,d=points[i]
            points[i]=(x+u,y-d,z+v)

    def clock(x,y,z,r):
        for d,c,offset in [(r*2,ink,0),(r*1.73,ivory,.13)]:
            first = len(points)
            drum(0,0,0,d,.16,c)
            for i in range(first,len(points)):
                a,h,v = points[i]
                points[i] = (x+a,y-v,z+offset+h)
        for u,v in [(.25,.68),(-.49,.18)]:
            bar(x,y,x+u*r,y+v*r,z+.33,.15,ink)

    def rail(x,y,z,w,c,posts=8):
        b(x,y-.3,z-.5,w,.32,1.35,c)
        b(x,y+.9,z,w,.13,.14,c)
        for i in range(posts+1):
            b(x+w*(i/posts-.5),y,z,.11,.93,.12,c)

    def steps(w,z,n,colour=stone):
        for j in range(n):
            b(0,-1,z+j*.54,w+j*.45,1+(n-j)*.2,.69,colour)

    def gable(x,y,z,w,h,d,c):
        loft([(x,y,z,w,d),(x,y+h,z,.04,d)],c)

    def tricolore(x,y,z,w,h):
        for j,c in enumerate((pine,ivory,red)):
            b(x+(j-1)*w/3,y,z,w/3,h,.12,c)

    if name == 'miramare':
        # Square lookout on the Grignano seafront, stepped masonry,
        # mullioned pairs and raised corner battlements.
        replace()
        pearl,limestone,shadow='f6f1e7','c3b9ab','373539'
        b(0,-6,0,29,7,10,'9b8c76',.96)
        b(0,.92,0,29,.45,10,pearl)
        for x,w,h,z in [(-10,7,20.2,3.8),(-1,11,13.2,2),(9,9,15.2,3)]:
            b(x,.9,z-4,w,h-.9,8,pearl)
            for y in [4.72,9.4,h-.77,h]:
                b(x,y,z-4,w+.45,.29,8.48,limestone)
            n=round(w/.93)
            for i in range(n):
                b(x+w*((i+.5)/n-.5),h,z,.55,.98,.59,pearl)
            for s in [-1,1]:
                for v in [0,-8]:
                    u=x+s*(w/2-.23)
                    b(u,h-1,z+v,.93,2.4,.93,pearl)
                    b(u,h+1.4,z+v,1.12,.41,1.12,limestone)
                for dz in [-2,-5.7]:
                    for y in range(2,int(h)-2,4):
                        b(x+s*w/2,y,z+dz,.14,2.24,1.1,shadow)
            for off in [-w*.215,w*.215]:
                xx=x+off
                for y in (1.84,5.87):
                    opening(xx,y,z+.065,1.87,1.88,shadow)
                    b(xx,y,z+.18,.15,2.87,.22,pearl)
                for j in [-1,0,1]:
                    b(xx+j*.71,10.48,z+.04,.46,1.55,.18,shadow)
                if h>16: opening(xx,14.33,z+.08,1.77,2.32,shadow)
        rail(-1,5.31,4.35,10,limestone,15)
        b(-10,20,0,.13,4.36,.12,ink)
        tricolore(-8.57,22.58,0,2.87,1.68)
        # The white corbel table wraps round the square lookout.
        for x,w,y,z in [(-10,7,20.2,3.8),(-1,11,13.2,2),(9,9,15.2,3)]:
            for j in range(w):
                b(x+j-(w-1)/2,y-1.42,z+.08,.28,.74,.36,limestone,1.35)
        for side in (-1,1):
            for j in range(8):
                b(-10+side*3.47,20.16,3.33-j,.59,1,.54,pearl)
        for x in (-5.35,3.35):
            b(x,1,3.2,.56,4.03,1.95,pearl)
            bar(x,3.62,x+1.12*(1 if x<0 else -1),4.98,3.85,.41,limestone,.55)
        opening(-1,.87,2.1,1.84,2.55,wood)
        for j in range(7):
            b((j-3)*3.94,.39,4.97,3.85,.48,.06,'b5a48b')

    elif name == 'koper':
        # Titov trg. Asymmetric stone stair against two square wings,
        # forked merlons and a Venetian four-light window.
        replace()
        pearl,tufa='f2eee3','b7ada0'
        b(0,-4,0,21,15,7,pearl)
        for x in [-8.35,8.35]:
            b(x,-4,0,5.56,19.47,7.53,pearl)
            b(x,13.56,0,5.83,.29,7.78,tufa)
            for j in [-1,1]:
                for y in [2,8.65]:
                    b(x+(2.78 if x>0 else -2.78),y,j*1.77,.16,2.15,1.06,glass)
        for cx,w,y,n in [(-8.35,5.56,15.47,5),(0,11.14,11,10),(8.35,5.56,15.47,5)]:
            b(cx,y-.52,0,w+.18,.37,7.84,tufa)
            for i in range(n):
                x=cx+w*((i+.5)/n-.5)
                z=3.49 if cx==0 else 3.76
                b(x,y,z,.71,.67,.67,pearl)
                for sig in (-1,1):
                    bar(x,y+.46,x+sig*.31,y+1.22,z,.27,pearl,.66)
        for j in range(4): opening(-10.14+j*1.14,6.45,3.86,.89,2.33,ink,True)
        for j in [1.71,4.13,7.52,9.13]:
            opening(j,6.22,3.83,.94,2.12,glass)
        opening(-2.87,-1,3.61,4.18,3.44,ink)
        opening(-2.87,5.51,3.61,1.68,2.31,ink,True)
        opening(6.47,-1,3.89,2.65,3.99,ink)
        for x in [.65,2.81,9.37]:
            opening(x,1,3.86,1.1,1.92)
        rail(-2.87,5.38,5.66,4.48,tufa,13)
        rail(3,6.19,4.81,4.32,ink,8)
        for j in range(13):
            b(-10.27+j*.43,-.46,4.83,.44,.89+.406*j,1.62,tufa)
        bar(-10.47,1.11,-4.98,6.32,5.66,.68,pearl,.54)
        for x in [-10.13,-6.47]:
            gable(x,15.52,3.69,2,1.68,.64,tufa)
        for x,y,z in [(-8.31,11.1,3.97),(0,9.25,3.84),(8.31,10.43,3.97)]:
            b(x,y,z,1.31,1.57,.28,tufa)
            b(x,y+.21,z+.17,.93,1.21,.2,pearl)
        # Carved plaques high on the stair tower and the thin stone
        # columns of the quadrifora are visible across Titov trg.
        for i in range(3):
            x=-9.57+i*1.14
            drum(x,6.36,3.97,.2,2.36,pearl,1,6)
            b(x,8.69,3.97,.39,.2,.34,tufa)
        b(-8.43,6.11,4,4.67,.31,.52,tufa)
        for x,y,z in [(-8.31,11.1,3.97),(0,9.25,3.84),(8.31,10.43,3.97)]:
            loft([(x,y+.08,z+.23,.07,.17),(x,y+.5,z+.23,.94,.17),
                  (x,y+1.31,z+.23,1,.17)],pearl)
            b(x,y+.46,z+.35,.2,.82,.1,'a69782')
            b(x,y+.91,z+.35,.78,.17,.1,'a69782')
        for s in (-1,1):
            b(-2.87+2.18*s,-1,3.89,.43,6.39,.45,tufa)
            b(-2.87+2.18*s,5.31,5.59,.41,1.27,.41,pearl)

    elif name == 'canova':
        # The shallow pale dome sits behind the pediment. From below
        # only the portico, shadowed pronaos and long stair dominate.
        replace()
        pale,trim='eee7d9','c2b9ae'
        drum(0,-6,-2.62,18,18.97,pale)
        dome(0,12.95,-2.62,18.24,3.36,'a4a19f')
        drum(0,11.78,-2.62,18.54,.48,trim)
        b(0,-4,3.5,23,6.13,8,trim)
        b(0,1.98,2.4,22,10.83,1.48,'a79682')
        b(0,2.02,3.26,4.16,7.82,.29,wood)
        steps(21.54,6.75,10,trim)
        for i in range(8):
            x=i*3-10.5
            drum(x,1.94,6,1.72,9.26,pale,.82,12)
            drum(x,11.17,6,1.47,.65,trim,1.41,12)
            b(x,11.81,6,2.24,.39,2.34,pale)
        b(0,12.14,5.31,24,1.49,6.7,trim)
        for x in range(-9,10,3):
            b(x,12.47,8.74,1.78,.78,.28,pale)
        gable(0,13.54,5.31,24,4.53,6.7,pale)
        for s in [-1,1]:
            bar(0,18.26,12.43*s,13.57,5.39,.51,trim,7.56)
        b(0,13.27,5.32,24.56,.39,7.35,pale)
        b(0,18,5.36,.085,2.35,.085,slate)
        # The fluting runs up the entasis. The triglyphs sit above
        # the column axes, between the pale metopes.
        for i in range(8):
            x=i*3-10.5
            for j in range(-2,3):
                a=j*pi/6
                loft([(x+.84*sin(a),2.1,6+.84*cos(a),.093,.1),
                      (x+.69*sin(a),11.14,6+.69*cos(a),.084,.1)],trim)
            for u in (-.26,0,.26):
                b(x+u,12.41,8.67,.14,.88,.18,'827974')
        for j in range(-10,11):
            b(j*1.07,13.06,8.92,.51,.27,.39,pale)
        gable(0,14.01,8.68,19.92,3.58,.16,'d7d0c0')
        b(0,19.31,5.36,1.19,.13,.13,slate)

    elif name == 'misano':
        # Low silver hospitality decks, glazed curtain wall and narrow
        # turquoise barriers on the Adriatic circuit.
        replace()
        for x in range(-12,13,4):
            b(x,-3,0,4,8,7,'bfc6c9')
            b(x,-.3,3.54,3.5,4.14,.18,'313b44')
            for j in [1.22,2.4]:
                b(x,j,3.67,3.54,.12,.08,slate)
            b(x,3.99,3.72,3.7,.51,.28,red)
        b(0,5,0,28,5.34,8,'446977')
        for s in [-1,1]:
            bar(11*s,4.31,14*s,10.38,4.46,.46,ivory,.62)
            for j in range(7):
                b(14*s,5,-3+j,.38,5.2,.42,[red,clay,gold,teal,blue,ink,ivory][j])
        for y in [4.57,7.36,9.98]:
            b(0,y,.31,29,.65,9.73,'e2e8e5')
        for x in range(-13,14,2):
            b(x,5,4,.16,5.31,.24,ivory)
        b(-7,10.52,0,11,2.73,6,'567480')
        b(-7,13.2,0,12.55,.47,7.03,ivory)
        for x in [-12,11]:
            b(x,-1,6,.14,16,.14,slate)
            b(x,14.2,6,3,.84,.51,ink)
            for dx in [-1,0,1]: b(x+dx,14.3,6.32,.81,.62,.18,ivory)
        for j in range(10):
            b(-12.15+2.7*j,-.4,6,2.7,1.52,.62,'409d86' if j%2 else ivory)
        # Pit timing gantry and marshal lights sit over the pit lane.
        for sign in (-1,1):
            for dz in (-2.03,0,2.03):
                b(sign*14.04,-.2,dz,.16,3.72,1.81,slate)
                b(sign*14.14,2.42,dz,.11,.73,1.51,'79979c')
        for x in [-12,-8,-4,0,4,8,12]:
            for dx in [-1,0,1]:
                b(x+dx,2.68,3.68,.83,.66,.09,'708e95')
            b(x,4.07,3.9,.63,.36,.19,ivory)
        b(2,7.53,5.39,7.85,.31,1.48,slate)
        b(2,6.19,5.82,7.42,1.36,.41,ink)
        for j in range(5):
            x=j*1.41-.82
            wheel(x,6.56,6.02,.29,'e13a2b')
            wheel(x,7.18,6.02,.29,'195c50')
        for x in range(-12,-1,2):
            b(x,10.58,3.04,.21,2.62,.24,ivory)

    elif name == 'sibillini':
        # Open chairlift above the Sassotetto slopes. The ochre lodge
        # borrows the stonework and tile roofs of the village below.
        replace()
        b(-7.5,-5,0,11,11.42,8,'cb966f')
        loft([(-7.5,6.42,0,12,9),(-7.5,8.83,0,8,.41)],'99543d')
        for x in [-11,-4]:
            opening(x,2,4.11,1.55,2.07,wood)
            b(x,1.61,4.25,2.27,.41,.5,sand)
        for z in (-2,1.65):
            side_light(1,-1.92,2,z,1.53,2.04,wood)
        b(-7.5,-1,4.23,2.21,4.41,.4,wood)
        b(-7.5,3.39,4.51,3.11,.36,.91,ivory)
        b(-10,6.54,0,.81,3.67,.91,'715849')
        b(6,-6,0,2.37,21,2.37,slate,.64)
        b(6,14.67,0,13.63,.88,1.71,slate)
        for x in [1,11]:
            bar(x,15,6,12.37,0,.31,slate)
            for s in [-1,1]:
                b(x+s*1.58,8,1,.13,4,.13,ink)
                bar(x+s*1.58,12,x,13.63,1,.13,ink)
            b(x,13.4,1,.22,1.78,.41,slate)
            b(x,8.15,1,3.5,.36,1.79,red)
            b(x,8.4,.23,3.5,1.5,.22,brick)
            b(x,9.2,1.78,3.5,.12,.17,slate)
            b(x,14.96,0,.15,.15,9.87,ink)
        # Wheels, lifting bails and paired footrests beneath each seat.
        for x in (1,11):
            for s in (-1,1):
                u=x+s*.9
                wheel(u,14.56,.86,.54,ink)
                wheel(u,14.56,1.01,.26,stone)
                b(u,7.46,1.76,.11,1.83,.12,slate)
                b(u,7.42,1.76,1.41,.14,.36,ink)
                b(u,8.44,1,.12,.97,.15,slate)
            b(x,14.13,.91,3.11,.22,.28,slate)
        for j in range(12):
            b(6,j*1.03,1.14,.91,.1,.15,'98a6a8')
        for s in (-1,1):
            b(6+s*.43,0,1.15,.12,11.9,.11,'b4bfbb')

    elif name == 'lanciano':
        # Madonna del Ponte as seen from Piazza del Plebiscito.
        # The classical front hides the bridge from this side.
        replace()
        wall,trim='cdbfa9','e7dec9'
        b(0,-5,-.87,22,18,8,wall)
        b(0,12.68,0,23,.64,9,trim)
        b(0,-5,2,16,20,5,wall)
        opening(0,-1,4.62,4.2,7.64,'695444')
        b(0,-1,4.79,3.41,6.72,.23,'3e2d27')
        arch(0,6.65,4.84,2.33,.44,trim,.61)
        for s in [-1,1]:
            b(s*5,-1,4.73,2.36,5.89,.33,'392d29')
            b(s*5,6.45,4.59,2.43,3.59,.18,'d9d0bf')
            b(s*9.38,1.52,3.24,2.06,5.01,.22,'b7aa99')
            for u in [2.78,7.16]:
                x=u*s
                drum(x,.42,5,1.16,11.86,trim,.9,10)
                b(x,-2,5,1.56,3,1.53,trim)
                b(x,12.09,5,1.62,.68,1.55,trim)
            for x in [s*10.36,s*8.46]:
                b(x,0,3.56,.84,12.64,.8,trim)
            bar(0,20.56,s*8.13,17.33,4.75,.46,trim,.65)
        b(0,12.72,2,17.41,1.97,7.54,wall)
        b(0,14.67,2,18.05,.64,8,trim)
        rail(0,15.59,5.79,16,trim,27)
        b(0,16.51,2,16,.91,6,trim)
        gable(0,17.41,1.84,16,3.12,5.93,wall)
        opening(0,17.8,4.89,.84,.27,ink)
        for x in [-7.43,-3.73,3.73,7.43]:
            b(x,15.18,5.47,.69,1.43,.67,trim)
            drum(x,16.59,5.47,.51,1.05,ivory,.29,6)
        steps(15.84,5.59,5,wall)
        # Torre civica to the left of the cathedral across the passage.
        x=-15.7
        b(x,-4,-1.7,6.3,29,6.3,'b8a78d')
        for y in [1,8.5,15,23.75,24.65]:
            b(x,y,-1.7,6.89,.55,6.89,trim)
        for side in (-1,1):
            b(x+side*2.7,1,1.56,.63,22.72,.38,wall)
            b(x+side*3.22,1,.85,.39,22.72,.63,wall)
            b(x+side*3.23,16.33,-1.7,.22,6,2.4,ink)
        for y in [2,16.26]:
            opening(x,y,1.55,2.22,4.52,ink)
            arch(x,y+4.52,1.73,1.34,.33,trim,.29)
        clock(x,11.93,1.6,1.48)
        b(x,25,-1.7,6.4,1.72,6.4,wall)
        b(x,26.67,-1.7,6.86,.42,6.86,trim)
        b(x,27,-1.7,6.71,.76,6.71,'948a7b',.09)
        # Warm bronze bell and relief over the double doors.
        b(-15.7,20.49,1.74,2.38,.26,.23,wood)
        drum(-15.7,18.86,1.71,1.53,1.67,'866840',.46,10)
        drum(-15.7,18.7,1.71,1.66,.25,'b08749',.89,10)
        drum(-15.7,18.38,1.71,.32,.39,ink,.88,6)
        for s in (-1,1):
            for z in (-3.04,.84):
                side_light(s,s*11.05,5.02,z,1.61,4.34,'6c6254')
            for x in (2.78,7.16):
                drum(s*x,1.02,5,1.37,.31,stone,.83,10)
            for y in (1.29,3.38):
                b(s*.83,y,4.93,1.38,1.83,.15,wood)
        b(0,12.86,5.82,4.86,1.51,.28,trim)
        wheel(0,13.63,5.98,.61,stone)
        cross(0,13.14,6.19,.26,ivory)

    elif name == 'campo':
        # Plain cream walls, narrow blue clock and a single belfry
        # opening on each face of the ashlar campanile.
        replace()
        cream='ebe0ce'
        b(0,-5,-1,18,14,9,cream)
        loft([(0,9,-1,18.67,10),(0,11.67,-1,18.66,.08)],'5c5754')
        b(0,8.75,3.67,18.5,.46,.54,'b5a590')
        b(2,-1,3.61,3.08,5.51,.38,wood)
        b(2,5.99,3.78,1.74,2,.28,glass)
        b(2,7.98,3.84,2.13,.34,.47,ivory)
        for s in [-1,1]:
            bar(2+2*s,4.55,2+.47*s,5.51,3.95,.41,ivory,.68)
            b(2+1.75*s,-1,3.88,.43,5.57,.58,ivory)
            b(6.7*s,3.89,3.54,1.14,1.21,.2,ink)
        b(-4.2,-4,3.9,4.5,19.1,4.5,'d6c9b3')
        for h in [4.23,9.4,14.8]:
            b(-4.2,h,3.9,4.82,.31,4.82,ivory)
        opening(-4.2,10.31,6.22,1.89,2.81,ink)
        for s in [-1,1]:
            b(-4.2+s*2.25,10.51,3.9,.13,3.34,1.51,ink)
        clock(-4.2,7.03,6.25,1.17)
        b(-4.2,15,3.9,4.63,5.5,4.63,'959ca7',.055)
        drum(-4.2,20.49,3.9,.4,.61,ink,.4,8)
        # A low stone socle and arched side lights round the nave.
        b(0,-1,-1,18.35,2.34,9.23,'c9bba5')
        for s in (-1,1):
            for z in (-3.8,-.94,1.82):
                side_light(s,9.05*s,4.24,z,1.12,2.52,'584d43')
            b(8.67*s,1.21,3.51,.65,7.53,.39,'cec4af')
            bar(-4.2,20.35,-4.2+2.36*s,15,3.9,.11,ivory)
        b(-4.2,12.98,6.34,1.86,.19,.23,wood)
        drum(-4.2,11.63,6.28,.74,1.42,'81654e',.42,10)
        drum(-4.2,11.48,6.28,.75,.18,'ba9061',.84,10)
        cross(-4.2,20.98,3.9,.36,ink)
        b(2,0,3.83,.15,4.41,.15,'ad8268')

    elif name == 'napoli':
        # On the tufa headland the hillside villas step up towards
        # a pale ribbed dome. Warm plaster replaces saturated façades.
        replace()
        for i,c in enumerate(['e0b996','c97852','f1d0a6','dca776','eee5ca']):
            hall(-12+i*6,0,6,10+(i*7)%11,c,'a95132')
        drum(-8,16,-2,7.7,3.54,'e8d2ae')
        dome(-8,19.5,-2,8.52,4.42,'cecbba')
        drum(-8,23.88,-2,1.31,1.39,ivory)
        for j in range(10):
            a=2*pi*j/10
            b(-8+3.86*cos(a),17.57,-2+3.86*sin(a),.58,1.26,.47,ink)
        for x in [-12,0,12]:
            b(x,-4,4.13,5.98,5.11,.83,'996c4e')
        for i in range(5):
            x=-12+i*6
            h=10+i*7%11
            for y in range(5,h-1,4):
                rail(x,y+.76,5.51,4.84,ink,6)
                for s in [-1,1]:
                    b(x+s*1.17,y+1,4.23,.66,2.32,.19,pine)
            c=[brick,teal,blue,clay,red][i]
            for j in range(-3,4):
                b(x+j*.76,3.6,4.95,.76,.32,2.2,c if j%2 else ivory)
            for j in [-1,1]:
                b(x+j*1.7,h+2,.2,.39,2.5,.48,stone)
        for x,y in [(-9,8.8),(2.8,9.3),(9,13.3)]:
            bar(x-2.7,y,x+2.7,y-.28,5.92,.07,ink)
            for j,c in enumerate([ivory,red,blue,ivory]):
                b(x-1.73+j*1.14,y-1.38-j*.06,5.92,.93,1.33,.12,c)
        # Posillipo villa belvedere, projecting ornate loggia and
        # terracotta planters amongst the striped street canopies.
        for x in (-8.19,-3.81):
            drum(x,9.83,5.19,.31,3.74,ivory,.82,8)
            b(x,13.51,5.19,.61,.41,.62,sand)
        b(-6,13.92,4.84,5.47,.37,1.91,ivory)
        gable(-6,14.29,4.84,5.49,1.88,1.91,'ebce9d')
        for s in [-1,1]:
            bar(-6,16.21,-6+s*2.83,14.23,5.81,.22,ivory)
        wheel(-6,14.94,5.81,.43,teal)
        for x in [-12,-6,0,6,12]:
            b(x,5.83,5.57,2.21,.47,.49,'974c38')
            for j in (-1,0,1):
                drum(x+.62*j,6.27,5.58,.82,.61+.22*j,'477c44',.46,6)

    elif name == 'livata':
        # Monna dell’Orso refuge. Paired forest-green roofs above a
        # sunny raised dining terrace with café tables and canvas chairs.
        replace()
        for x,w,z,h in [(-6,9,0,6.5),(4,11,1,7.2)]:
            b(x,-4,z,w,h+4,7,'e7dac6')
            gable(x,h,z,w,3.73,7,'70432b')
            for s in [-1,1]:
                bar(x,h+4,x+s*(w/2+.92),h-.24,z,.49,'364f49',8.53)
                b(x+s*w*.39,1,z+3.62,.33,h,.44,wood)
            for j in [-1,0,1]:
                b(x+j*2.28,2.54,z+3.62,1.96,2.41,.2,glass)
                b(x+j*2.28,2.25,z+3.88,2.24,.39,.61,wood)
            b(x+2,h+1.66,0,.79,2.41,.78,'66534c')
        b(0,-2.14,5.3,23,3.17,5.63,'aea296')
        rail(0,1.04,8,22.58,'44453d',18)
        for x in [-9,-4,1,6,10]:
            drum(x,1,6.32,.16,1.1,ink,1,6)
            drum(x,2.08,6.32,1.67,.16,sand,1,8)
            for sig in [-1,1]:
                b(x+sig,1,6.31,.51,.61,.77,wood)
                b(x+sig*1.22,1.61,6.31,.13,.71,.77,red if x<0 else teal)
        # Braced gables, timber shutters and roof purlins.
        for x,w,z,h in [(-6,9,0,6.5),(4,11,1,7.2)]:
            b(x,h+.14,z+3.68,.31,3.59,.43,'cb9764')
            b(x,h-.16,z+3.74,w,.37,.45,'cd9a65')
            for s in (-1,1):
                bar(x+s*w*.33,h,x,h+2.02,z+3.72,.24,'b98249',.33)
                for j in (-1,0,1):
                    b(x+j*2.28+.89*s,2.46,z+3.76,.27,2.48,.24,'366257')
            for dz in (-1.84,1.29):
                b(x+(-1 if x<0 else 1)*w/2,2.56,z+dz,.26,2.34,1.84,glass)
        b(0,.61,8.06,22.69,.28,.24,wood)

    elif name == 'norcia':
        # Porta Ascolana. The approach follows the town wall past the
        # gate. Exposed ashlar gives way to plaster above the archivolt.
        replace()
        rose,trim='b3a28d','e3d6c3'
        for s in [-1,1]:
            b(s*9.36,-5,0,9.33,14.14,4.6,'a69c88')
            loft([(s*9.36,9.13,0,9.56,5.08),(s*9.36,10.43,0,9.56,.19)],'8e6046')
            b(s*5,-5,0,4.42,17.42,6,rose)
            b(s*5,5.41,0,4.53,.5,6.34,trim)
            for dz in [3.11,-3.11]:
                b(s*2.82,-2,dz,.37,7.77,.62,trim)
            for j in range(8):
                a=j*pi/16
                x=2.79*cos(a)
                y=5.75+2.79*sin(a)
                x2=2.79*cos(a+pi/16)
                y2=5.75+2.79*sin(a+pi/16)
                loft([(s*(x+3)/2,y,0,3-x,6),(s*(x2+3)/2,y2,0,3-x2,6)],rose)
            for j in range(13):
                y=-.35+j*.73
                for k in range(6):
                    x=3.64+1.66*k+(.69 if j%2 else 0)
                    if 6.46<x<7.94 or x<4.2 and y<8.76: continue
                    b(s*x,y,3.01 if x<7 else 2.31,1.56,.67,.085,
                      ('bbaa96','ab9884','cdbda8','b7a792')[(j*3+k)%4])
            for j in range(8):
                a=(j+.5)*pi/16
                bar(s*2.85*cos(a),5.75+2.85*sin(a),
                    s*3.47*cos(a),5.75+3.47*sin(a),3.15,.54,trim,.44)
        arch(0,5.75,3.18,2.77,.38,trim,.53)
        b(0,8.52,0,5.86,3.9,6,rose)
        b(0,8.18,3.36,.63,1.23,.57,trim,1.46)
        b(0,9.43,0,14.54,4.14,6.17,'e6d9bd')
        opening(0,10.02,3.18,2,1.57,ink)
        arch(0,11.59,3.29,1.09,.21,trim,.34)
        for x in [-1.1,0,1.1]:
            b(x,10,3.29,.17,1.64,.26,trim if x else wood)
        b(0,13.37,0,15,.34,6.58,trim)
        loft([(0,13.68,0,15.51,7.11),(0,15.18,0,10,.23)],'985139')
        b(0,15.17,0,10.11,.18,.3,'b96748')

    elif name == 'mugello':
        # Cantilevered grandstand. Alternating red and silver seats
        # and a pale, slender roof on exposed red trusses.
        replace()
        b(0,-5,-3,27,17,2,'a82b29')
        for j in range(9):
            y,z=j*.85,6-j*.94
            b(0,-3,z,27,3+y,1.03,'969396')
            for i in range(-9,10):
                if i%6==0: continue
                b(i*1.41,y,z,1.31,.24,.63,red if (i+j)%6 else ivory)
                b(i*1.41,y+.2,z-.31,1.31,.56,.14,red if (i+j)%6 else ivory)
        for x in [-12,-6,0,6,12]:
            b(x,-4,-1.91,.54,17.05,.48,red)
            for y,z in [(8.72,-2),(10.86,-2),(12,-4)]:
                # Sloping cantilever in the front-to-back plane.
                k=len(points)
                bar(z,y,5.47,13.47,0,.32,red)
                for i in range(k,len(points)):
                    a,h,c=points[i]
                    points[i]=(x-c,h,a)
        b(0,13.29,1,29,.77,11.86,ivory)
        b(0,13.87,1,29.4,.34,12,'b6babe')
        for i in range(9):
            b(i*3-12,-1,6.75,2.93,2.11,.26,brick if i%3 else ivory)
            b(i*3-12,.92,6.75,.12,2.05,.14,slate)
        b(0,2.94,6.75,27,.14,.29,slate)
        # Short stair treads between seats and folded white roofing.
        for x in (-8.46,0,8.46):
            for j in range(8):
                b(x,j*.85,5.75-j*.94,1.22,.42,.51,'d0cac0')
        for x in (-12,-6,0,6,12):
            b(x,12.92,1.3,.51,.49,10.26,brick)
            b(x,12.43,6.18,2.52,.46,.54,slate)
            for dx in (-.81,0,.81):
                b(x+dx,12.46,6.48,.68,.38,.15,ivory)
        b(0,13.21,6.9,29,.26,.17,red)

    elif name == 'due-santi':
        # Lunigiana stone refuge, with lower timber outbuildings and
        # slate rooflines like the scattered farmsteads around Zeri.
        replace()
        hall(0,0,22,10,'c1a58d','675f59')
        for s in [-1,1]:
            x=7*s
            b(x,8.95,2.4,6,4,3.67,'e1c8ad')
            gable(x,12.95,2.41,6.51,2.37,4.36,'76665c')
            for pos in [-1,1]:
                opening(x+pos*1.04,10.22,4.29,1,1.12,wood)
                bar(x,15.46,x+pos*3.48,12.88,2.43,.34,slate,4.67)
            b(x,12.39,-1.23,.87,3.49,.89,brick)
        b(0,8.07,4.36,5.71,1.62,.49,wood)
        tricolore(0,8.29,4.68,2.03,1.21)
        for s in [-1,1]:
            for j in range(10):
                b(10.73*s,j*.85,0,1.08,.56,9.3 if j%2 else 8.44,'935539')
            b(6*s,8.5,0,.49,4.27,.44,slate)
        for x in [-10,-5,0,5,10]:
            b(x,-1,6,.37,6.32,.37,'8d5832')
            for s in [-1,1]:
                bar(x,3.8,x+1.25*s,5.08,6,.24,sand)
        b(0,5.09,5.56,22.79,.54,3.85,brick)
        b(0,.12,5.36,22.63,.43,4.05,stone)
        for x in [-6.4,6.4]:
            rail(x,.53,7.14,8.6,wood)
        # Outside benches and stacked split logs under the lean-to.
        for s in (-1,1):
            b(7*s,15.74,-1.23,1.32,.25,1.41,'625954')
            b(7*s,16.15,-1.23,1.47,.28,1.58,slate)
            for u in (-.4,.4):
                b(7*s+u,15.96,-1.23,.19,.26,1.26,brick)
            b(3.43*s,1.47,5.74,2.45,.24,1.14,'b97b47')
            for j in (-1,1):
                b(3.43*s+.87*j,.5,5.73,.19,1,.97,wood)
                b(3.43*s,.94,5.74+j*.88,2.39,.17,.41,wood)
                b(3.43*s,.53,5.74+j*.88,.71,.44,.28,wood)
            for row in range(4):
                for i in range(4-row):
                    wheel(s*(7.04+.54*i+row*.27),.85+row*.49,5.95,.28,'ab7852',7)

    elif name == 'reggio':
        # Civic palazzo with a central projecting balcony, crest and flag.
        replace()
        b(0,-5,-.4,24,18.6,8.5,'e4aa71')
        loft([(0,13.55,-.4,25,9.4),(0,16.3,-.4,19,.32)],clay)
        colonnade(6,2,4.42,ivory,z=5)
        for j in range(-4,5):
            x=j*2.52
            opening(x,7.9,3.9,1.42,2.38)
            b(x,11.44,4,1.96,.29,.45,ivory)
        b(0,13,0,24.7,.76,9,ivory)
        for x in [-4,4]:
            b(x,7.35,4.25,.78,6,.67,ivory)
        rail(0,7.75,6.92,8.82,ivory,14)
        gable(0,13.58,4.15,10.06,2.57,1.23,ivory)
        for s in [-1,1]:
            bar(0,16.15,5.22*s,13.65,4.97,.41,stone)
        b(0,13.89,4.81,1.52,1.2,.22,red)
        b(0,13.9,4.96,.31,1.2,.09,ivory)
        b(0,14.35,4.97,1.52,.31,.09,ivory)
        # Prampolini's clock tower punctuates the brick street wall.
        b(-9.8,12.43,-1,4.33,9.97,4.42,'ba7251')
        for h in [17.12,21.94]:
            b(-9.8,h,-1,4.87,.42,4.88,'d2bfaa')
        clock(-9.8,19.63,1.22,1.53)
        b(-9.8,22.26,-1,2.84,2.45,3.11,'ae6447')
        opening(-9.8,22.31,.61,1.66,1.14,ink)
        b(-9.8,24.61,-1,3.72,.47,3.8,stone)
        b(-9.8,25.08,-1,2.84,1.71,2.93,'796349',.14)
        tricolore(0,7.63,7.21,3.43,1.57)
        for j in range(-5,6,2):
            opening(j*2,-1,3.9,3.12,4.93,wood)
        # Return the ochre loggia around the corners of the square.
        for s in (-1,1):
            for z in (-2.97,0,2.97):
                side_light(s,s*12.05,-1,z,2.33,4.7,wood)
                side_light(s,s*12.05,7.88,z,1.39,2.38)
                b(s*12.19,11.44,z,.43,.28,1.85,ivory)
            b(s*12.16,6.31,-.23,.48,.42,8.91,ivory)
            b(s*12.11,7.18,-.23,.37,.31,8.89,stone)
        for i in range(20):
            b(i*1.22-11.59,12.58,4.03,.38,.55,.49,ivory)
        drum(-9.8,23.01,.71,1.15,.84,'91693d',.56,8)
        b(-9.8,22.94,.76,1.27,.14,.31,'c6a368')

    elif name == 'bobbio':
        # Regina dei Monti e delle Funivie. Short eaves wrap the deep
        # porch and the white gable carries a recessed cross.
        replace()
        plaster,roof,concrete='e5eee9','424959','85837d'
        b(0,-5,0,13.7,9.3,10,concrete)
        gable(0,4.24,0,13.64,11.52,10,plaster)
        for side in (-1,1):
            bar(0,15.95,side*7.33,4.1,0,.49,roof,10.82)
            bar(0,15.71,side*6.8,4.2,5.17,.23,roof,.36)
            b(side*4.86,1.19,5.05,3,2.1,.19,wood)
            for x in [3.85,4.86,5.87]:
                b(x*side,1.42,5.18,.79,1.55,.14,glass)
            for x in [3.07,6.69]:
                b(x*side,-.45,7.44,.43,4.96,.47,concrete)
            bar(0,6.62,side*8.15,4.31,6.34,.4,roof,4.32)
            bar(0,6.28,side*8.04,4.01,8.48,.24,roof,.27)
        b(0,7.62,5.06,.53,5.99,.23,ink)
        b(0,10.94,5.07,3.54,.56,.25,ink)
        opening(0,-.3,5.12,3.11,2.95,ink,True)
        b(0,-2,6.88,14.01,2.52,3.99,concrete)
        steps(6,8.84,3)
        # Steel lattice pylon and cable car on the high pasture.
        for sig in [-1,1]:
            bar(9+sig*3,-5,9+sig*.87,16,-4,.32,slate)
            for k in range(5):
                bar(9+sig*(2.5-k*.324),k*3.2,9-sig*(2.176-k*.324),
                    (k+1)*3.2,-4,.17,slate)
        b(9,15.73,-4,10.35,.61,.8,slate)
        bar(-12,13.43,14,16.23,-4,.12,ink)
        b(4,10.1,-3.93,3.86,3.24,2.75,red)
        for x in [3,4,5]: b(x,11.02,-2.5,.1,1.87,.15,slate)
        b(4,11.02,-3.93,3.92,1.86,2.78,glass)
        b(4,13.3,-4,.33,1.95,.42,ink)
        # Exposed concrete buttresses and timber-lined porch soffit.
        for s in (-1,1):
            for z in [-4.78,-1.46,1.86,4.78]:
                loft([(s*7,-1,z,1,.46),(s*6.86,4.5,z,.37,.46)],'aaa699')
            for z in (-3.13,.14,3.38):
                b(s*6.88,1.72,z,.21,1.57,2.25,wood)
                for u in (-.5,.5):
                    b(s*6.98,1.89,z+u,.14,1.23,.84,glass)
            for z in (5.76,6.99,8.18):
                bar(0,6.31,s*7.42,4.14,z,.27,'8a6244')
            bar(s*3.07,3,s*4.62,4.77,7.44,.27,concrete)
        b(4,13.19,-3.93,4.22,.24,2.96,ivory)
        b(4,10.53,-3.93,3.97,.23,2.87,ivory)
        for x in (4.39,13.58):
            wheel(x,15.53,-3.56,.54,ink)
            wheel(x,15.53,-3.43,.17,slate)

    elif name == 'milano':
        # Five bays, marble buttresses, lancet tracery and the gilded
        # figure on the tallest spire. The aisles step down to the square.
        replace()
        marble='e2ded9'
        def pinnacle(x,y,z,k):
            b(x,y,z,.82*k,1.77*k,.82*k,ivory)
            b(x,y+1.65*k,z,1.15*k,.32*k,1.15*k,stone)
            b(x,y+1.94*k,z,.92*k,3.95*k,.92*k,ivory,.045)
            drum(x,y+5.88*k,z,.19*k,.55*k,stone,.29,5)
        for j in range(-2,3):
            x,h=j*5.15,17.42-abs(j)*3.11
            s=1 if j>0 else -1
            b(x,-5,0,5.18,h+5,9,marble)
            gable(x,h,0,5.18,2.05,9,marble)
            opening(x,-1,4.64,3.48,5.54,wood,j==0)
            for side in (-1,1):
                b(x+1.94*side,-.2,4.82,.35,5.2,.58,ivory)
                bar(x+2*side,4.95,x,6.62,4.98,.49,ivory)
            b(x,-.45,4.78,.11,4.63,.15,stone)
            for dy in [1.01,3.16]:
                b(x,dy,4.78,3.49,.13,.14,stone)
            # The façade steps inward at each buttress, with layered
            # tabernacles and stone quatrefoils above the upper glazing.
            top = h-7.75
            opening(x,7.19,4.62,2.64,top-2.27,'37393d',True)
            for side in [-1,1]:
                b(x+1.52*side,7,4.78,.24,top-1.6,.38,ivory)
                bar(x+1.53*side,h-2.1,x,h+.36,4.91,.24,ivory,.49)
                pinnacle(x+side*1.67,h-1.02,4.84,.49)
                for k in range(3):
                    b(x+1.83*side,3.27+k*2.88,5.15,.51,.28,.67,'c7baab')
            for k in [-1,0,1]:
                b(x+k*.73,h+.19,4.63,.32,.49,.27,slate)
            for u in (-.74,.74):
                b(x+u,7.13,4.78,.13,top-1.42,.19,ivory)
            b(x,7.13,4.78,.14,top,.19,ivory)
            b(x,6.8,4.74,5.15,.22,.71,ivory)
            for u in (-1,1):
                bar(x,h+2.1,x+2.71*u,h,4.73,.45,ivory)
            if j:
                for side in (-1,1):
                    b(x+s*2.57,-4,4.56+.64*side,1.09,h+5.8,.89,ivory)
                pinnacle(x+s*2.57,h+1.71,5,1)
            if abs(j)==2:
                for y in [2,6,10]:
                    opening(s*12.88,y,5.65,.53,1.58,stone,True)
                # The route runs alongside the nave. The three bays get
                # their own pointed windows and two ranks of buttresses.
                for dz in [-3,0,3]:
                    side_light(s,s*12.95,2,dz,2.08,5.83,'394350',True)
                    for u in (-.53,0,.53):
                        b(s*13.07,2,dz+u,.24,6.52 if u else 7.24,.12,ivory)
                    b(s*13.09,6.22,dz,.26,.15,2.05,stone)
                    for u in (-1,1):
                        first=len(points)
                        bar(u*1.11,7.81,0,9.92,0,.21,ivory,.27)
                        for i in range(first,len(points)):
                            vx,vy,vz=points[i]
                            points[i]=(s*(13.07+vz),vy,dz-s*vx)
                for dz in [-4.07,-1.5,1.5]:
                    b(s*13.08,-3,dz,.81,14.44,.68,ivory,.72)
                    for k in range(2):
                        u,v=13-k*5.15,11.44+3.11*k
                        pinnacle(s*u,v,dz,.91)
                        bar(s*u,v+1,s*(u-5.15),v+4.71,dz,.39,ivory,.4)
                        bar(s*u,v+.05,s*(u-5.15),v+3.75,dz,.29,stone,.34)
                        for i in (1,2,3,4):
                            b(s*(u-i),v+.72*i,dz,.13,.98,.17,ivory)
                for y in (1.23,10.54):
                    b(s*13,y,0,.77,.33,9,ivory)
        for x in [-2.57,2.57]:
            b(x,-4,4.8,1.32,22,1.52,ivory)
            pinnacle(x,18,4.8,1.27)
        drum(0,16,-1,7,3.53,marble,.8,8)
        for j in range(8):
            pinnacle(3*cos(j*pi/4),19,-1+3*sin(j*pi/4),.84)
        drum(0,19,-1,4,9.2,ivory,.09,8)
        drum(0,27.56,-1,1.28,1.81,gold,.42,8)
        drum(0,29.3,-1,.54,.67,gold,.73,8)
        bar(-.68,29.39,.69,28.96,-1,.26,gold)
        bar(-.68,29.39,-.93,29.89,-1,.21,gold)
        # The westbound finish reveals the east end first. Project
        # a stepped choir beyond the transept with three tall traceried windows.
        for j in range(-2,3):
            x=j*5.15
            h=17.42-abs(j)*3.11
            z=-4.5-(4.8 if not j else 3.28 if abs(j)==1 else .27)
            b(x,-3,(z-4.5)*.5,5.14,h+3,-z-4.5,marble)
            gable(x,h,(z-4.5)*.5,5.16,2,-z-4.5,stone)
            opening(x,2,z-.16,3.54,h-5.73,'525e6b',True)
            for d in (-1,1):
                b(x+d*2.39,-2,z,.86,h+2.55,1.33,ivory)
                pinnacle(x+d*2.39,h+.27,z,.82)
                for y in [1.32,h*.65,h-.29]:
                    b(x+d*2.39,y,z,1.13,.37,1.64,stone)
                for v in (.54,1.18):
                    b(x+d*v,2,z-.31,.14,h-5.47,.15,ivory)
                bar(x+1.66*d,h-3.68,x,h-.77,z-.29,.18,ivory)
            for y in (1.45,5.46,h-4): b(x,y,z-.32,4.12,.19,.3,ivory)
            wheel(x,h-2.85,z-.42,.79,ivory,8)
        steps(25,5.8,4,ivory)

    elif name == 'aprica':
        # Glulam welcome arch on Corso Roma. A clear radius of 7.5 m
        # leaves 6 m overhead at 4.5 m from the centre of the road.
        replace()
        for j in range(32):
            a,c=j*pi/32,(j+1)*pi/32
            for radius,w,z,d,color in [(8,.99,0,1.56,'ac5626'),(8.44,.13,0,1.66,'79401e'),
                                       (7.53,.1,0,1.64,'71351c'),(8.1,.084,.783,.04,'ca773e')]:
                bar(radius*cos(a),1+radius*sin(a),radius*cos(c),1+radius*sin(c),
                    z,w,color,d)
        for s in [-1,1]:
            b(s*8,-4,0,1.42,5.08,1.96,'6b7274')
            b(s*8,.42,0,1.34,.62,1.9,'77412a')
            for j in range(5):
                a=.117*j+.09
                x,y=8*s*cos(a),1+8*sin(a)
                b(x,y,.81,.74,.5,.1,ivory)
                b(x,y+.13,.88,.51,.21,.08,[teal,pine,brick,slate,clay][j])
        for j in range(6):
            a=j*pi/3
            bar(0,9,.78*cos(a),9+.78*sin(a),.94,.13,ivory,.23)
            for s in [-1,1]:
                bar(.45*cos(a),9+.45*sin(a),.69*cos(a+s*.31),
                    9+.69*sin(a+s*.31),.94,.09,ivory,.2)
        # Inset splice plates follow the laminations on both faces.
        # All fasteners stay outside the inner glulam radius.
        for j in (3,7,11,15,17,21,25,29):
            a=pi*j/32
            for sign in (-1,1):
                bar(7.6*cos(a),1+7.6*sin(a),8.4*cos(a),1+8.4*sin(a),
                    sign*.829,.17,'60371e',.058)
                for r in (7.77,8.27):
                    wheel(r*cos(a),1+r*sin(a),.84 if sign>0 else -.99,.064,'cebaa4',6)
        for s in (-1,1):
            b(s*8,.35,0,1.42,.14,1.96,'444850')
            for dz in (-.92,.92):
                b(s*8,.51,dz,1.14,.42,.091,'59534e')
                for i in (-1,0,1):
                    wheel(s*8+i*.39,.73,dz-.061,.084,'b1b8bf',6)

    elif name == 'veneto':
        # Pale civic villa across Piazza Liberazione. The shallow tiled
        # roof and paired shutters distinguish it from Possagno's temple.
        replace()
        plaster,trim,dark='eddbaa','f8ecd0','472d29'
        b(0,-5,0,23,18.75,9,plaster)
        for y in [4.23,9.21,13.43]:
            b(0,y,0,23.24,.39,9.23,trim)
        loft([(0,13.79,0,24,10.17),(0,15.75,0,15,.34)],'8b6550')
        b(0,15.13,0,4,.93,.97,'a6917a')
        for s in [-1,1]:
            for x in [5.06,9.18]:
                opening(s*x,-1,4.6,3.39,3.49,ink)
            for x in [3.15,11.31]:
                b(s*x,-4,4.56,.54,17.41,.4,trim)
            for y in [5.73,10.53]:
                for x in [.75,4.37,5.74,8.48,9.86]:
                    b(s*x,y,4.57,.96,1.98,.25,dark)
                    b(s*x,y-.17,4.71,1.28,.19,.38,trim)
        b(0,-1,4.61,2.38,4.64,.21,wood)
        b(0,5.34,4.62,.92,2.38,.22,dark)
        rail(0,5.43,5.78,4.89,dark,10)
        tricolore(0,5.59,5.94,1.69,.67)
        steps(4.54,4.62,3)
        for s in (-1,1):
            for z in (-2.87,0,2.87):
                for y in (1,5.73,10.53):
                    b(s*11.52,y,z,.18,2.11,1.19,dark)
                    b(s*11.61,y-.21,z,.37,.21,1.64,trim)
                    for j in (-1,1):
                        b(s*11.64,y,z+j*.78,.21,2.16,.41,'595038')
            drum(s*2.67,0,4.71,.41,4.19,trim,.91,8)
            b(s*2.67,4.06,4.71,.62,.27,.68,trim)
            b(s*7.61,14.18,-1,.81,2.02,.92,plaster)
            b(s*7.61,16.18,-1,1.22,.22,1.19,'995c40')
        b(0,3.91,4.82,5.74,.44,.83,trim)

    elif name == 'campiglio':
        # Piazza Righi. Offset stucco hotel corner, rounded gallery,
        # dormers, Alpine balconies and café umbrellas.
        replace()
        cream,oak,roof='f4ead1','563d33','453b3a'
        b(-6,-5,0,12,21,9,cream)
        gable(-6,16,0,12,5.04,9,cream)
        for s in [-1,1]:
            bar(-6,21.21,-6+6.78*s,15.67,0,.49,roof,10)
        b(3,-5,-.4,15,20,8.74,cream)
        drum(6,-5,1.2,11,20,cream,1,16)
        drum(6,14.4,1.2,11.71,.59,oak,1,16)
        drum(6,14.83,1.2,12.58,4.53,roof,.42,16)
        for j in range(-2,3):
            a=j*.61
            first=len(points)
            b(0,15,5,2.33,2.27,1.73,cream)
            gable(0,17.27,5,2.94,1.34,2,roof)
            b(0,15.21,5.91,1.35,1.78,.26,glass)
            for y in [1.32,5.51,9.94]:
                b(0,y,5.44,1.51,2.19,.25,glass)
                for s in [-1,1]:
                    b(s*1.04,y,5.35,.54,2.19,.24,oak)
            for i in range(first,len(points)):
                x,y,z=points[i]
                points[i]=(6+x*cos(a)+z*sin(a),y,1.2+z*cos(a)-x*sin(a))
        for y in [4.58,8.81,13.07,16.47]:
            for u in [-9.07,-6,-2.93] if y<16 else [-6]:
                b(u,y,4.56,1.67,2.32,.24,glass)
                for sign in [-1,1]:
                    b(u+sign*1.11,y,4.58,.44,2.36,.27,oak)
            w=11.4 if y<16 else 5.51
            rail(-6,y,5.74,w,oak,14)
            b(-6,y+.13,5.74,w,.62,.27,oak)
        for x in [-10,-6,-2]:
            b(x,-1,4.58,3.21,4.29,.29,glass)
            drum(x,0,6.45,.12,2.96,wood,1,6)
            drum(x,2.83,6.45,3.74,.81,ivory,.09,8)
        # Flower boxes along the carved balcony and a rounded
        # canopy over the ground-floor café.
        for y in (4.58,8.81,13.07):
            for x in (-9.07,-6,-2.93):
                b(x,y+.48,5.99,2.01,.39,.45,'854e2d')
                b(x,y+.79,5.99,1.94,.28,.44,pine)
                for j in (-1,0,1):
                    drum(x+j*.62,y+.92,6.02,.53,.26,'c73c37' if j else 'f6ad99',.67,6)
        drum(6,3.84,1.2,12.24,.79,'40604d',.87,24)
        drum(6,4.23,1.2,11.83,.16,ivory,1,24)
        for z in (-3.28,-.48):
            for y in (1.32,5.51,9.94):
                b(10.55,y,z,.27,2.19,1.53,glass)
                for side in (-1,1):
                    b(10.67,y,z+side*.96,.24,2.19,.41,oak)
        for s in (-1,1):
            b(-6+s*3.46,16.05,4.67,.33,1.72,.44,oak)
            bar(-6,20.56,-6+s*5.49,15.95,4.65,.21,oak)

    elif name == 'sacile':
        # The pale slender Cathedral campanile behind the houses
        # on the banks of the Livenza, with a warm terracotta spire.
        replace()
        b(-7.12,-6,-1.44,3.42,26.26,3.42,'dfcdb0')
        for y in [4.37,14.25,17.2,20.18]:
            b(-7.12,y,-1.44,3.89,.32,3.89,ivory)
        for x in [-7.87,-6.37]:
            opening(x,17.76,.31,.89,1.36,ink)
            b(x,7.23,.32,.28,8.9,.13,'bbab92')
        for s in [-1,1]:
            b(-7.12+s*1.72,17.77,-1.44,.15,1.97,1.42,ink)
        b(-7.12,20.4,-1.44,3.7,5.24,3.7,'af704e',.04)
        drum(-7.12,25.6,-1.44,.23,.69,ink,.5,6)
        for x,w,y,z,c in [(-8.48,10,6.52,3.05,'e4c097'),(5,16.86,9.46,.3,'eec9a6')]:
            b(x,-5,z,w,y+5,4,c)
            loft([(x,y,z,w+.61,4.93),(x,y+1.97,z,w-.73,.23)],'ac5f41')
            b(x,y-.23,z,w+.33,.34,4.38,ivory)
        for x in [-11.21,-8.51,-5.81]:
            opening(x,-1,5.14,1.76,3.96,wood)
        for x in [-1.6,2.79,7.17,11.56]:
            opening(x,-1,2.41,3.12,3.47,ink)
            opening(x,5.68,2.46,1.47,1.81,glass,True)
        rail(5,5.71,3.59,8.34,ink,13)
        # Side openings in the bell chamber and the winged finial.
        for s in (-1,1):
            for dz in (-.68,.68):
                side_light(s,-7.12+s*1.79,17.74,-1.44+dz,.76,1.38,ink)
            b(-7.12+s*1.43,8.03,.31,.21,9.23,.27,ivory)
            bar(-7.12,26.61,-7.12+s*.56,27.23,-1.44,.18,'967139')
            for z in (-.72,1.37):
                side_light(s,5+s*8.46,5.64,z,1.38,1.84,glass,True)
        drum(-7.12,26.26,-1.44,.49,.79,'9e7439',.44,6)
        drum(-7.12,27.03,-1.44,.23,.27,'c7934f',.73,6)
        for x in (-1.6,2.79,7.17,11.56):
            b(x,5.64,2.61,.14,2.86,.19,ivory)
            for s in (-1,1):
                bar(x,8.93,x+s*.84,7.48,2.62,.16,ivory)
            b(x,4.03,2.46,4.31,.26,.49,'dfcdb0')

    elif name == 'zoncolan':
        # Summit lift station. Pale interlocking pitched roofs against
        # the long glazed control room on the ridge.
        replace()
        roof,light='7d9289','e9eee7'
        b(6,-5,-1,14,10.83,8,slate)
        b(6,5.53,-1,14.43,5.21,8.79,'405358')
        for x in range(13):
            b(x,5.72,3.42,.19,4.99,.23,'8b9895')
        b(6,10.64,-1,15,.47,9.36,'9facac')
        b(7,4.79,3.27,13.45,.6,3.17,roof)
        for x,w,y,z in [(-7.65,11.1,7.52,.23),(-3.23,7.9,6.3,1.91)]:
            b(x,-5,z,w,y+5,7,light)
            gable(x,y,z,w,5.13,7,light)
            for s in [-1,1]:
                bar(x,y+5.23,x+s*(w/2+.63),y-.33,z,.56,roof,8.33)
                for yy in [1.24,4.29]:
                    b(x+1.86*s,yy,z+3.51,1.54,1.46,.2,glass)
            for j in [-1,0,1]:
                b(x+j*1.34,y+.52,z+3.54,.87,1.14,.18,ink)
            b(x,-1,z+3.62,1.64,4,.31,wood)
        for x in [4,12]:
            b(x,-2,4.29,.33,6.8,.33,slate)
        b(-10.2,-1,6,.13,10,.15,ink)
        tricolore(-8.61,7.08,6,3.18,1.89)
        # Lift portal and exposed return train below the green roof.
        b(8,.14,3.06,7.57,4.61,.32,ink)
        for s in (-1,1):
            x=8+s*2.52
            bar(x,3.56,8+s*1.23,4.76,3.68,.19,light)
            for i in (-1,0,1):
                u=x+i*.73
                wheel(u,3.67,3.73,.35,slate)
                wheel(u,3.67,3.84,.21,'92a2a3')
            b(x,3.24,3.62,2.42,.18,.51,roof)
            b(x,2.56,3.84,.18,.79,.22,'9fa5a4')
            b(x,2.52,3.86,2.62,.19,.21,'a3aab1')
            for u in (-1,1):
                b(x+u*1.2,.73,3.86,.14,1.91,.16,stone)
            b(x,.73,3.87,2.61,.22,1.23,'ae4335')
            b(x,.82,3.41,2.61,.89,.23,'953323')
        for z in (-4.2,-2.38,-.56,1.26,3.08):
            b(13.23,5.58,z,.21,5.12,.19,'9eb4ab')
        for z in (-3.03,-.94,1.16):
            b(13.04,.84,z,.14,2.62,1.58,'425358')
            b(13.08,3.31,z,.29,.26,1.82,roof)
        b(11.62,10.8,-1,.14,4.72,.14,slate)
        for j in range(3):
            b(11.62,13.82+j*.69,-1,1.61-j*.36,.11,.13,slate)

    elif name == 'colosseo':
        # Ten curved bays. Each haunch reaches its neighbour at the
        # crown of the opening. The upper arcades fall away to the east.
        replace()
        r,step = 22,.195
        def bend(first):
            for i in range(first,len(points)):
                x,y,z=points[i]
                angle=x/r
                points[i]=((r+z)*sin(angle),y,(r+z)*cos(angle)-19)
        width = r*step
        for level,(start,end) in enumerate([(0,10),(0,10),(1,8)]):
            y=level*5.51
            for j in range(start,end+1):
                x=(j-5)*width
                first=len(points)
                h=y-4 if level==0 else y-.07
                # Piers flare to the chord of each arch. Flat cut ends
                # support the last bay without an overhanging half arch.
                rows=[(x,h,0,1.21,2.52),(x,y+2.66,0,1.21,2.52)]
                for k in range(1,6):
                    a=k*pi/10
                    dx=1.54*(1-cos(a))
                    left=x-.605-(dx if j>start else 0)
                    right=x+.605+(dx if j<end else 0)
                    rows.append(((left+right)*.5,y+2.66+1.54*sin(a),0,right-left,2.52))
                loft(rows,'d3c4b1' if j%2 else 'ccbda6')
                b(x,h,1.39,.67,y+2.71-h,.59,stone)
                b(x,y+2.55,1.33,.96,.29,.82,ivory)
                c,w=(left+right)*.5,right-left
                b(c,y+4.17,0,w,1.09,2.53,'c7b7a3')
                if level<2 and j<end:
                    # A second curved wall inside the lower arcades
                    # gives dark recesses below the open upper gallery.
                    b(x+width/2,y-2,-2.86,width+.08,7.54,.56,'594e47')
                for yy in [1.12,2.04,3.21]:
                    b(x,y+yy,1.29,.87,.115,.23,'ae9f8b')
                b(c,y+5.19,.13,w,.36,3.06,ivory)
                bend(first)
        for j in range(1,8):
            x=(j-4.5)*width
            first=len(points)
            b(x,16.51,0,width,3.73,2.49,'c9bbaa')
            b(x,20.18,0,width,.4,2.95,ivory)
            b(x-width*.46,16.51,1.3,.51,3.78,.42,stone)
            if j%2: b(x,17.19,1.3,1.03,1.67,.17,ink)
            for u in [-1.4,0,1.4]:
                b(x+u,19.56,1.34,.46,.54,.67,'a39482')
                b(x+u,19.35,1.47,.16,.28,.23,ink)
            for y in [16.95,18.86]:
                b(x,y,1.29,width,.11,.21,'ad9a81')
            bend(first)
        # Curve the impost band through the arcades. On the broken
        # end the receding walls expose part of the seating tiers.
        for level,(start,end) in enumerate([(0,10),(0,10),(1,8)]):
            for j in range(start,end):
                first=len(points)
                x,y=(j-4.5)*width,level*5.51
                b(x,y+4.21,1.35,.47,.77,.27,'ece0c9',1.52)
                b(x,y+4.91,1.32,width,.17,.29,'b19a82')
                for s in (-1,1):
                    b(x+s*1.91,y+2.55,1.36,.63,.24,.31,'decdb7')
                bend(first)
        for j in (8,9):
            first=len(points)
            x=(j-4.5)*width
            for i in range(4):
                b(x,10.8,-.81-.64*i,width,2.47-i*.59,.73,'af9983' if i%2 else 'bfa78f')
            bend(first)
