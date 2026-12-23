"""Close foliage and fractured stone for the open world terrain."""
from pathlib import Path
import sys
from math import cos, sin, tau

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import points, face, loft, save, export

# Closed lobes. The white upper planes accept the landscape's instance
# pigment, including seasonal recolouring. The undersides retain deep shade.
def lobe(x, y, z, a, r, w, rise, drop, shade, outer):
    c, s = cos(a), sin(a)
    k = len(points)
    for u, h, v in [(0, 0, 0), (.49, .08*drop, 1),
                    (1, -drop, .12), (.64, -.32*drop, -1),
                    (.23, rise, .08), (.54, -drop-.17, 0)]:
        points.append((x+c*r*u-s*w*v, y+h, z+s*r*u+c*w*v))
    for j in range(4):
        b = k+(j+1)%4
        face((k+j, b, k+4), 'ffffff' if outer or j != 2 else shade)
        face((b, k+j, k+5), shade)


# A wind-bent trunk with overlapping, drooping sprays and open windows.
loft([(0,-1,0,.49,.42),(.24,6,.1,.24,.21),(.46,11.9,.13,.07,.07)],'63422f',5)
for tier in range(5):
    h = 2.36+tier*1.99
    r = 2.28-tier*.27
    for j in range(4):
        a = tier*2.39+j*tau/4+.13*cos(tier*4+j)
        lobe(.035*h,h+.68*sin(a*2.71),.011*h,a,r*(1+.19*cos(a)),r*.51,
             2.13+.48*cos(2*a),.35+.24*r,'6a4928',j!=2)
loft([(.41,10.3,.12,1.63,1.30),(.55,12.86,.13,.08,.07)],'ffffff',5,.7)
save('wind-larch')

# Slim spires with a split leader and deep greens between the tufts.
loft([(0,-.8,0,.39,.39),(0,3.8,0,.23,.22)],'633d2c',5)
loft([(0,.96,0,.75,.67),(0,3,0,1.44,1.24),(.08,6.6,0,1.06,1.04),
      (.19,9.82,.05,.09,.08)],'ffffff',6,.15)
for tier in range(6):
    h = 1.31+tier*1.12
    for j in range(3):
        a = 1.45*tier+j*tau/3
        r = (1.07-.018*(tier-1)**2)*(.95+.073*sin(3.43*a))
        lobe(.026*tier,h+.43*cos(a),0,a,r,r*.48,2.69+.36*sin(a),
             .08,'344d2b',j!=2)
save('cypress')

# A single wedge with a broken, sloping crown. Deep skirt embeds into
# the bank. Offset groups of these follow one fracture along the slope.
for i in range(6):
    a = tau*i/6
    points.append((.92*cos(a),-1.22,.84*sin(a)))
for x,y,z in [(1,.26,.02),(.48,.71,.65),(-.58,.81,.76),
              (-.87,.52,.06),(-.37,.35,-.73),(.32,.23,-.81)]:
    points.append((x,y,z))
for i in range(6):
    j=(i+1)%6
    face((i,i+6,j),'ffffff')
    face((j,i+6,j+6),'ffffff')
for i in range(1,5):
    face((6,7+i,6+i),'ffffff')
    face((0,i,i+1),'514657')
save('rock-shelf')
export('ride-slopes','slope-models')
