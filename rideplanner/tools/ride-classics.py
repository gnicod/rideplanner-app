"""Build the two Belgian landmark collections and their lightweight distance meshes.
Run from rideplanner with blender -b --factory-startup -P tools/ride-classics.py
"""
from math import sin, cos, pi, tau, radians
from pathlib import Path
import sys
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ride_mesh import box, loft, points, save, export, palette

# The road faces local +Z, heights are in Y. Only the meshes go in the ride.
slate, lead, shadow = '41516a', '687990', '242533'
lime, stone, sand, trim = 'f7e6be', '938980', 'c5b39a', 'ffedca'
oak, wood, honey, gold = '492e31', '895039', 'c6834d', 'f7b735'
brick, fired, tile = 'a74631', 'ca5930', 'ec8244'
fir, jade, blue, glass = '154638', '287265', '4b8aa3', '203446'
near = True


def beam(a, b, w, ink, depth=None):
    """Prismatic joinery with a true rectangular section, including horizontal members."""
    p, q = Vector(a), Vector(b)
    axis = (q-p).normalized()
    normal = Vector((0,0,1)) if abs(axis.z)<.96 else Vector((1,0,0))
    u = axis.cross(normal).normalized()
    v = u.cross(axis)
    i = len(points)
    box(0,0,0,w,1,depth or w,ink)
    for k in range(i,len(points)):
        x,y,z = points[k]
        points[k] = tuple((q if y else p)+u*x+v*z)


def roof(w,h,d,rise,ink=slate,x=0,z=0):
    loft([(x,h,z,w,d),(x,h+rise,z,.15,d)],ink)
    if near:
        for i in (-1,1):
            beam((x+i*w/2,h,z),(x,h+rise,z),.16,lead if ink==slate else tile,d+.12)
        box(x,h+rise-.05,z,.26,.17,d+.3,lead if ink==slate else tile)


def pane(x,y,z,w=1,h=1.5,shutters=False):
    box(x,y,z,w,h,.12,glass)
    if not near:
        return
    box(x,y+h*.54,z+.067,w*.87,h*.4,.04,blue)
    box(x,y,z+.09,.075,h,.075,trim)
    box(x,y+h*.54,z+.095,w,.09,.08,trim)
    box(x,y-.13,z,w+.35,.15,.41,sand)
    box(x,y+h,z,w+.25,.14,.26,trim)
    if shutters:
        for sign in (-1,1):
            box(x+sign*w*.74,y,z,w*.42,h,.16,jade)
            for dy in (.21,h-.3):
                box(x+sign*w*.74,y+dy,z+.09,w*.46,.1,.07,fir)


def arch(x,y,z,w,h,ink):
    r=w/2
    rings=[(x,y,z,w,.16),(x,y+h-r,z,w,.16)]
    for i in range(1,6):
        a=i*pi/10
        rings.append((x,y+h-r+r*sin(a),z,max(.04,w*cos(a)),.16))
    loft(rings,ink)


def portal(x,z,w,h,ink):
    arch(x,.12,z,w+.55,h+.275,sand)
    arch(x,.12,z+.1,w,h,shadow)
    arch(x,.14,z+.13,w*.87,h-.12,ink)
    if near:
        box(x,.15,z+.22,.09,h-.14,.06,oak)
        box(x,h+.22,z,.4,.32,.56,trim,.85)
        for side in (-1,1):
            for dy in (.55,h*.58):
                box(x+side*w*.29,dy,z+.235,w*.26,.09,.07,shadow)
            for i in range(int((h-w/2)/.52)):
                box(x+side*(w/2+.14),.12+i*.52,z,.29,.47,.29,trim)


def base(w,d,h,c):
    box(0,-3,0,w+.18,3.55,d+.18,stone if c!=brick else oak)
    box(0,.52,0,w,h-.52,d,c)
    if near:
        box(0,.49,0,w+.29,.17,d+.29,sand)
        for i in (-1,1):
            for j in (-1,1):
                for k in range(int((h-.7)/.5)):
                    box(i*(w/2-.14),.7+k*.5,j*(d/2-.14),.51 if k%2 else .37,.45,.37 if k%2 else .51,sand)


def side_lights(x,zs,y,h):
    for sign in (-1,1):
        for z in zs:
            box(sign*x,y,z,.13,h,.94,glass)
            if near:
                box(sign*x,y+h,z,.24,.14,1.22,trim)
                box(sign*x,y-.13,z,.3,.14,1.16,sand)
                box(sign*(x+.07),y,z,.07,h,.085,trim)


def pennant(x,y,z):
    box(x,y,z,.09,2.13,.09,oak)
    for i,c in enumerate([shadow,gold,'da3534']):
        box(x+.25+i*.5,y+1.24,z,.505,.83,.06,c)


def fermette():
    base(8,7,5.45,stone)
    box(0,3.1,0,8.16,2.38,7.18,lime)
    loft([(0,5.45,0,8,7.1),(0,8.45,0,.16,7.1)],lime)
    roof(9,5.33,7.95,3.55)
    box(2.42,6,-1.8,.72,2.87,.82,brick)
    box(2.42,8.72,-1.8,.91,.2,1.03,sand)
    for i in (-1,1):
        for y in (3.03,5.36):
            box(0,y,i*3.59,8.3,.22,.21,oak)
        for x in (-3.95,-1.31,1.31,3.95):
            box(x,3.1,i*3.6,.18,2.32,.19,oak)
        box(0,3.09,i*3.6,.2,5.17,.23,oak)
        if near:
            for j in (-1,1):
                beam((j*.1,5.52,i*3.6),(j*1.98,6.99,i*3.6),.17,oak)
                beam((j*.1,3.14,i*3.6),(j*1.28,5.33,i*3.6),.17,oak)
                box(i*4.08,3.1,j*2.9,.13,2.3,.17,oak)
            box(0,6.94,i*3.6,4,.17,.22,oak)
        for y in (1,3.58):
            pane(i*2.6,y,3.61,1.04,1.35,True)
        if near:
            box(i*2.6,3.26,3.82,1.37,.23,.35,wood)
            for j in range(7):
                box(i*2.6+(j-3)*.17,3.48,3.82,.19,.17+.08*(j%2),.23,['cf3546',gold,'da6874'][j%3],.65)
    side_lights(4.09,[-1.8,0,1.8],3.64,1.22)
    side_lights(4.03,[-1.8,1.8],1.13,1.36)
    portal(0,3.58,1.55,2.57,fir)


def keep():
    base(8,6,9,stone)
    roof(8.7,8.98,6.85,3.8)
    portal(0,3.1,3.2,4.52,wood)
    for x in (-1.84,0,1.84):
        pane(x,6.3,3.06,.87,1.83)
    for side in (-1,1):
        x=side*4.12
        def tower(y,h,a,b,c):
            loft([(x,y,2.53,a,a),(x,y+h,2.53,b,b)],c,12 if near else 8)
        tower(-3,13.4,4.1,3.45,sand)
        tower(9.46,.92,3.57,4.03,stone)
        tower(10.36,5.4,4.45,.1,slate)
        tower(15.68,.37,.31,.15,gold)
        if near:
            for i in range(12):
                a=tau*i/12
                box(x+1.94*sin(a),9.2,2.53+1.94*cos(a),.31,.91,.35,sand)
            for y in (2,5.1,7.98):
                box(x,y,4.49-.022*y,.25,1.08,.22,shadow)
                box(x+side*(1.96-.022*y),y,2.53,.22,1.08,.25,shadow)
            for i in range(5):
                box(x-side*1.03,1.2*i+1,4.15,.42,.25,.13,stone)
    if near:
        for i in range(8):
            box(0,.46+i*.4,3.28,2.57,.055,.09,oak)
    pennant(0,12.8,1.1)


def chapel():
    base(6.7,9,5.7,sand)
    roof(7.5,5.65,9.85,4.24)
    side_lights(3.41,[-3,-.93,1.14,3.21],1.45,3.16)
    for i in (-1,1):
        if near:
            for z in (-4,-2,0,2,4):
                loft([(3.58*i,-2,z,.86,.54),(3.36*i,4.16,z,.38,.54)],stone)
        arch(2.47*i,1.54,4.53,.73,3.22,glass)
    box(0,-2,4.1,3.84,11.94,3.48,stone)
    portal(0,5.86,1.82,3.1,oak)
    for y in (3.91,7,9.85):
        box(0,y,4.1,4.16,.22,3.83,sand)
    for x in (-.6,.6):
        arch(x,7.55,5.89,.81,1.94,shadow)
        if near:
            for j in range(5):
                box(x,7.65+j*.25,6,.83,.09,.12,wood)
    if near:
        for i in range(12):
            a=tau*i/12
            beam((.8*sin(a),5.58+.8*cos(a),5.99),(.8*sin(a+pi/6),5.58+.8*cos(a+pi/6),5.99),.15,gold)
        box(0,5.5,6,.078,.66,.08,shadow)
        beam((0,5.55,6),(.48,5.21,6),.085,shadow)
    loft([(0,10,4.1,4.69,4.07),(0,11.42,4.1,2.1,2.1)],slate)
    loft([(0,y,4.1,w,w) for y,w in [(11.4,2.14),(12.48,2.14),(12.58,3.02),(13.55,3.38),(14.43,2.76),(15.68,1.02),(17.92,.1)]],slate,10)
    if near:
        for i in range(8):
            a=tau*i/8
            box(sin(a),11.42,4.1+cos(a),.14,1.05,.14,sand)
    box(0,17.74,4.1,.12,1.72,.12,gold)
    box(0,18.79,4.1,1.12,.13,.13,gold)


def hoeve():
    base(10.6,6,4.74,brick)
    loft([(0,4.7,0,11.33,6.8),(0,7.48,0,10.6,.19)],fired)
    box(0,7.4,0,10.82,.21,.24,tile)
    box(0,-2,2.34,4.78,9.76,3.5,brick)
    portal(0,4.12,3.57,4.75,fir)
    box(0,5.54,2.34,4.95,.18,3.66,trim)
    loft([(0,7.7,2.34,5.5,4.24),(0,10.54,2.34,1.94,1.34)],slate)
    box(0,10.46,2.34,1.7,1.28,1.09,lime)
    roof(2.12,11.68,1.55,1.16,x=0,z=2.34)
    for i in (-1,1):
        pane(i*3.85,1.54,3.06,.92,1.43,True)
        if near:
            beam((i*.19,.73,4.39),(i*1.49,3.38,4.39),.15,jade)
            for z in (-1.85,0,1.85):
                box(i*5.31,1.75,z,.12,1.15,.32,shadow)
    for i in (-1,0,1):
        arch(i*.99,6.16,4.13,.53,.85,shadow)
        box(i*.43,10.84,2.91,.24,.44,.12,shadow)
    if near:
        for j in range(1,6):
            for i in (-1,1):
                box(i*4.04,4.65+j*.42,3.42-j*.5,2.79,.084,.13,tile)


def estaminet():
    base(7.36,7.8,6.8,brick)
    roof(7.41,6.77,7.76,4.5,fired)
    for side in (-1,1):
        for i in range(7):
            w=7.6-i*1.09
            box(0,6.53+i*.78,side*3.98,w,.82,.39,brick)
            box(0,7.26+i*.78,side*3.98,w+.19,.14,.5,sand)
        for y in (3.54,6.46):
            box(0,y,side*3.96,7.62,.21,.32,trim)
        pane(side*2.03,.82,3.98,1.87,2.14)
        pane(side*1.08,7.35,4.19,.82,1.42)
        box(0,9.68,side*4.16,.59,.78,.12,glass)
    for x in (-2.32,0,2.32):
        pane(x,4.12,4,1.19,1.74)
    side_lights(3.73,[-2.65,-.65,1.35],4.12,1.74)
    portal(0,3.97,1.42,2.94,jade)
    for i in range(13 if near else 1):
        x,w=((i-6)*.52,.519) if near else (0,6.76)
        c=trim if i%2 else 'b52d29'
        loft([(x,2.61,5.31,w,.21),(x,3.41,4.07,w,.21)],c)
        box(x,2.32,5.31,w,.34,.11,c)
    if near:
        # Projecting enamel sign with a tiny gold bicycle.
        box(3.27,5.55,5.32,.1,.12,2.72,shadow)
        box(3.27,4.18,5.96,.21,1.32,1.95,fir)
        for j in (-1,1):
            x=3.4+j*.13-.13
            for z in (5.46,6.46):
                for i in range(10):
                    a=tau*i/10
                    beam((x,4.58+.284*sin(a),z+.284*cos(a)),(x,4.58+.284*sin(a+tau/10),z+.284*cos(a+tau/10)),.046,gold)
            for a,b in [((5.46,4.58),(5.72,5.14)),((5.68,5.05),(6.21,5.05)),((6.46,4.58),(6.18,5.19)),((5.96,4.58),(6.22,5.06)),((5.46,4.58),(5.96,4.58)),((5.96,4.58),(5.68,5.05))]:
                beam((x,a[1],a[0]),(x,b[1],b[0]),.054,gold)


def postmill():
    # A mill house balanced on a central post and two crossing oak trestles.
    for i in (-1,1):
        for j in (-1,1):
            box(i*2.35,-3,j*2.35,1.53,4.14,1.53,brick,.78)
            box(i*2.35,1.13,j*2.35,1.42,.25,1.42,sand)
            beam((i*2.35,1.36,j*2.35),(i*.27,4.59,j*.27),.51,wood)
        beam((i*2.86,1.5,2.86),(-i*2.86,1.5,-2.86),.47,oak)
        beam((i*.94,.01,-7),(i*.94,5.2,-2.58),.19,honey)
    for k in range(13 if near else 0):
        box(0,.39*k,-7+.34*k,1.82,.12,.43,wood)
    box(0,-2,0,1.25,8,1.25,oak)
    box(0,4.83,0,5.48,6.6,6.1,wood)
    box(0,4.7,0,5.81,.49,6.36,oak)
    roof(6.32,11.38,6.92,2.52,slate)
    side_lights(2.78,[-1.42,1.42],7.66,1.3)
    for side in (-1,1):
        box(0,5.13,side*3.09,5.68,.22,.21,trim)
        box(side*2.72,5.16,0,.19,6.22,6.27,oak)
        if near:
            for i in range(1,13):
                box(side*2.75,5.22+i*.46,0,.055,.073,6.08,honey)
                box(0,5.22+i*.46,side*3.06,5.51,.073,.06,honey)
            box(side*2.79,11.16,0,.22,.32,6.49,trim)
            pane(side*1.52,6.18,3.13,.77,1.27)
    for k in range(4):
        a=.57+k*pi/2
        def radial(r,u,z):
            return (r*sin(a)+u*cos(a),10.75+r*cos(a)-u*sin(a),z)
        def spar(r,u,t,v,w,z,c,depth=None):
            beam(radial(r,u,z),radial(t,v,z),w,c,depth)
        spar(.05,0,9.7,0,.26,4.14,oak)
        spar(2.7,.67,9.57,.67,1.24,4.06,lime,.11)
        spar(2.62,1.4,9.7,1.4,.15,4.1,fired)
        if near:
            spar(2.6,-.64,9.7,-.64,.1,4.1,wood)
            for i in range(13):
                r=2.65+i*.58
                spar(r,-.69,r,1.47,.085,4.13,honey)
            spar(8.96,.68,9.64,.68,1.29,4.19,fired,.11)
    beam((0,10.75,3),(0,10.75,4.56),1,oak)
    beam((0,10.75,4.56),(0,10.75,4.72),.69,gold)


def collection(name):
    col=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def move(obj,col):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    col.objects.link(obj)


def studio():
    # Presentation only. Mesh coordinates retain their metre scale and road pivots.
    scene=bpy.context.scene
    display=collection('Studio • excluded from export')
    def platform(x,y,r,z,height,c):
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=height,location=(x,y,z-height/2))
        ob=bpy.context.object
        move(ob,display)
        ob.data.materials.append(palette[c])
        bevel=ob.modifiers.new('Edge','BEVEL')
        bevel.width=.075
        bevel.segments=2
    for i in range(6):
        x,y=(i%3-1)*23, (1-i//3)*39
        platform(x,y,8.85,-.16,.52,oak)
        platform(x,y,8.92,0,.22,'92a257' if i<3 else 'afbb60')
    platform(0,20,180,-.64,.35,'e6dfc9')
    bpy.ops.object.camera_add(location=(0,-85,74))
    cam=bpy.context.object
    move(cam,display)
    cam.rotation_euler=(Vector((0,19,6.6))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO'
    cam.data.ortho_scale=69
    cam.data.clip_end=400
    scene.camera=cam
    bpy.ops.object.light_add(type='SUN',location=(-24,-30,49))
    sun=bpy.context.object
    move(sun,display)
    sun.rotation_euler=(radians(31),radians(-29),radians(-6))
    sun.data.energy=3
    sun.data.angle=.21
    sun.data.color=(1,.87,.7)
    scene.world=bpy.data.worlds.new('Overcast')
    scene.world.use_nodes=True
    scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.72,.84,1,1)
    scene.render.engine='CYCLES'
    scene.cycles.samples=5
    scene.cycles.use_auto_tile=True
    scene.cycles.tile_size=512
    scene.cycles.max_bounces=3
    scene.cycles.use_denoising=True
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.render.resolution_x=1500
    scene.render.resolution_y=1200
    scene.render.resolution_percentage=100
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_perspective='CAMERA'
            area.spaces.active.shading.color_type='MATERIAL'
            area.spaces.active.overlay.show_overlays=False


regions=[collection('Ardennaise'),collection('Flandrienne')]
lod=collection('Distance meshes')
lod.hide_viewport=lod.hide_render=True
for i,(name,model) in enumerate([
    ('stockeu-fermette',fermette),('redoute-keep',keep),('huy-chapel',chapel),
    ('koppenberg-hoeve',hoeve),('kwaremont-cafe',estaminet),('paterberg-mill',postmill)
]):
    for near in (True,False):
        key=name if near else name+'-far'
        model()
        save(key)
        ob=bpy.data.objects[key]
        move(ob,regions[i//3] if near else lod)
        ob.location=((i%3-1)*23,(1-i//3)*39,0)
        ob.rotation_euler.z=radians([28,-23,34,-23,-29,18][i])
        ob['asset_id']=key
for c in ('92a257','afbb60','e6dfc9'):
    m=palette[c]=bpy.data.materials.new(c)
    m.diffuse_color=[((int(c[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)]+[1]
for mat in palette.values():
    # The shared exporter sets viewport colours. Carry them through to Cycles.
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=mat.diffuse_color
    shader.inputs['Roughness'].default_value=.82
studio()
export('belgian-classics','classic-models')
