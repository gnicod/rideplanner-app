import * as THREE from 'three'
import { districtLake } from '../shared/open-world/worlds/districts'
import { WATER_COLOUR_IDS } from '@terrae/engine/simulation'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { seeded } from '@terrae/engine/scene-kit'
import type { OpenWorldApi, OpenWorldShape } from './open-world-landscape'
import type { Sight } from './sight-plan'

type Basin = NonNullable<ReturnType<typeof districtLake>>

// The same contour supplies depths and the relief map. Drop the outside
// skirt under the ground so the raised water never leaks down the valley.
export function lakeSurface(lake: Basin, { w, H }: Pick<OpenWorldApi, 'w' | 'H'>, ferry?: { x: number; z: number }) {
  // The cut for the ferry extends into the north shore. Keep the same grid
  // spacing and continue its existing rows beyond the old edge of the basin.
  const extra = ferry ? 6 : 0
  const height = 1920 * (72 + extra) / 72
  const geo = new THREE.PlaneGeometry(3080, height, 115, 72 + extra).rotateX(-Math.PI/2)
  geo.translate(lake.x, lake.level, lake.z + (height - 1920) / 2)
  const p = geo.getAttribute('position')
  const depth = new Float32Array(p.count)
  const shore = new Float32Array(p.count)
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    const r = lake.radius(x,z)
    const offset = ferry ? Math.hypot(x - ferry.x, z - ferry.z) : Infinity
    const bank = THREE.MathUtils.smoothstep(offset, 148, 193)
    if (r > 1.07) p.setY(i, lake.level - 200*(r-1.07)*bank)
    const bed = bank < 1 ? THREE.MathUtils.lerp(H(x,z), w.def.terrain(x,z), bank) : w.def.terrain(x,z)
    depth[i] = Math.max(.1, (lake.level - bed)*.38)
    shore[i] = depth[i]*5
  }
  const shade = WATER_COLOUR_IDS.indexOf(w.def.id === 'bali' ? 'med-turquoise' : 'glacial-turquoise')
  geo.setAttribute('wDepth', new THREE.BufferAttribute(depth,1))
  geo.setAttribute('wShore', new THREE.BufferAttribute(shore,1))
  geo.setAttribute('wClass', new THREE.BufferAttribute(new Float32Array(p.count).fill(shade),1))
  geo.setAttribute('wSea', new THREE.BufferAttribute(new Float32Array(p.count),1))
  geo.setAttribute('wFlow', new THREE.BufferAttribute(new Float32Array(p.count*3),3))
  return geo
}

// Small islands, timber quays and open moorings. The passing boat keeps
// the central channel to itself. All the footings meet the drawn bed.
export function waterfront(lake: Basin, { w, prop, H }: OpenWorldApi) {
  const id = w.def.id
  const china = id === 'china'
  const bali = id === 'bali'
  const ice = id === 'iceland'
  const rand = seeded(2781)
  const { level, hand } = lake
  const timber = '#8d5a35'
  for (let i=0; i<65; i++) {
    const a = i * 2.4
    const radius = .72 + rand()*.22
    const x = lake.x + 1280*radius*Math.cos(a)
    const z = lake.z + 774*radius*Math.sin(a)
    if (H(x,z) > level - 2) continue
    if (ice || id === 'rockies' && i%4===0) {
      const r = 6+rand()*23
      prop('crag', x, level - r*.4, z, r*1.6, r*(1+rand()), r, i%3 ? '#afdef2' : '#f6ffff', a)
    } else if (id === 'norway') {
      const r = 23+rand()*31
      prop('crag',x,level-7,z,r,r*.75,r*.8,'#65635a',a)
    } else if (i%6===0 && id !== 'utah') {
      prop(china ? 'llaut' : 'sailboat',x,level,z,1.53,1.5,1.56,'#fff4c9',a)
    }
  }
  if (ice || id === 'utah') return
  if (bali) {
    // A lake temple on three stepped plinths, off the eastern hairpin.
    // Keep the entire footprint outside the ferry's orbit.
    for (const [i,z] of [-6790,-6754,-6718].entries()) {
      const x = -1630 + i*11
      const h = level - H(x,z)
      prop('box',x,level-h/2,z,32,h+3,37,'#504842')
      prop('box',x,level+1.6,z,28,2,33,'#89a94a')
      const scale = i === 1 ? 2.3 : 1.55
      prop('meru',x,level+2.6,z,scale,scale,scale,'#ffffff')
      prop('palm',x-11,level+2.3,z+11,1.8,1.8,1.8,'#346834',i)
    }
  }
  const home: OpenWorldShape = bali ? 'meru' : china ? 'tile-house' : id === 'rockies' ? 'chalet'
    : id === 'mexico' ? 'casa-red' : id === 'asturias' ? 'field-barn' : 'barn'
  for (const [j,dx] of [-959,-719,-190,-60,145,408,730].entries()) {
    const x = lake.x+dx*hand
    let edge = lake.z + 900
    while (H(x,edge) > level-.5 && edge>lake.z) edge -= 4
    if (edge < lake.z+345 || w.roadNear(x,edge).d < 26) continue
    const deck = level+1.66
    const length = 52+j%3*13
    prop('box',x,deck-.43,edge-length/2+12,7,.86,length+24,timber)
    for (let u=0;u<=length;u+=10) for (const sign of [-1,1]) {
      const px=x+sign*3.23, z=edge-u
      const h=deck+1-H(px,z)
      prop('box',px,deck+1-h/2,z,.49,h+.2,.49,'#532f25')
    }
    for (let k=0;k<3;k++) {
      const px=x+(j%2?-1:1)*12
      const z=edge-14-19*k
      const h=deck-H(px,z)
      if (h<1 || w.roadNear(px,z).d<18) continue
      prop('box',px,deck-.49,z,17.4,.95,17.7,timber)
      for (const u of [-7,7]) for (const v of [-7,7]) {
        const height=deck-H(px+u,z+v)+1
        prop('box',px+u,deck-height/2,z+v,.7,height,.7,timber)
      }
      prop(china && k===2?'temple':home,px,deck,z,1.12,1.12,1.12,china?'#ffffff':k%2?'#c73b26':'#ffce94',Math.PI/2)
    }
  }
}

// Train and ferry transforms are in the same frame as the static meshes.
// Keep the train within its rock cuts while it crosses the timber span.
export function districtTraffic(root: THREE.Group, api: OpenWorldApi, sites: Sight[],
  shape: (name: OpenWorldShape) => THREE.BufferGeometry, material: THREE.Material) {
  const { w } = api
  const lake = districtLake(w.def)
  if (!lake) return
  const ferry = new THREE.Mesh(shape(w.def.id==='china' ? 'llaut' : 'sloop'),material)
  ferry.scale.setScalar(w.def.id==='china' ? 3.2 : 2)
  if (w.def.id!=='utah') root.add(ferry)
  const crossing = sites.find(p=>p.kind==='crossing')
  const train = new THREE.Mesh(shape('dale-train'),material)
  const span = w.def.id==='rockies' && crossing
  const t = w.roads.get('balcony')?.track
  if (span) root.add(train)
  const station = span && t && trackAt(t,span.s)
  const [dx,dz] = span && t ? tangentAt(t,span.s) : [1,0]
  train.rotation.y = Math.atan2(-dz,dx)+Math.PI/2
  train.scale.setScalar(.68)
  return (x: number,z: number,time: number) => {
    ferry.visible = Math.hypot(x-lake.x,z-lake.z)<2300
    const a=time*.015+.8
    ferry.position.set(lake.x+820*Math.cos(a),lake.level+.16*Math.sin(time),lake.z+390*Math.sin(a))
    ferry.rotation.y = Math.atan2(-820*Math.sin(a),390*Math.cos(a)) + (w.def.id==='china' ? 0 : Math.PI/2)
    if (!station) return
    const offset = (time+5)%32*12-60
    train.visible = Math.abs(offset)<60 && Math.hypot(x-station.x,z-station.z)<700
    train.position.set(station.x+dz*offset,station.y+10.16,station.z-dx*offset)
  }
}
