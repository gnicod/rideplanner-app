"""Blender kit for soaring birds. Run blender --background --factory-startup --python tools/ride-birds.py."""
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import export, face, loft, points, save

# Forward is local -Z. Blender and Terrae use the same baked plumage.
# A distinct trailing edge, tail and primaries keep the bank readable.
quill, umber, wax = '3c3537', 'a37548', 'eab956'

def panel(a,b,c,d,ink):
    n=len(points)
    points.extend([a,b,c,d])
    face((n,n+1,n+2),ink)
    face((n,n+2,n+3),ink)

for sea in [False, True]:
    feather = 'fff7df' if sea else '694937'
    loft([(0,-.093,-.012,.094,.36),(0,0,-.06,.185,.58),
          (0,.082,-.036,.10,.41)],feather,5)
    loft([(0,-.014,-.31,.116,.14),(0,.064,-.336,.14,.18),
          (0,.11,-.32,.067,.088)],feather if sea else umber,5)
    n=len(points)
    points.extend([(-.036,.064,-.39),(.036,.064,-.39),(0,.012,-.405),(0,.025,-.49)])
    face((n,n+1,n+3),wax)
    face((n+1,n+2,n+3),wax)
    face((n+2,n,n+3),wax)
    for s in [-1,1]:
        panel((0,0,.1),(.06*s,.013,.1),(.19*s,.038,.49),(0,.025,.44),feather if sea else umber)
        # Wing sections at the shoulder, elbow, wrist and outer flight feathers.
        outline = [(0,.04,-.23,.16),(.38,.095,-.205,.18),(.66,.16,-.28,.045),(.95,.075,.016,.115)] if sea else [
            (0,.045,-.2,.19),(.42,.088,-.195,.25),(.76,.12,-.24,.19),(.99,.156,-.18,.13)]
        for j in range(len(outline)-1):
            x,y,a,b=outline[j]
            u,v,c,d=outline[j+1]
            m=(x*s,y+.025,b*.62+a*.38)
            p=(u*s,v+.025,d*.62+c*.38)
            panel((x*s,y,a),(u*s,v,c),p,m,quill if sea and j==2 else feather)
            panel(m,p,(u*s,v-.037,d),(x*s,y-.037,b),quill if j==2 or not sea else feather)
        x,y,a,b=outline[-1]
        if sea:
            n=len(points)
            points.extend([(s*x,y,a),(s*x,y-.037,b),(1.085*s,.021,.184)])
            face((n,n+1,n+2),quill)
        else:
            for i in range(5):
                z=a+(b-a)*i/5
                t=1.16+.047*(2-abs(i-2))
                panel((s*.96,y,z),(t*s,.235,z-.034+.033*i),
                      (t*s,.22,z+.004+.033*i),(.966*s,y-.024,z+.081),quill)
    save('gull' if sea else 'raptor',3)

export('ride-birds','soaring-birds')
