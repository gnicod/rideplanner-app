"""Road rider accessories in metres. The bidon pivots at the neck grip."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import box, loft, save, export

ink, pearl, rubber, ember = '1c2b42', 'ecf5f7', '233047', 'ff512c'
loft([(0,h,0,w,w) for h,w in [(-.15,.058),(-.142,.07),(-.052,.07),
      (-.041,.061),(-.024,.061),(-.012,.07),(.017,.07)]],pearl,12)
for h in [-.135,-.084,-.076]:
    loft([(0,h,0,.071,.071),(0,h+.005,0,.071,.071)],ember,12)
loft([(0,.017,0,.073,.073),(0,.031,0,.073,.073),(0,.04,0,.037,.037)],ink,12)
loft([(0,.04,0,.015,.015),(0,.053,0,.023,.023),(0,.058,0,.022,.022)],ember,8)
save('bidon',.38)

# Ribbed tail light and its slotted seat-post clamp.
loft([(0,-.035,0,.043,.039),(-.004,.008,0,.047,.045),(-.001,.036,0,.042,.04)],rubber,8)
box(-.028,-.032,0,.021,.063,.029,ink)
for j in range(4):
    box(-.042,-.03+j*.015,0,.013,.012,.023,ember)
    box(-.05,-.027+j*.015,0,.005,.006,.017,'ffb672')
save('rear-light',.38)

# Back-facing diffuser and inlaid exhaust ports across the helmet's crown.
for i in [-2,-1,0,1,2]:
    y=.107-.0095*i*i
    z=.042*i
    loft([(-.037,y-.018,z,.147,.019),(-.026,y+.003,z,.121,.015),
          (-.019,y+.006,z,.088,.011)],ink)
for side in [-1,1]:
    box(-.136,.01,.039*side,.066,.029,.03,ink,.86)
    box(-.17,.016,.039*side,.006,.011,.024,'a8c9dd')
save('helmet-vents',.38)

# The three sewn channels of a jersey, in the inclined plane of the back.
for i in [-1,0,1]:
    loft([(0,-.032,.073*i,.126,.069),(-.009,.008,.073*i,.139,.075),
          (0,.026,.073*i,.135,.071)],'ec372a')
    box(.065,.012,.073*i,.01,.015,.069,'f2f1ec')
    box(-.047,.015,.073*i,.015,.011,.054,ink)
save('pockets',.38)
export('ride-rider','rider-accessories')
