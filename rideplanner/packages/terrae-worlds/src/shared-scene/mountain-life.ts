import * as THREE from 'three'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { isSouthern } from '../shared/open-world/worlds/southern'
import type { CompiledWorld } from '../shared/open-world/world-map'
import type { OpenWorldApi, OpenWorldShape } from './open-world-landscape'
import { masonry } from './highland-models'
import type { Point } from './frontier-models'
import type { Sight } from './sight-plan'

type Height = (x:number,z:number)=>number

// Choose the height of both anchors by walking the swept volume of the
// two cabins. They pass each other over the road on separate ropes.
export function tramSpans(w:CompiledWorld, H:Height, sites:Sight[]) {
  const regions = ['china','asturias','norway','rockies','mexico','tuscany']
  const result = []
  for (const p of sites) {
    const rio = w.def.id === 'rio' && p.scene === 'cable' && p.road === 'south'
    if (!rio && p.scene !== 'tram' && p.feature !== 'tram' && !(regions.includes(w.def.id) && p.kind==='ridge')) continue
    const t=w.roads.get(p.road)!.track
    const at = p.s + (rio ? 103 : 0)
    const c=trackAt(t,at)
    const [dx,dz]=tangentAt(t,at)
    const half=rio ? 42 : 64
    const point=(u:number,v:number)=>({x:c.x-dz*u+dx*v,z:c.z+dx*u+dz*v})
    const start=point(-half,0), end=point(half,0)
    if ([start,end].some(q=>w.roadNear(q.x,q.z).d<18 || H(q.x,q.z)<(w.def.waterLevel??0)+2)) continue
    const low=H(start.x,start.z), high=H(end.x,end.z)
    const sag=(a:number)=>19*a*(1-a)
    let raise=0
    for (let i=0;i<=64;i++) for(const side of [-5,0,5]) {
      const a=i/64, q=point(half*(2*a-1),side)
      const road=w.roadNear(q.x,q.z)
      const floor=Math.max(H(q.x,q.z),road.d<12 ? road.y : -Infinity)
      raise=Math.max(raise,floor+18+sag(a)-low-(high-low)*a)
    }
    const position=(a:number,offset:number)=>{
      const q=point(half*(2*a-1),offset)
      return new THREE.Vector3(q.x,low+raise+(high-low)*a-sag(a),q.z)
    }
    if (position(.5,0).y>c.y+65) continue
    result.push({position,c,angle:Math.atan2(-dx,-dz),phase:(p.seed%51)/100})
  }
  return result
}

type Span = ReturnType<typeof tramSpans>[number]

function towers(span:Span,H:Height) {
  const m=masonry()
  function beam(p:THREE.Vector3,q:THREE.Vector3,r:number,ink:string) {
    const dir=q.clone().sub(p).normalize()
    const right=new THREE.Vector3(-dir.z,0,dir.x).normalize()
    if (right.lengthSq()<.1) right.set(1,0,0)
    const up=dir.clone().cross(right)
    const ring=(v:THREE.Vector3):Point[]=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,w])=>{
      const a=v.clone().addScaledVector(right,r*u).addScaledVector(up,r*w)
      return [a.x,a.y,a.z]
    })
    m.shell(ring(p),ring(q),ink)
  }
  for(const a of [0,1]) {
    const p=span.position(a,0),floor=H(p.x,p.z)
    m.block(p.x,floor-8,p.z,2.4,p.y-floor+8,2.4,'#586570',.41)
    const l=span.position(a,-5),r=span.position(a,5)
    beam(l,r,.43,'#d06432')
    beam(p.clone().setY(p.y-4),l,.22,'#77493b')
    beam(p.clone().setY(p.y-4),r,.22,'#77493b')
  }
  for(const side of [-3.6,3.6]) for(let i=0;i<20;i++) beam(span.position(i/20,side),span.position((i+1)/20,side),.085,'#293039')
  return m.finish()
}

// Sample the terrain under each balloon's full drift before takeoff.
// Keep a single instanced batch for the festival nearest the camera.
export function balloonFields(w:CompiledWorld,H:Height,sites:Sight[]) {
  return sites.filter(p=>p.feature==='launch').map(site=>{
    const t=w.roads.get(site.road)!.track
    const balloons=Array.from({length:7},(_,i)=>{
      const s=site.s+(i-3)*73
      const p=trackAt(t,s),[dx,dz]=tangentAt(t,s)
      const side=(i%2 ? 1 : -1)*(i%3===0 ? 14 : 42)
      const x=p.x-dz*side,z=p.z+dx*side
      const scale=1+(i%3)*.26
      let ground=p.y
      for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)
        ground=Math.max(ground,H(x+j*16,z+k*15))
      return {x,z,y:ground+23+(i%3)*11,scale,phase:i*2.7+site.seed%7}
    })
    return {site,balloons}
  })
}

function balloonFlight(root:THREE.Group,fields:ReturnType<typeof balloonFields>,geo:THREE.BufferGeometry,material:THREE.Material) {
  const mesh=new THREE.InstancedMesh(geo,material,fields[0].balloons.length)
  const pose=new THREE.Object3D()
  const colours=['#ef4e25','#ffa815','#2bbdb7','#d83a4e','#ffcb23','#427dac','#f75224']
  colours.forEach((c,i)=>mesh.setColorAt(i,new THREE.Color(c)))
  mesh.frustumCulled=false
  root.add(mesh)
  return (x:number,z:number,time:number)=>{
    const field=fields.find(({site})=>Math.hypot(x-site.x,z-site.z)<1170)
    mesh.visible=!!field
    if(!field)return
    field.balloons.forEach((p,i)=>{
      const a=time*.047+p.phase
      pose.position.set(p.x+14*Math.sin(a),p.y+8*Math.cos(a*1.35),p.z+9*Math.cos(a))
      pose.rotation.set(0,.12*Math.sin(a),.04*Math.sin(a*1.7))
      pose.scale.setScalar(p.scale)
      pose.updateMatrix()
      mesh.setMatrixAt(i,pose.matrix)
    })
    mesh.instanceMatrix.needsUpdate=true
  }
}

export function mountainTraffic(root:THREE.Group,{w,H}:OpenWorldApi,sites:Sight[],
  shape:(k:OpenWorldShape)=>THREE.BufferGeometry, material:THREE.Material) {
  const fields=balloonFields(w,H,sites)
  const flight=fields.length ? balloonFlight(root,fields,shape('balloon'),material) : undefined
  const trams=tramSpans(w,H,sites).map(span=>{
    const support=new THREE.Mesh(towers(span,H),material)
    root.add(support)
    const cabins=[-1,1].map(side=>{
      const cabin=new THREE.Mesh(shape('gondola'),material)
      cabin.rotation.y=span.angle
      support.add(cabin)
      return {cabin,side}
    })
    return {span,support,cabins}
  })
  // A train crosses the gorge on the deck of the timber truss. The rock
  // cut hides the ends of the run as the train enters and leaves the span.
  const bridges=sites.filter(p=>p.feature==='bridge' && (w.def.id==='peru' || w.def.id==='newzealand'))
  const trains=bridges.map(site=>{
    const t=w.roads.get(site.road)!.track
    const [dx,dz]=tangentAt(t,site.s)
    const p=trackAt(t,site.s)
    const mesh=new THREE.Mesh(shape('dale-train'),material)
    mesh.scale.setScalar(.52)
    mesh.rotation.y=Math.atan2(-dz,dx)+Math.PI/2
    root.add(mesh)
    return {p,dx,dz,mesh}
  })
  // Distant craft are grouped into a single draw. The shoreline is north
  // of z=2400 throughout the four southern regions.
  const boats=isSouthern(w.def.id) ? new THREE.InstancedMesh(shape('llaut'),material,9) : null
  if (boats) {
    boats.frustumCulled=false
    root.add(boats)
  }
  const boat=new THREE.Object3D()
  return (x:number,z:number,time:number)=>{
    flight?.(x,z,time)
    for (const {span,support,cabins} of trams) {
      support.visible=Math.abs(x-span.c.x)+Math.abs(z-span.c.z)<1050
      if(!support.visible) continue
      const u=.5+.46*Math.sin(time*.117+span.phase)
      for(const {cabin,side} of cabins) {
        cabin.position.copy(span.position(side>0?u:1-u,3.6*side))
        cabin.rotation.x=.034*Math.sin(time*1.6+side)
      }
    }
    for(const {p,dx,dz,mesh} of trains) {
      const offset=((time+4.5)%23)*8-36
      mesh.visible=Math.abs(offset)<38 && Math.hypot(p.x-x,p.z-z)<580
      if (mesh.visible) mesh.position.set(p.x+dz*offset,p.y+9.12,p.z-dx*offset)
    }
    if(!boats) return
    boats.visible=z>800
    if(!boats.visible) return
    let count=0
    for(let i=0;i<9;i++) {
      const dx=(i-4)*2050-x
      if(Math.abs(dx)>2600) continue
      const a=time*.008+i*1.21
      boat.position.set(x+dx+891*Math.sin(a),w.def.waterLevel!+.14*Math.sin(time+i),2580+111*Math.cos(a))
      boat.rotation.set(.025*Math.sin(time),Math.atan2(891*Math.cos(a),-111*Math.sin(a)),.03*Math.sin(time*1.1))
      boat.scale.setScalar(2.4)
      boat.updateMatrix()
      boats.setMatrixAt(count++,boat.matrix)
    }
    boats.count=count
    boats.instanceMatrix.needsUpdate=true
  }
}
