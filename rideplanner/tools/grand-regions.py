"""Architectural details for the British and French corridors.

Executed by grand-tours.py. The fronts look along +Z and heights are above
the plaza. Dimensions are compressed to fit the roadside building plots.
"""

def detail_regions(name):
    from ride_mesh import points, faces, colours, parts

    def rebuild():
        # Replace the early silhouette study when its massing has changed.
        for buf in (points, faces, colours, parts):
            buf.clear()

    def disc(x,y,z,r,c,depth=.12,n=16):
        start = len(points)
        drum(0,0,0,2*r,depth,c,1,n)
        for i in range(start,len(points)):
            u,v,w = points[i]
            points[i] = x+u,y-w,z+v

    def clock(x,y,z,r,rim,face,hand):
        disc(x,y,z,r,rim,.14,24)
        disc(x,y,z+.13,r*.84,face,.1,24)
        for j in range(12):
            a = j*pi/6
            bar(x+r*.68*cos(a),y+r*.68*sin(a),x+r*.82*cos(a),y+r*.82*sin(a),
                z+.25,r*.06,hand,.05)
        for dx,dy in [(-.45,.29),(.5,.47)]:
            bar(x,y,x+dx*r,y+dy*r,z+.3,.09*r,hand,.085)
        disc(x,y,z+.33,.1*r,hand,.06,8)

    def opening(x,y,z,w,h,frame,shade=ink):
        # Semicircular top on a recessed door or window.
        for u,v,c in [(w,z,frame),(w*.76,z+.105,shade)]:
            b(x,y,v,u,h,.18,c)
            disc(x,y+h,v-.055,u/2,c,.15)

    def dormer(x,y,z,w,c):
        b(x,y,z,w,w,1.35,c)
        loft([(x,y+w,z,w*1.25,1.56),(x,y+1.57*w,z,.05,1.56)],slate)
        b(x,y+.12,z+.69,w*.59,w*.78,.1,glass)
        b(x,y+.12,z+.77,.085,w*.79,.09,ivory)

    def battlement(x,y,z,w,d,c):
        b(x,y-.45,z,w+.45,.52,d+.46,c)
        for s in (-1,1):
            for i in range(5):
                b(x+(w-1)*(i/4-.5),y,z+s*(d-.72)/2,1.06,1.05,.82,c)
            for i in (-1,0,1):
                b(x+s*(w-.72)/2,y,z+i*d/4,.85,1.05,.85,c)

    if name == 'carlisle':
        # Red sandstone keep behind the low curtain, outer gate and portcullis.
        rebuild()
        rust, rose, brown = '98644d','bd8766','764d3b'
        # Carlisle’s main gate has two nearly square blocks on either
        # side of a lower inset portal. A causeway crosses the dry ditch.
        b(0,-6,-2.5,30,13.4,6,rust)
        b(0,7.36,-2.5,30.1,.29,6.17,brown)
        for side in (-1,1):
            x=side*6.2
            h=11.4 if side<0 else 10.74
            b(x,-5,0,7.8,h+5,7.64,rust)
            for i in (-1,0,1):
                b(x+i*3,h,3.2,1.67,.9,1.3,brown)
                b(x+3.46*side,h,i*2.7,.88,.92,1.43,brown)
            # Uneven sandstone courses and pale lintels over arrow slots.
            for j in range(13):
                for i in range(3):
                    u=x-3.68+(j*13+i*5)%14*.46
                    b(u,1.07+j*.74,3.84,.85+.34*(j%3),.25,.13,[rose,brown,'aa7251'][(i+j)%3])
            for i in [-1,1]:
                xx=x+i*1.78
                b(xx,7.95,3.95,.36,1.27,.14,ink)
                b(xx,9.21,3.95,.71,.18,.22,stone)
            for j in (0,1):
                b(x-1.42*side,2.2+3.63*j,4.01,1.21,1.65,.21,stone)
                b(x-1.42*side,2.4+3.63*j,4.15,.88,1.28,.13,'575861')
        b(0,-3,1,5,10.96,3.98,rust)
        opening(0,-.55,3.13,4.23,4.61,brown,'2c2023')
        arch(0,4.08,3.34,2.14,.28,rose,.26)
        b(0,6.36,3.27,1.63,1.34,.66,brown)
        b(0,6.45,3.68,1.11,1.12,.28,rose,.74)
        for j in range(-4,5):
            b(j*.34,3.55,3.32,.078,1.39,.12,'544336')
        b(0,-4,5.43,5.42,4.12,4.84,'b6a794')
        for side in (-1,1):
            b(side*2.57,-1,5.41,.56,2.1,4.96,brown)
            b(side*2.57,1.07,5.41,.62,.18,4.96,rose)

        # Coping, inset arrow loops and a St George's cross over the gate.
        for side in (-1,1):
            for y in (1.3,5.7):
                b(side*12.55,y,.48,4.95,.32,.39,rose)
            for x in (11.4,13.7):
                b(x*side,3.54,.56,.27,1.3,.15,'492f27')
                b(x*side,4.44,.58,.84,.14,.12,'492f27')
            for z in (4.38,7.36):
                b(2.57*side,1.18,z,.71,.64,.71,rust)
                b(2.57*side,1.82,z,.83,.21,.83,rose,.77)
        drum(-6.19,11,0,.16,6.45,'403f40',1,8)
        b(-4.33,15.09,0,3.65,2.09,.08,ivory)
        b(-4.33,15.93,0,3.68,.4,.11,red)
        b(-4.33,15.08,0,.38,2.11,.12,red)

    elif name == 'mersey':
        # The paired clock faces and two opposing copper Liver birds.
        rebuild()
        ash, copper = 'c3bfb3','48675f'
        b(0,-4,0,26,18,10,ash)
        for y in [4.1,11,13.6]:
            b(0,y,0,26.45,.45,10.48,ivory)
        for x in range(-12,13,2):
            opening(x,.13,5.01,1.74,2.56,'a49b8b')
            opening(x,8.35,5.04,1.5,1.82,ivory,glass)
            for y in [4.87,6.61,11.8]:
                b(x,y,5,1.13,1.27,.18,'31404a')
            if x<12:
                b(x+1,4.5,5.06,.32,6.52,.4,ivory)
                b(x+1,10.47,5.19,.56,.45,.5,'dddbcf')
        for s in [-1,1]:
            x = s*8.6
            for z in [-3,0,3]:
                for y in [1,5,8,11.8]:
                    b(s*13,y,z,.22,1.67,1.28,glass)
            b(x,12.5,.4,6.45,8.5,7.3,ash)
            for i in [-1,1]:
                b(x+2.96*i,12.55,4.16,.52,8.1,.56,ivory)
            clock(x,17.42,4.05,2.54,'454a50',ivory,ink)
            b(x,20.72,.4,7.26,.81,8,ivory)
            # Open octagonal lanterns and the little corner domes.
            drum(x,21.5,.4,5.48,.67,ash,.84)
            for i in range(8):
                a=i*pi/4
                drum(x+1.87*cos(a),22.13,.4+1.87*sin(a),.51,1.92,ash,1,8)
            drum(x,24.01,.4,4.83,.34,ivory)
            dome(x,24.32,.4,4.37,.91,'6c7472')
            for k in (-1,1):
                u=x+k*3.13
                drum(u,14,3.84,1.35,1.62,ash,1,8)
                dome(u,15.59,3.84,1.44,.95,'999991')
                b(u,16.51,3.84,.13,.69,.13,ink)
            for i in range(4):
                b(x-2.16+i*1.44,12.1,4.72,.88,1.63,.18,glass)
            drum(x,25,.4,1.45,.62,slate)
            for d in (-1,1):
                bar(x+d*.34,25.55,x+d*.27,26.5,.38,.16,copper)
            bar(x-s*1.5,25.94,x+s*.47,27.28,.4,.75,copper,1.03)
            bar(x+s*.43,27,x+s*.63,28.27,.4,.48,copper)
            bar(x+s*.45,28.14,x+s*1.51,28,.4,.3,copper)
            for j in range(3):
                bar(x-.19*s,26.8,x-s*(1.55-j*.39),28.6+.3*j,.74,.43,copper)
        for i in range(-3,4):
            b(1.38*i,14,4.76,.32,.96,.4,stone)
        b(0,14.85,4.75,10,.29,.45,ivory)

        # The side dials are the first features to appear on the waterfront.
        for side in (-1,1):
            first=len(points)
            clock(0,17.42,3.25,2.54,'454a50',ivory,ink)
            for dx in (-3.29,3.29):
                b(dx,14.01,3.26,.46,6.75,.41,ivory)
            for i in range(first,len(points)):
                u,v,w=points[i]
                points[i]=(side*(8.6+w),v,.4-side*u)

    elif name == 'cardiff':
        # Gothic Revival clock tower with polychrome niches and gilt dials.
        rebuild()
        grey = '987c55'
        b(0,-5,0,28,12,5,grey)
        b(0,6.8,0,28.2,.42,5.5,stone)
        for j in range(-7,8):
            b(1.9*j,7.2,2,1.1,1.02,1.1,grey)
        for x in (2,11):
            b(x,-5,0,5.24,16.72,6,grey)
            battlement(x,11.72,0,5.24,6,grey)
            for j in (-1,1): b(x+j,7.14,3,.44,2.14,.42,ink)
        opening(6.5,-1,2.62,4.5,4.6,stone)
        b(-8,-4,0,8.4,25.72,8,grey)
        for y in (12.36,18.76,21.72):
            b(-8,y,0,8.86,.39,8.41,stone)
        # Gilt dial with two figures on blue fields and a row of shields.
        # Repeat on the side faces, visible from the approaching road.
        for side in (0,-1,1):
            first=len(points)
            clock(0,15.71,4.07,2.05,gold,'193d63',gold)
            for j in (-1,1):
                x=j*2.97
                opening(x,12.81,4.05,1.94,4.21,stone,'263f6a')
                b(x,13.11,4.28,.69,3.18,.54,ivory if j<0 else brick,.81)
                drum(x,16.22,4.27,.65,.66,gold,.81,8)
                for k in (-1,1): bar(x,15.96,x+.59*k,14.65,4.49,.18,gold)
                b(x,13.12,4.28,.95,.18,.65,gold)
            for j,c in enumerate([blue,brick,pine,brick,blue]):
                x=(j-2)*1.6
                opening(x,19.12,4.05,1.44,1.27,'816139')
                b(x,19.23,4.26,.28,1.07,.23,c,3.76)
                b(x,19.82,4.66,.86,.12,.19,ivory)
            for i in range(first,len(points)):
                u,v,w=points[i]
                points[i]=(-8+side*(w+.2),v,-side*u) if side else (-8+u,v,w)
        b(-8,22,0,9.32,2.72,8.89,slate,.46)
        b(-8,24.7,0,4.31,1.63,4.03,grey)
        b(-8,26.26,0,4.76,2.53,4.74,slate,.31)
        for k in (-1,0,1): b(-8+k,24.76,2,.48,1.41,.23,ink)
        for j in (-1,1):
            drum(-8+3.31*j,21.26,-2.95,1.78,4.72,grey,1,8)
            drum(-8+3.31*j,25.93,-2.95,2.38,4.35,slate,.07,8)
            drum(-8+3.31*j,30.26,-2.95,.21,.76,gold)

        # Deep-set gate, metal grille and moulded arch visible from Castle Street.
        arch(6.5,3.58,2.93,2.23,.27,'cfb277',.29)
        for j in range(-4,5):
            x=6.5+j*.38
            b(x,2.76,2.88,.085,2.44-.061*j*j,.13,'695340')
        for y in [3.24,3.97]: b(6.5,y,2.9,3.36,.1,.11,'695340')
        for x in (2,11):
            for j in (-1,1):
                b(x+2.21*j,-2,3.02,.79,12.86,.71,'a48a61',.69)
            b(x,6.3,3.06,5.29,.34,.81,stone)
            b(x,3.12,3.07,.42,1.89,.23,'44392e')
            b(x,4.33,3.08,1.04,.22,.21,'44392e')
        for j in [-1,0,1]:
            opening(-8+2.13*j,7.8,4.03,1.49,2.96,stone,'233042')
            b(-8+2.13*j,7.79,4.25,.12,3.49,.14,stone)

    elif name == 'cherbourg':
        # Goury light stands on a rocky reef, with unpainted masonry.
        rebuild()
        for i in range(9):
            a=i*tau/9
            drum(5.5*cos(a),-6,3.5*sin(a),5.41,6.2+.63*(i%3),'696669',.6,6)
        drum(0,-3,0,11,5,'746960',.89)
        shaft=len(points)
        drum(0,2,0,8.3,21,'8f8171',.6,24)
        for j in range(1,10):
            y=2+j*2.08
            drum(0,y,0,8.36-.33*j,.1,'928477',1,24)
            if j%2:
                opening(0,y+.21,4.11-j*.16,1.05,1.27,ivory)
        for y,d,h,c in [(22.9,5.25,.84,stone),(23.72,6.46,.65,slate),(24.36,5.43,1,ink),
                        (25.35,4,3.03,'ffd677'),(28.34,4.8,.47,ink)]:
            drum(0,y,0,d,h,c)
        for j in range(12):
            a=j*pi/6
            b(3.08*sin(a),24.27,3.08*cos(a),.12,1.37,.12,ink)
            b(2*sin(a),25.31,2*cos(a),.17,3.09,.17,ink)
        drum(0,25.55,0,6.42,.13,ink)
        dome(0,28.8,0,4.6,2.26,slate)
        drum(0,31,0,.24,2,ink)
        # The granite shaft has a narrow profile and projecting foot.
        for i in range(shaft,len(points)):
            u,v,w=points[i]
            points[i]=(u*.68,v,w*.68)
        drum(0,1.94,0,7.84,4.14,'a5937d',.87)
        drum(0,6.05,0,7.13,.39,'796d65')
        for i in range(12):
            a=i*pi/6
            drum(6.11*cos(a),-3.41,4.67*sin(a),3.37,3.81+.38*(i%3),'534c48' if i%2 else '756a5f',.36,5)

        # Ashlar at the wave-battered foot, bronze lantern rings and a lightning rod.
        for i in range(5):
            drum(0,2.13+.81*i,0,7.91-.197*i,.1,'797062',1,24)
        for y in (26.18,27.56):
            drum(0,y,0,2.86,.09,ink,1,16)
        drum(0,31.55,0,.48,.41,'45474d',.87,8)
        opening(0,2.04,3.75,1.92,2.49,'d4c6ae','454e54')
        for y in (2.37,3.68): b(0,y,3.99,1.27,.14,.13,ink)

    elif name == 'plumelec':
        # Église du Sacré-Cœur in the centre of Plumelec. A granite
        # clock tower stands in front of the long buttressed nave.
        rebuild()
        granite, cap, trim='9e9686','464143','c9b9a2'
        b(-.53,-6,-1.47,18,15.51,8.52,granite)
        loft([(-.53,9.44,-1.47,18.64,9.43),(-.53,13.07,-1.47,18.56,.16)],cap)
        for i in range(5):
            x=-9.2+i*2.83
            b(x,-4,2.88,.62,13.21,1.02,'7d746a',.67)
            if i<4:
                opening(x+1.41,3.54,2.87,1.62,3.89,trim,glass)
                b(x+1.41,3.51,3.04,.15,4.52,.13,trim)
        b(5.16,-5,2.32,6.39,18.96,6.42,granite)
        for d in (-1,1):
            b(5.16+d*2.87,-4,5.42,.84,17.89,.97,'7d746a',.76)
            drum(5.16+d*2.86,14.23,5.23,.74,2.89,granite,.79,8)
            drum(5.16+d*2.86,17.06,5.23,.88,1.65,cap,.05,8)
            bar(5.16+d*2.86,16.33,5.16+d*1.41,17.24,4.32,.37,trim)
        b(5.16,13.89,2.32,7.13,.53,7.21,trim)
        opening(5.16,-.16,5.62,4.49,3.29,trim,wood)
        arch(5.16,3.16,5.91,2.27,.38,granite,.38)
        opening(5.16,6.05,5.62,2.19,2.27,trim)
        b(5.16,6.06,5.99,1.02,1.81,.45,ivory,.52)
        drum(5.16,7.81,5.95,.49,.59,ivory,1,8)
        clock(5.16,11.44,5.68,1.39,cap,ivory,ink)
        drum(5.16,14.41,2.32,4.63,4.52,granite,1,8)
        for i in range(8):
            a=pi/8+i*pi/4
            drum(5.16+2.09*sin(a),14.7,2.32+2.09*cos(a),.58,3.71,ink,1,6)
        drum(5.16,18.91,2.32,5.06,9.77,cap,.027,8)
        cross(5.16,28.54,2.32,.52,ink)
        for j in range(4):
            b(5.16,-3,6.23+j*.5,4.55+j*.27,3.61-j*.16,.53,granite)

        # Leadwork, coloured lights and the dark strap hinges on the oak doors.
        for i in range(4):
            x=-7.79+i*2.83
            for y in [4.67,6.28,7.39]:
                b(x,y,3.11,1.27,.11,.11,trim)
            for j in (-1,1):
                b(x+.31*j,4.83,3.1,.38,1.21,.1,'547391' if j<0 else '884b48')
            disc(x,7.59,3.1,.29,'ddae5c',.09,8)
        b(5.16,.5,5.89,.14,4.14,.11,'442d28')
        for j in (-1,1):
            for y in (1.24,3.3):
                b(5.16+.99*j,y,5.88,1.25,.13,.09,ink)
            disc(5.16+.38*j,2.06,5.89,.14,gold,.12,8)

    elif name == 'angers':
        # Dark schist above a limestone apron. Most of the towers are
        # roofless and the stone courses vary in width in the afternoon sun.
        rebuild()
        schist, limestone='625f60','d3c3a5'
        b(0,-6,-2.62,31.2,19.01,5.91,schist)
        for x in [-12,-4,4,12]:
            h=16.78 if x<0 else 14.56
            drum(x,-6,0,10.28,7.87,'8b8177',.91)
            drum(x,1.81,0,9.42,8.35,limestone if x<0 else '908275',.83)
            drum(x,10.12,0,7.9,h-10.12,schist,1,20)
            for i,y in enumerate([10.11,11.67,13.3,14.67,16.09]):
                if y<h-.27:
                    drum(x,y,0,7.99,.53 if i%2 else .38,limestone,1,20)
            for j in [-1,0,1]:
                a=j*.56
                for y,r in [(6.33,4.27),(11.93,3.98)]:
                    b(x+r*sin(a),y,r*cos(a),.3,1.21,.32,ink)
            drum(x,h,0,8.27,.39,'7c7061',1,20)
            for j in range(10):
                a=(j+.21)*pi/5
                b(x+3.46*sin(a),h+.37,3.46*cos(a),1.37,.54,1.41,schist)
        # Keep the Tour du Moulin just above the other towers.
        drum(-12,17.4,0,7.61,2.52,schist)
        drum(-12,18.42,0,7.77,.6,limestone)
        drum(-12,19.88,0,8.07,3.69,'44474b',.07)
        b(0,-3,6.54,32,3.26,3.19,'a39771')
        for x in (-11,-3,5,12):
            for j in range(16):
                a=j*pi/8
                drum(x+3.3*cos(a),.23,6.55+1.23*sin(a),.97,.41,'4f7232',.96,6)
            for j in range(8):
                a=j*pi/4
                drum(x+1.73*cos(a),.26,6.55+.58*sin(a),.84,.33,'8b3740',.85,6)
            drum(x,.21,6.55,1.05,1.45,'4c6639',.12,8)

        # Battered wall bases and the hooded openings of the Tour du Moulin.
        for x in (-12,-4,4,12):
            drum(x,1.67,0,9.58,.33,'afa18c',.99,20)
            drum(x,9.86,0,8.06,.29,schist,.98,20)
        for i in range(8):
            a=i*pi/4
            first=len(points)
            b(0,17.66,3.84,.49,.98,.17,ink)
            b(0,18.64,3.88,.92,.19,.3,limestone)
            for k in range(first,len(points)):
                u,v,w=points[k]
                points[k]=(-12+u*cos(a)+w*sin(a),v,w*cos(a)-u*sin(a))

    elif name == 'chambord':
        # Keep the corner towers cylindrical and articulate the two tiers
        # of pilasters, divided windows and the slate roof lanterns.
        for x in (-11,11):
            for j in (-1,0,1):
                a=j*pi/3
                first=len(points)
                for y in (1.66,6.31,10.19):
                    b(0,y,3.01,1.37,2.74,.19,'424348')
                    b(0,y,3.16,.145,2.78,.13,ivory)
                    b(0,y+1.21,3.16,1.5,.14,.13,ivory)
                    for k in (-1,1):
                        b(k*.89,y-.78,2.88,.21,4.05,.29,'e1cda8')
                for i in range(first,len(points)):
                    u,v,w=points[i]
                    points[i]=(x+u*cos(a)+w*sin(a),v,3+w*cos(a)-u*sin(a))
            drum(x,20.36,3,1.66,.35,ivory)
            for j in range(6):
                a=j*pi/3
                drum(x+.62*cos(a),20.65,3+.62*sin(a),.21,1.93,ivory,1,6)
            dome(x,22.58,3,1.81,.94,'4c4a4b')
        for x in (-7.48,-4.47,-1.47,1.47,4.47,7.48):
            b(x,.46,4.27,.28,11.5,.26,'ead8b4')
        for x in (-6,-3,0,3,6):
            for y in [2,6,10]:
                b(x,y,4.27,.11,2.44,.14,ivory)
                b(x,y+1.34,4.26,1.27,.11,.14,ivory)
        for y in (5.2,9.14,12):
            b(0,y,4.13,18,.38,.91,ivory)
        for x in [-7,-4,0,4,7]:
            dormer(x,12.38,4,1.71,ivory)
            for j in (-1,1):
                b(x+j*.85,14,2.25,.26,2.92,.17,slate)
        for x in (-9,-5.7,-2.36,2.36,5.7,9):
            h=16+int(abs(x))%4
            b(x,13,-1,1.07,h-13,1.17,ivory)
            b(x,h,-1,1.45,.46,1.45,stone)
            b(x,h+.46,-1,.89,.73,1,slate)
            for y in range(14,h,2):
                b(x,y,-.4,.41,.42,.12,slate)
        for x in (-11,11):
            for y in (5.2,9.14,13.4):
                drum(x,y,3,6.32,.37,stone)
            dormer(x,14,5.64,1.37,ivory)
            drum(x,22.66,3,.35,1.73,gold)
        drum(0,21,1,3.85,.46,ivory)
        for i in range(8):
            a=i*pi/4
            drum(1.58*sin(a),21.42,1+1.58*cos(a),.39,2.98,ivory,1,6)
        drum(0,24.38,1,3.8,.45,ivory)
        dome(0,24.79,1,3.95,1.97,slate)
        drum(0,26.6,1,.41,2.19,gold)
        opening(0,0,4.7,3.89,3.15,stone,wood)
        # Let the broad, pale façades dominate their roofline.
        for i,(u,v,w) in enumerate(points):
            points[i]=(u*1.1,v*.84,w)

    elif name == 'forge':
        # The Creusot steam hammer. Two riveted A-frames, valve gear, ram
        # and a separate anvil with a gap of air below the striking head.
        rebuild()
        iron, edge, piston = 'c2c9c6','969e9d','545659'
        b(0,-6,0,26,6.53,9,'756660')
        for s in (-1,1):
            b(9.8*s,.5,0,5.6,1.08,7,iron)
            bar(7.84*s,2.27,5.72*s,7.15,3.03,1.54,iron,1.39)
            bar(5.72*s,7.15,3.85*s,8.19,3.03,1.28,iron,1.39)
            b(s*2.83,16.87,.18,.13,7.26,.15,slate)
            for z in (-2.47,2.47):
                bar(10*s,1.25,4.35*s,14.18,z,3.54,iron,1.73)
                for off in (-1.49,1.49):
                    bar(10*s+off,1.25,4.35*s+off,14.18,z,.35,edge,2.17)
                for j in range(7):
                    y=2+j*1.78
                    x=s*(10.53-y*.44)
                    b(x,y,z,4.18,.37,2.25,edge)
                    for k in (-1,1):
                        disc(x+1.23*k,y+.18,z+1.11,.16,stone,.12,8)
            b(s*5,12,0,4.33,2.3,6.9,iron)
            drum(3.43*s,14.17,0,.39,7.88,edge,1,8)
            bar(3.43*s,21.98,2.22*s,22.72,0,.37,edge)
        for y,w,h,c in [(13.91,17.4,.51,edge),(14.4,16.3,2.1,iron),(16.44,17.63,.67,edge)]:
            b(0,y,0,w,h,7.56,c)
        for j in range(-7,8):
            b(j*1.06,14.45,3.8,.22,1.96,.28,edge)
        b(0,7.52,0,16.13,2.36,7.68,iron)
        b(0,11.77,0,12.48,.91,7.59,iron)
        for j in range(-4,5):
            disc(j*1.73,9.53,3.81,.13,'444949',.18,8)
        drum(0,17,0,5.4,6.44,iron)
        for y in (17.03,18,22.35,23.18):
            drum(0,y,0,6.05,.44,edge)
        drum(0,23.6,0,4.77,1.4,iron,.5)
        drum(0,8.15,0,1.78,5.85,piston)
        b(0,5.76,0,5.85,3,4,iron,.59)
        b(0,5.22,0,4.42,.64,3.66,piston)
        b(0,.52,0,6.32,1.29,6.31,edge)
        b(0,1.74,0,4.76,3.27,5.48,iron)
        for j in (-1,1):
            disc(j*1.04,3.52,2.74,.98,edge)
            disc(j*1.04,3.52,2.85,.78,iron)
        # Exposed steam lines and flanged joints on the working cylinder.
        for sign in (-1,1):
            x=1.84*sign
            drum(x,16.91,2.51,.39,5.46,piston,1,8)
            for y in (17.37,19.37,21.82):
                drum(x,y,2.51,.68,.21,edge,1,8)
            bar(x,22.26,.94*sign,22.94,2.51,.42,piston)
            for i in range(4):
                disc(sign*(3.74+.94*i),8.43,3.82,.31,edge,.19,10)
                disc(sign*(3.74+.94*i),8.43,3.99,.16,piston,.14,6)

        # The riveting is subtle and the upper saddle is much narrower.
        for i,(x,y,z) in enumerate(points):
            points[i]=(x*max(.64,.94-.017*max(0,y)),y*1.12,z)

    elif name == 'colombier':
        # Exposed, cable-stayed steel cross and nearby orientation table.
        rebuild()
        steel, brace='a9b0b3','4b5155'
        b(0,-5,0,1.61,10.43,1.61,steel,.77)
        b(0,5.36,0,1.86,.19,1.86,brace)
        for side in (-1,1):
            for j in (-1,1):
                b(.56*j,5.46,.56*side,.17,13.55,.17,steel)
                b(0,15.33+.53*j,.56*side,11.33,.16,.17,steel)
                first=len(points)
                bar(.58*side,14.93,7.58*side,.13,.56*j,.091,brace)
                for k in range(first,len(points)):
                    u,v,w=points[k]
                    points[k]=(u,v,w+(15-v)*.076*j)
            for i in range(12):
                y=5.52+i*1.12
                u=.54*(-1)**i
                bar(u,y,-u,y+1.12,.56*side,.15,brace)
                b(0,y,.56*side,1.18,.13,.15,steel)
                # Diagonals on both side elevations.
                first=len(points)
                bar(u,y,-u,y+1.12,.56*side,.14,brace)
                for k in range(first,len(points)):
                    xx,yy,zz=points[k]
                    points[k]=(-zz,yy,xx)
            for j in range(10):
                x=-5.58+1.12*j
                for d in (-1,1):
                    bar(x,15.33+.51*d,x+1.12,15.33-.51*d,.56*side,.124,brace)
            for j in range(4):
                bar(.66*side,5.47+j*.1,1.58*side,4.66+j*.29,0,.086,brace)
            b(7.54*side,-4,0,.89,4.36,4.19,'817463')
        # Cross stays run from the lattice to paired anchor blocks.
        for side in (-1,1):
            for j in (-1,1):
                first=len(points)
                bar(.46*side,14.96,4.11*side,.15,0,.066,brace)
                for i in range(first,len(points)):
                    u,v,w=points[i]
                    points[i]=(u,v,w+j*(.49+(15-v)*.21))
                b(side*4.11,-3,3.61*j,.58,3.46,.54,'817463')
        drum(-5.4,-3,2.6,1.51,4.22,'9a8775',.84,8)
        drum(-5.4,1.22,2.6,2.54,.35,ivory)
        drum(-5.4,1.56,2.6,2.29,.1,teal)
        for j in range(8):
            a=j*pi/4
            drum(-5.4+.88*cos(a),1.63,2.6+.88*sin(a),.21,.1,ivory,1,6)

        # Red-bordered descent warning on the direct approach.
        b(6,-1.5,2.12,.17,4.49,.18,slate)
        for y,w,c,z in [(2.81,2.32,red,2.15),(3,1.73,ivory,2.25)]:
            loft([(6,y,z,w,.16),(6,y+w*.88,z,.04,.16)],c)
        bar(5.55,3.18,6.45,3.58,2.39,.19,ink,.12)
        b(6,2.21,2.21,2.11,.53,.18,ivory)
        b(6,2.34,2.33,1.59,.21,.08,ink)

        # Galvanised end plates, centre gussets and clamps on the summit cross.
        for x in (-5.58,5.58):
            b(x,14.68,0,.22,1.32,1.39,steel)
        b(0,18.92,0,1.45,.24,1.45,steel)
        for j in (-1,1):
            b(0,14.68,.68*j,1.34,1.31,.16,steel)
            for x in (-.43,.43):
                for y in (14.91,15.75): disc(x,y,.76*j-.06,.107,brace,.13,8)

    elif name == 'sallanches':
        # Saint-Jacques has two tiers of paired arches below a low
        # pyramid, with an unadorned shaft and a separate nave entrance.
        rebuild()
        cream, roof='ebdbb2','525258'
        b(-2.01,-4,0,12.31,13.34,8.6,cream)
        loft([(-2.01,9.28,0,13.16,9.27),(-2.01,13.38,0,6.84,2.85)],roof)
        b(-2.01,-2,0,12.44,2.85,8.76,'958e84')
        opening(-1.75,.31,4.41,3.59,3.42,'a19680','382b26')
        b(-1.75,4.21,4.62,3.74,.31,.52,'b5a995')
        for i in (-1,0,1):
            opening(-1.75+1.13*i,6.22,4.32,.93,1.44+.42*(1-abs(i)),'bdb299')
        b(4.69,-5,.34,5.9,23.3,7.68,'f0e9d7')
        b(4.69,-3,.34,6.04,3.79,7.81,'938b81')
        for j in range(4): b(4.69,1.26+2.42*j,4.19,.41,1.42,.24,ink)
        for y in (9.33,13.7,18.17):
            b(4.69,y,.34,6.29,.31,8.11,'b7ad9a')
        for x in [3.71,5.67]:
            for y in [10.1,14.44]:
                opening(x,y,4.27,1.78,2.32,'b9ae9d')
                for j in range(5): b(x,y+.28+.43*j,4.44,1.28,.074,.11,'634a3c')
        for j in (-1,1):
            for z in (-1.04,1.73):
                for y in (10,14.41): b(4.69+2.97*j,y,z,.22,2.69,1.39,'372c2b')
        b(4.69,18.46,.34,6.83,3.92,8.43,roof,.025)
        cross(4.69,22.27,.34,.47,ink)

        # Stone portal steps and bronze bells behind the upper pair of arches.
        for i in range(3):
            b(-1.75,-1,4.58+.42*i,3.79+.41*i,1.46-.16*i,.44,'bcb4a7')
        for x in (3.71,5.67):
            drum(x,15.36,4.48,1.04,.81,'92754d',.44,10)
            drum(x,15.3,4.48,1.15,.16,'b99c68',1,10)
            drum(x,15.01,4.48,.21,.37,'826136',1,8)
            b(x,16.13,4.48,.14,.82,.16,wood)
        first=len(points)
        for x in (-2.67,0,2.67):
            opening(x,3.36,8.21,1.79,3.39,'baac94','405364')
            b(x,3.36,8.43,.15,4.09,.14,cream)
        for i in range(first,len(points)):
            u,v,w=points[i]
            points[i]=(-w,v,u)

    elif name == 'saisies':
        # Six-place Bisanne chairlift with a paired bogie at each cable.
        rebuild()
        # Beyond the chairs, the white resort chapel with its steep
        # individual spire, timber porch and long, low snow roof.
        b(-6.61,-4,-1.92,12.12,9.82,7.44,'ebdebd')
        loft([(-6.61,5.79,-1.92,13.43,8.16),(-6.61,8.6,-1.92,.17,8.16)],slate)
        for j in range(5): b(-6.61,5.79+.5*j,2.2,11.67-j*2.26,.49,.19,'9e6d45')
        for s in (-1,1):
            bar(-6.61,8.63,-6.61+s*6.71,5.79,2.32,.37,ivory)
            b(-6.61+s*2.62,0,3.8,.33,3.87,.36,wood)
            b(-6.61+s*3.86,.52,1.88,1.4,2.68,.22,'465465')
        b(-6.61,.12,1.83,3.02,3.53,.39,wood)
        loft([(-6.61,3.71,2.94,6.45,3.17),(-6.61,5.38,2.94,.09,3.17)],'63574e')
        for y,w,h,d,c,t in [(-3,4.58,12.23,4.6,'ede4d2',.81),(9.2,3.76,1.3,3.82,wood,1),
                            (10.49,4.22,2.76,4.33,'2e333d',.56),(13.23,2.38,5.48,2.44,'2e333d',.027)]:
            b(9.63,y,-1.81,w,h,d,c,t)
        for dx in (-1,0,1): b(9.63+dx,9.39,.14,.72,.92,.17,ink)
        b(9.63,5.24,.35,.27,2.8,.15,slate)
        cross(9.63,18.64,-1.81,.32,ink)
        # Timber truss below the eaves and a recessed porch.
        b(-6.61,3.62,4.36,5.78,.24,.31,wood)
        for side in (-1,1):
            bar(-6.61,5.31,-6.61+side*3.13,3.67,4.46,.21,'865735')
            bar(-6.61+side*2.62,2.58,-6.61+side*1.52,3.7,3.87,.18,wood)
            b(-6.61+side*3.86,1.72,2.04,1.48,.16,.14,'b19878')
        b(-6.61,3.64,4.47,.2,1.68,.24,wood)
        cross(-6.61,5.83,2.36,.52,'ebe1ca')
        chair_start=len(points)
        drum(1.13,-5,1.85,2.7,6.57,'aba297')
        drum(1.13,1.56,1.85,1.72,14.8,'577580',.57)
        for i in range(16):
            b(1.14,1.87+i*.88,2.71,1.18,.14,.19,ink)
        for x in (.65,1.59):
            b(x,1.56,2.64,.13,14.37,.19,slate)
        b(1.13,15.88,1.85,21.32,1.12,2.07,slate)
        for sign in (-1,1):
            x=1.13+sign*7.63
            bar(1.13,10,x,16,1.85,.54,slate)
            b(x,16.94,1.85,5.48,.67,2.22,'527382')
            for i in range(4):
                disc(x-1.85+i*1.21,17.76,2.54,.57,ink,.5,10)
                disc(x-1.85+i*1.21,17.76,3.04,.25,stone,.1,8)
            b(x,18.22,2.79,11.4,.15,.18,ink)
            bar(x-1.31,18.3,x,16.91,3.36,.23,ink)
            b(x,14.5,3.36,.24,2.58,.24,ink)
            b(x,14.4,3.36,7.65,.25,.25,ink)
            for j in (-1,1):
                b(x+3.68*j,11.07,3.36,.21,3.5,.21,ink)
            for j in range(6):
                b(x-2.95+j*1.18,11,3.37,1.13,1.16,.27,'245054')
                b(x-2.95+j*1.18,11,3.94,1.13,.37,1.51,'2c3f56')
            b(x,12.07,4.63,7.55,.18,.18,slate)
            for j in (-1,1):
                b(x+3.64*j,12.04,4,.18,.18,1.45,slate)

        # Steel maintenance walkway above the bullwheels.
        for k in range(-4,5): b(1.13+1.29*k,16.91,2.97,.13,2.38,.13,ink)
        for y in [17.2,19.22]: b(1.13,y,2.97,10.41,.13,.13,ink)
        for i in range(chair_start,len(points)):
            x,y,z=points[i]
            points[i]=(x,y*.82,z)

    elif name == 'valence':
        # Low stone stairs, pierced rails and iron fan brackets under
        # the domed roof of the Peynet bandstand.
        rebuild()
        metal, roof = '31414c','85919d'
        drum(0,-5,0,15,6.65,'e1dfd5',1,8)
        drum(0,1.65,0,15.63,.37,ivory,1,8)
        for i in range(6):
            b(0,-2,7+i*.62,5.55,4.01-i*.34,.68,stone)
            b(0,1.93-i*.34,7+i*.62,5.63,.1,.76,ivory)
        for i in range(8):
            a=i*pi/4+pi/8
            x,z=7*cos(a),7*sin(a)
            drum(x,2,z,.79,1,metal,1,8)
            drum(x,3,z,.41,6.53,metal,.85,8)
            drum(x,9.45,z,.41,.81,metal,2.4,8)
            first=len(points)
            for j in (-1,1):
                bar(j*2.67,8.14,j*.94,10.06,6.47,.17,metal)
                for k in (0,1,2):
                    bar(j*2.67,8.18,j*(1.4+.4*k),10.08,6.47,.11,metal)
            if i!=1:
                for h in (2.16,3.37):
                    b(0,h,6.47,5.38,.16,.17,metal)
                for j in range(-5,6):
                    bar(j*.46,2.21,j*.46+.23,2.77,6.46,.088,metal)
                    bar(j*.46+.23,2.77,j*.46,3.39,6.46,.088,metal)
            b(0,10.16,7.86,5.96,.89,.24,metal)
            if i%2:
                # Lyre and pendant heart below the eaves.
                b(0,10.09,7.94,1.85,.94,.34,'bec5c9')
                for side in (-1,1):
                    bar(side*.34,10.99,side*.73,11.58,8.13,.14,metal)
                    bar(side*.73,11.58,side*.44,12.38,8.13,.14,metal)
                    disc(side*.44,12.38,8.14,.17,metal,.15,8)
                for k in (-1,0,1): b(k*.18,10.91,8.23,.055,1.36,.1,metal)
                if i==1:
                    b(0,8.75,7.82,.07,1.57,.1,metal)
                    for side in (-1,1): disc(side*.34,8.7,7.8,.43,gold,.19,10)
                    loft([(0,7.64,7.89,.06,.12),(0,8.68,7.89,1.49,.18)],gold)
            angle=pi/2-a-pi/8
            for j in range(first,len(points)):
                u,v,w=points[j]
                points[j]=(u*cos(angle)+w*sin(angle),v,w*cos(angle)-u*sin(angle))
        for y,r,h,c in [(10,17,.29,metal),(10.28,16.76,.86,roof),(11.13,17.6,.25,metal)]:
            loft([(0,y,0,r,r),(0,y+h,0,r,r)],c,8,pi/8)
        loft([(0,y,0,r,r) for y,r in [(11.37,17.4),(12.97,13),(14,6.22),(14.4,1.83)]],roof,8,pi/8)
        drum(0,14.19,0,2.53,.59,metal,1,8)
        drum(0,14.76,0,2.63,1.07,roof,.33,8)
        drum(0,15.77,0,.17,1.54,metal)
        dome(0,16.32,0,.53,.42,metal)
        for i in range(8):
            a=i*pi/4+pi/8
            for y,d,h in [(10.58,.33,1.87),(12.48,.21,.6)]:
                drum(8.44*sin(a),y,8.44*cos(a),d,h,metal,1,8)
            dome(8.44*sin(a),12.28,8.44*cos(a),.57,.38,metal)

        # Raised zinc seams trace the eight facets of the roof.
        for i in range(8):
            a=i*pi/4+pi/8
            loft([(r*cos(a),y,r*sin(a),.14,.14) for y,r in
                  [(11.37,8.75),(13.01,6.54),(14.04,3.16),(14.44,.93)]],metal,6)

    elif name == 'mende':
        # Mende-Brenoux is a low, exposed airfield with a paved strip.
        # Mark the threshold and apron instead of filling the skyline.
        rebuild()
        b(0,-3.49,-.62,32,3.57,21.43,'777575')
        for j in range(5):
            b(9.44+j*1.17,.09,5.09,.73,.027,6.42,'f6efdb')
        for j in range(2):
            b(11.57,.09,-5.7-j*3.2,.25,.034,1.81,'f6efdb')
        for x in (6.14,15.08):
            b(x,.09,0,.17,.036,20.18,'f4f0e2')
            for j in range(5):
                drum(x,.08,9.5-j*4.68,.34,.49,'deb662',1,8)
                drum(x,.57,9.5-j*4.68,.42,.14,ivory,1,8)
        b(-6,-3,-3,19.87,8.7,9,'b7c3c6')
        loft([(-6,5.6,-3,20.56,9.79),(-6,8.07,-3,.06,9.79)],'626975')
        b(-6,0,1.58,15.95,5.24,.4,ink)
        for side in (-1,1):
            b(-6+6.6*side,0,1.84,3.54,5.32,.37,'89969d')
            for j in (-1,0,1):
                b(-6+6.6*side+j,0,2.03,.12,5.36,.1,ivory)
                b(-6+6.6*side+j,3.29,2.13,.85,1.06,.1,glass)
            bar(-6+10.2*side,5.63,-6,8.06,1.98,.31,ivory)
        b(-6,4.97,1.92,16,.47,.28,'b85841')
        # Red and white checkerboard location panel on the hangar.
        for j in range(9):
            for k in range(2):
                b(-6+(j-4)*.68,5.65+.68*k,1.97,.68,.68,.17,ivory if (j+k)%2 else red)
        # Low-wing single-engine aircraft seen side-on.
        b(-5,1.25,4.96,9.5,1.13,1.36,ivory,.84)
        b(-5,1.51,4.96,9.18,.19,1.39,red)
        b(-2.87,2.36,4.96,2.92,1.08,1.26,glass,.59)
        b(-4.42,1.38,4.96,1.64,.18,9.22,ivory)
        b(-9.02,2.16,4.96,1.35,1.72,.38,red,.53)
        b(-9,2.55,4.96,1,.16,3.84,ivory)
        for x in [-7.87,-2.61]:
            bar(x+.46,1.47,x,.55,5.61,.14,slate)
            disc(x,.46,5.5,.44,ink,.26,10)
            disc(x,.46,5.74,.22,stone)
        bar(-.19,.47,-.19,3.28,5,.15,ink)
        drum(5.1,-3,1,.23,13.2,slate,1,8)
        for j in range(5):
            first=len(points)
            drum(0,0,0,1.52-.21*j,1.41,red if not j%2 else ivory,1-.21/(1.52-.21*j),10)
            for i in range(first,len(points)):
                u,v,w=points[i]
                points[i]=(5.08+1.4*j+v,9.89+u-.168*(j+v/1.41),1-w)

        # Threshold 12 sits near the north-west hangars at Mende-Brenoux.
        first=len(points)
        lettering('12',11.57,0,.15,4.18,ivory)
        for i in range(first,len(points)):
            u,v,w=points[i]
            points[i]=(u,w,.83-v)
        lettering('MENDE - BRENOUX',-6,5.01,2.12,5.26,ivory)
        for z in (.86,9.06):
            b(-4.42,1.55,z,1.62,.057,.77,red)
        b(-.12,1.72,4.98,.88,.42,.48,red)
        b(-2.94,2.33,5.61,.14,.95,.1,ivory)
        for side in (-1,1):
            for z in (-6.14,-4.05,-1.96,.13):
                b(-6+9.95*side,2.93,z,.12,1.36,1.77,'636d75')
                b(-6+10.02*side,3.5,z,.12,.12,1.76,ivory)

    elif name == 'albi':
        # Sainte-Cécile’s defensive silhouette. Round brick buttresses,
        # stepped bell tower and a pale carved porch on the long façade.
        rebuild()
        terra, russet='cf7856','a7533b'
        b(0,-6,0,23,19.43,8.72,terra)
        drum(10,-6,0,8.63,19.42,terra,1,10)
        for z in (-4.2,4.2):
            for i in range(6):
                x=-7.26+3.51*i
                drum(x,-4,z,1.83,17.92,russet,.8,10)
                drum(x,13.79,z,1.79,.61,terra,1,10)
                if z>0:
                    opening(x-1.72,5.36,4.41,1.39,6.1,russet)
                    b(x-1.72,5.36,4.65,.105,6.45,.14,terra)
        for y in (4.39,12.49,13.41):
            b(0,y,0,23.45,.34,9.27,russet)
            drum(10,y,0,8.9,.27,russet,1,10)
        b(-8.66,-3,0,7.99,24.34,8.31,russet)
        for i in range(3):
            y=19.45+i*3.58
            width=7.8-i*.84
            b(-8.66,y,0,width,3.61,width,terra)
            b(-8.66,y+3.44,0,width+.51,.34,width+.51,russet)
            for s in (-1,1):
                for t in (-1,1):
                    drum(-8.66+s*(width/2-.23),y,t*(width/2-.23),1.46,4.21,russet,.9,8)
                for z in [-1,1]:
                    b(-8.66+width*.5*s,y+.43,z,.21,2.32,1,ink)
                opening(-8.66+s*1.09,y+.4,width*.5,1.69,2,russet)
        for x in [-11.74,-5.58]:
            drum(x,-4,4.03,1.83,24.1,russet,1,10)
        for y in (1,5,9,13): opening(-8.66,y,4.25,2.12,2.61,terra)
        b(3.21,-4,5.71,5.54,11.21,2.71,ivory)
        opening(3.21,-.37,7.17,4.42,4.13,stone,wood)
        for s in [-1,1]:
            x=3.21+s*2.43
            b(x,-3,7,.82,10.87,1.2,ivory)
            b(x,7.86,7,1.07,3.29,1.35,ivory,.035)
            bar(x,6.07,3.21,8.94,7.17,.54,ivory)
        cross(3.21,8.64,7.25,.44,ivory)

        # The high bell chamber and trefoil stone screens above the baldachin.
        for j in (-1,1):
            x=-8.66+j*1.09
            for y,z in [(19.98,4.13),(23.56,3.71),(27.14,3.29)]:
                b(x,y,z,.13,2.41,.12,terra)
                b(x,y+1.79,z,1.24,.15,.15,terra)
            for k in range(3):
                x=3.21+j*(.45+.72*k)
                b(x,6.74,7.36,.15,1.91-.63*k,.19,ivory)
                disc(x,7.56-.41*k,7.4,.16,stone,.14,8)
        for i in range(5):
            a=(i-2)*pi/5
            first=len(points)
            opening(0,5.41,4.27,1.66,5.93,russet)
            b(0,5.42,4.52,.13,6.27,.16,terra)
            for k in range(first,len(points)):
                u,v,w=points[k]
                points[k]=(10+w*cos(a)+u*sin(a),v,w*sin(a)-u*cos(a))

        # The long brick nave reads as a horizontal wall across the Tarn.
        # Broaden the buttress rhythm and lower the bell tower a little.
        for i,(u,v,w) in enumerate(points):
            points[i]=(1.09*u,.89*v,w)
        for j in range(7):
            x=-13.21+j*4.06
            b(x,-4,6.22,4.08,4.99,2.93,'94513c')
            b(x,.88,6.22,4.09,.26,3.16,'dfb393')
            if j in (3,4,5): continue
            opening(x,-2.14,7.73,2.96,1.6,'cc8058','642f29')

    elif name == 'capitole':
        # Place du Capitole. Eight rose marble columns at piano nobile
        # level, iron balcony and an ochre medallion over the entrance.
        rebuild()
        pink, marble='cc8466','a85346'
        b(0,-4,0,32,15.48,8.56,pink)
        for y in (3.62,8.44,11.14):
            b(0,y,0,32.4,.34,9.21,ivory)
        for s in (-1,1):
            for j in range(4):
                x=s*(8.07+2.18*j)
                opening(x,-.11,4.31,1.69,2.59,ivory,glass)
                opening(x,4.41,4.32,1.56,2.86,ivory,glass)
                b(x,8.97,4.33,1.3,1.48,.21,ivory)
                b(x,9.12,4.5,1.04,1.15,.12,glass)
                b(x,4.42,4.59,.096,3.33,.16,ivory)
            # Shallow end pediments flank a nearly level slate roof.
            x=12.56*s
            b(x,11.43,0,6.89,.55,8.62,ivory)
            loft([(x,11.91,0,6.8,8.72),(x,13.22,0,.2,8.72)],pink)
            for k in (-1,1):
                bar(x+3.46*k,11.95,x,13.39,4.49,.27,ivory,.36)
            disc(x,12.36,4.49,.57,ivory)
            disc(x,12.36,4.62,.39,stone)
            for j in range(4):
                xx=s*(8.07+2.18*j)
                b(xx+1.03*s,.21,4.5,.35,10.93,.51,ivory)
                for y in (4.11,8.37): b(xx,y,4.71,1.63,.19,.52,'65615f')
            for z in (-2.67,0,2.67):
                for y in (1,5,9):
                    b(16*s,y,z,.27,1.79,1.19,glass)
        b(0,11.49,-.26,32.13,1.31,7.94,'66655f',.82)
        b(0,-2,4.53,14,14.37,1.08,pink)
        for i in range(-3,4):
            x=i*1.89
            opening(x,0,5.08,1.77,2.67,ivory,wood)
            opening(x,4.46,5.08,1.48,4.73,ivory,glass)
        for j in range(8):
            x=(j-3.5)*1.89
            drum(x,3.88,5.61,.55,6.73,marble,.8,10)
            for y in (3.75,4.11,10.37,10.69):
                b(x,y,5.61,.81,.31,.89,ivory)
        for y,h,w in [(3.49,.47,14.36),(10.95,.36,14.56),(11.31,1.52,14.2),(12.82,.31,14.71)]:
            b(0,y,5.18,w,h,2.17,ivory)
        b(0,11.36,6.32,13.75,1.37,.18,'6c4a3d')
        b(0,3.52,6.32,7.56,.36,1.25,stone)
        b(0,4.98,6.79,7.68,.17,.23,ink)
        for j in range(-11,12):
            b(j*.34,3.89,6.81,.08,1.18,.13,ink)
            if j%3==0: disc(j*.34,4.42,6.93,.19,gold,.12,8)
        for s in (-1,1):
            bar(0,15.49,s*6.66,13.12,5.63,.47,ivory,.71)
            b(s*5.45,13,5.47,.94,1.03,.78,stone,.53)
            dome(s*5.45,14,5.47,.63,.53,ivory)
        disc(0,13.82,6.31,1.33,ivory)
        disc(0,13.82,6.44,1.11,marble)
        lettering('RF',0,13.46,6.65,1.43,gold)
        # French tricolour over the balcony, set in front of the columns.
        for j,c in enumerate((blue,ivory,red)):
            b((j-1)*.84,5.32,6.41,.84,3.89,.18,c)
        # Gilt lettering and the carved allegories descending from the pediment.
        lettering('CAPITOLIUM',0,11.48,6.48,7.63,gold)
        for side in (-1,1):
            for i in range(2):
                x=side*(2.14+i*1.43)
                bar(x,13.07,x-side*.21,14.18-.46*i,6.02,.52,stone,.71)
                disc(x-side*.24,14.37-.46*i,6.18,.27,ivory,.29,10)
                bar(x,13.88-.36*i,x+side*.88,13.27,6.26,.19,ivory)

        # Match the wide, low proportions of the municipal palace.
        for i,(u,v,w) in enumerate(points): points[i]=(u*1.04,v*.72,w)

    elif name == 'pau':
        # Viewed from the Gave, the two pale towers are on the left,
        # the brick keep on the right, with a steep run of dormers between.
        rebuild()
        chalk, cap='eee8d8','484249'
        b(0,-6,0,26,8.35,10,'bcb4a8')
        b(0,2.34,0,26.34,.27,10.36,ivory)
        b(0,2.59,0,24,9.79,8.66,chalk)
        for y in (4.72,7.63,11.98): b(0,y,0,24.56,.38,9.23,ivory)
        loft([(0,12.31,0,24.95,9.45),(0,17.92,0,20,.16)],cap)
        for x in (-5.61,-2.16,1.29,4.74):
            for y in (2.92,5.51,8.64):
                b(x,y,4.4,1.46,1.9,.26,'c1ae95')
                b(x,y+.13,4.57,1.16,1.66,.14,'453c35')
                b(x,y,4.68,.14,1.94,.11,ivory)
                b(x,y+1.18,4.68,1.25,.13,.11,ivory)
            dormer(x,12.31,3.98,2.34,chalk)
            for sign in (-1,1):
                b(x+sign,12.3,4.65,.21,2.85,.24,ivory)
                drum(x+sign,15.14,4.65,.34,1.38,stone,.03,8)
            drum(x,15.79,3.98,.49,1.45,stone,.07,8)
        for i in range(-9,10): b(i*.76,11.66,4.53,.39,.61,.59,stone,.71)
        for x,z,h,c in [(-10.33,2.8,18,chalk),(-10.33,-2.67,16.79,chalk),(9.9,1.48,18.48,'ac644b')]:
            b(x,2.46,z,5.41,h-2.46,5.16,c)
            b(x,h-.41,z,6.11,.45,5.91,stone)
            if x<0:
                b(x,h,z,6.56,4.81,6.36,cap,.05)
                drum(x,h+4.8,z,.21,.97,'a68964',1,8)
            else: battlement(x,h,z,5.41,5.16,c)
            for j in range(6):
                b(x-2.14+j*.85,h-1.11,z+2.72,.39,.76,.61,stone)
                b(x-2.81,h-1.11,z-2.14+j*.85,.52,.76,.39,stone)
            for y in (3.4,6.74,10.08,13.42):
                b(x,y,z+2.63,1.39,2.19,.25,'4b4240')
                b(x,y+2.11,z+2.74,1.83,.24,.31,stone)
                b(x-2.71,y,z,.23,2.19,1.41,'4b4240')
                b(x-2.79,y+2.11,z,.34,.24,1.8,stone)

        # Tall pale chimney stacks and diagonal lead flashing on both towers.
        for x in (-4.17,3.03):
            b(x,15.4,-.54,1.69,4.73,1.18,chalk)
            b(x,19.86,-.54,1.93,.36,1.44,stone)
            for j in (-1,1): b(x+.44*j,20.18,-.54,.48,.62,.56,brick)
        for z,h in [(2.8,18),(-2.67,16.79)]:
            for j in (-1,1):
                for k in (-1,1):
                    loft([(-10.33+3.26*j,h,z+3.19*k,.16,.16),
                          (-10.33+.14*j,h+4.83,z+.15*k,.16,.16)],'827979')
        # French flag over the red keep.
        drum(9.9,18.42,1.48,.13,5.21,ink,1,8)
        for i,c in enumerate((blue,ivory,red)):
            b(10.39+i*.96,21.32,1.48,.97,2.01,.12,c)

    elif name == 'portet':
        # A standalone summit stone. The approach tunnel is a separate
        # road feature 1,056 m back down the pass.
        rebuild()
        granite, plaster, enamel='81786f','e9e3ce','ad3226'
        b(0,-3,0,6.69,3.54,3.5,granite)
        b(0,.52,0,6.71,.34,3.54,'b5ada2',.94)
        b(0,.84,0,6.12,4.35,3.11,plaster)
        b(0,5.18,0,6.27,.68,3.23,enamel)
        loft([(0,5.84,0,6.27,3.23),(0,6.37,0,5.91,3.15),
              (0,6.75,0,5.17,3.09),(0,6.96,0,3.66,3.01)],enamel)
        for j in (-1,1):
            # Two-sided enamel plaque with rivets and a Pyrenean ridge.
            first=len(points)
            b(0,1.08,1.57,5.71,3.87,.14,'4c4a43')
            b(0,1.19,1.64,5.53,3.65,.11,ivory)
            for x in (-2.54,2.54):
                for y in (1.41,4.62): disc(x,y,1.697,.096,granite,.061,10)
            lettering('COL DE PORTET',0,4.04,1.72,4.78,ink)
            b(0,3.74,1.73,4.87,.082,.052,enamel)
            lettering('2215 m',0,2.24,1.72,4.53,ink)
            lettering('SAINT-LARY',0,5.59,1.65,4.06,ivory)
            ridge=[(-2.01,1.43),(-1.32,1.79),(-.86,1.58),(-.18,2.01),
                   (.47,1.52),(1.13,1.81),(1.84,1.43)]
            for (x,y),(u,v) in zip(ridge,ridge[1:]):
                bar(x,y,u,v,1.74,.092,'616b6b',.064)
            if j<0:
                for i in range(first,len(points)):
                    u,v,w=points[i]
                    points[i]=(-u,v,-w)
        for side in (-1,1):
            for i in range(3):
                b(side*3.07,1.28+i*1.12,0,.06,.29,1.7,'c6bcaa')

    elif name == 'laruns':
        # Laruns has three arches and grey shutters behind the marble
        # fountain, whose square pedestal supports a fluted bowl.
        rebuild()
        stucco, stonework = 'eeead8','c9bfb1'
        for x,w,h in [(-8.11,7.76,9.51),(3.89,16.24,8.69)]:
            b(x,-4,-1.88,w,h+4,7.61,stucco)
            b(x,h-.32,-1.88,w+.34,.33,7.96,stonework)
            loft([(x,h,-1.88,w+.63,8.22),(x,h+3.68,-1.88,w-5.67,.24)],'4e4c4a')
            for j in range(3):
                u=x+(j-1)*w*.31
                opening(u,-.19,2,w*.25,2.43,stonework,'36302d')
                b(u,.09,2.21,.17,3.11,.11,'8a7564')
                b(u,2.66,2.21,w*.25,.19,.09,stonework)
                b(u,5.26,1.99,1.53,2.24,.23,glass)
                b(u,5.31,2.16,.11,2.25,.08,ivory)
                b(u,6.56,2.16,1.57,.14,.08,ivory)
                for k in (-1,1):
                    b(u+k*.99,5.23,2.03,.44,2.38,.22,'92948f')
                b(u,4.98,2.17,1.71,.32,.49,wood)
                for k in (-1,0,1):
                    drum(u+k*.48,5.28,2.22,.58,.29,red if k else pine,.87,6)
        for x in (1,6.87): b(x,10.37,-2,.81,3.09,.89,ivory)
        for y,d,h,c in [(-2,6.11,2.31,'988e82'),(.31,5.73,.27,stonework),
                         (.58,5.1,.29,ivory),(.87,4.65,.63,stonework),(1.49,4.81,.18,ivory),
                         (1.66,4.34,.06,'648d8c')]:
            drum(-2.66,y,6.4,d,h,c,1,12)
        for y,w,h,c,t in [(1.57,2.02,.58,stonework,.71),(2.14,1.64,2.11,ivory,1),
                          (4.23,2.06,.25,stonework,1),(4.48,2.03,.61,ivory,.52)]:
            b(-2.66,y,6.4,w,h,w,c,t)
        b(-2.66,2.69,7.23,1.09,1.08,.14,stonework)
        disc(-2.66,2.26,7.21,.22,ink)
        bar(-2.66,2.23,-2.66,1.66,7.66,.061,'a3c6c8')
        drum(-2.66,5.06,6.4,.51,.79,ivory,3.8,12)
        drum(-2.66,5.83,6.4,2.09,.21,ivory,1,12)
        for i in range(12):
            a=i*pi/6
            loft([(-2.66+r*sin(a),h,6.4+r*cos(a),.12,.12) for h,r in [(5.18,.34),(5.86,.97)]],stonework,6)

        # Match the café terraces and shuttered fronts off the fountain square.
        lettering('MAIRIE',3.89,7.91,2.22,3.06,'52453b')
        for x in (-9.48,7.63):
            drum(x,-.34,5.58,.13,3.87,wood,1,8)
            drum(x,3.31,5.58,4.43,.93,'b44432' if x<0 else 'ede0b9',.09,8)
            drum(x,1.22,5.58,1.89,.16,'af8260',1,12)
            for side in (-1,1):
                u=x+1.41*side
                b(u,.69,5.58,.81,.17,.89,wood)
                b(u+.39*side,.81,5.58,.12,.91,.93,wood)
                for k in (-1,1): b(u,-.24,5.58+.33*k,.57,.97,.11,ink)
        for x in (-1.18,1.13):
            b(x,3.29,2.15,.11,1.74,.41,slate)

    elif name == 'libourne':
        # Limestone wine estate with a lower, longer cellar and a
        # shallow mansard pavilion. The vine rows lead up to the cellar.
        rebuild()
        limestone='e9d8b8'
        b(-3,-4,-1.06,17.71,11.16,7.43,limestone)
        loft([(-3,7.14,-1.06,18.46,8.11),(-3,9.12,-1.06,16.1,.24)],'83533d')
        for j in range(7):
            x=-10.64+j*2.52
            if j not in (2,3,4): b(x,.12,2.72,1.12,2.32,.19,wood)
            b(x,4.58,2.72,1.16,1.77,.19,glass)
            b(x,4.42,2.81,1.57,.24,.18,ivory)
        b(-3,3.68,2.68,17.79,.24,.41,ivory)
        opening(-3,0,2.93,4.56,2.67,stone,wood)
        for x in (-4.53,-3.76,-3,-2.24,-1.47):
            b(x,0,3.14,.11,2.98,.1,'461f1e')
        b(8.73,-5,-.63,7.88,15.13,8.42,limestone)
        loft([(8.73,10.08,-.63,8.61,9.07),(8.73,13.24,-.63,7.25,7.89),(8.73,14.61,-.63,3.18,.21)],'524e50')
        for y in (3.19,6.38,9.77): b(8.73,y,-.63,8.14,.26,8.77,ivory)
        for x in (6.34,8.73,11.12):
            for y in (.49,3.94,7.12):
                b(x,y,3.64,1.24,2.03,.2,glass)
                b(x,y,3.77,.12,2.03,.1,ivory)
            dormer(x,10.33,3.68,1.19,ivory)
        for x in (-10.75,-7.41,7.4,10.74):
            for j in range(4):
                z=5.28+j*1.26
                b(x,-1,z,.14,2.53,.14,wood)
                drum(x,.49,z,1.58,.89,'728739' if j%2 else '597633',.81,7)
                for k in (-1,1): drum(x+k*.4,.47,z+.46,.29,.49,'593246',1.45,6)
        # Leave a path to the cellar between two stacks.
        for x in (-4.61,2.51):
            loft([(x,y,8.06,d,d) for y,d in [(-1,2.38),(1,3),(3,2.44)]],wood,12)
            for y,w in [(.42,2.97),(2.69,2.63),(1.44,2.99)]:
                drum(x,y,8.06,w,.19,ink,1,12)
            drum(x,3,8.06,2.29,.1,'a46439',1,12)

        # Limestone voussoirs and wrought-iron fittings around the cellar doors.
        arch(-3,2.67,3.17,2.24,.26,ivory,.29)
        b(-3,4.56,3.29,.44,.61,.29,ivory,1.49)
        for side in (-1,1):
            for y in (.63,2.41):
                b(-3+side*1.09,y,3.27,1.48,.12,.12,ink)
                disc(-3+side*.44,y+.06,3.29,.14,ink,.11,8)
        for x in (-10.75,-7.41,7.4,10.74):
            for y in (.52,1.34): b(x,y,7.14,.09,.09,3.92,slate)
            for i in range(3):
                b(x,.91,5.91+1.26*i,.91,.47,.76,'6c8139')
        for x in (6.34,8.73,11.12):
            for y in (.49,3.94,7.12):
                b(x,y+1.39,3.79,1.24,.13,.09,ivory)
                b(x,y+2.03,3.73,1.59,.18,.39,ivory)
