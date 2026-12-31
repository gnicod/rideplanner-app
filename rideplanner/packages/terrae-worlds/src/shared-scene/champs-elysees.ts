import type { RouteIndex } from '@terrae/engine/simulation'
import { fountains } from './tour-details'
import type { Place } from './tour-roadside'
import type { parisCircuit } from './paris-circuit'
import { seeded } from '@terrae/engine/scene-kit'

type Drape = (x: number, top: number, z: number, width: number, height: number) => void
type Circuit = ReturnType<typeof parisCircuit>
type Point = { x: number; y: number; z: number }

// In this frame +x is the sprint towards Étoile. Both carriageways,
// the two places and the finish furniture occupy one permanent venue.
export function champsElysees(line: Point, c: Circuit, place: Place, roads: RouteIndex, drape?: Drape) {
  const rand = seeded(1871)
  const { lane, radius, arc, concorde, ahead, lead, angle } = c
  const { x: x0, y: y0 } = line
  const z0 = line.z - lane
  // The actual approach sweeps across the square at a different
  // angle for each rider. Reserve clearance on the measured track.
  const clear = (x: number, z: number, r: number) => roads.nearest(x0+x,z0+z,r).d >= r
  const pi = Math.PI
  const cream = '#fff0d4', stone = '#e0cfb4', slate = '#495564', bronze = '#344340'
  const flag = ['#1d479b', '#fffdf5', '#ee3945']
  const shirts = ['#ffc82f', '#e60044', '#fcfbf2', '#317dcf', '#e65521', '#f7d31f', '#279670', '#7bbcee']
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, ink: string, yaw = 0, lean = 0) =>
    place('box', x0+x, y0+y, z0+z, w, h, d, ink, yaw, lean)
  function banner(x: number, z: number, sign: number) {
    if (!clear(x,z,5.5)) return
    box(x, 4.3, z, .1, 8.6, .1, bronze)
    if (drape) drape(x0+x, y0+8.38, z0+z+sign*.05, sign*1.56, 3.32)
    else for (let i=0; i<3; i++) box(x, 6.62, z+sign*(.31+i*.52), .07, 3.32, .53, flag[i])
    box(x, 8.63, z, .18, .24, .18, '#dbad52', pi/4)
    box(x, 8.4, z+sign*.82, .1, .1, 1.74, '#dbad52')
  }
  // Two intersecting vaults, four sculpted piers and a recessed attic.
  // Build each ring in the same instanced stone batch as the avenue.
  const k = Math.min(1, (radius-6)/26)
  function arch(x: number, y: number, z: number, w: number, h: number, d: number, ink: string, yaw=0, lean=0) {
    box(arc+x*k, y*k, z*k, w*k, h*k, d*k, ink, yaw, lean)
  }
  for (const side of [-1,1]) {
    const z = side*13.9
    for (const face of [-1,1]) {
      const x = face*7.75
      arch(x, 14.5, z, 7.5, 29, 13.2, stone)
      arch(x, 1.6, z, 8.2, 3.2, 14, cream)
      arch(x, 20.7, z, 8.1, 1.15, 13.92, cream)
      arch(face*11.54, 11.6, z, .6, 15, 10.1, '#bea98d')
      arch(face*11.88, 5, z, 1.7, 2.3, 10.6, cream)
      for (let i=-2; i<=2; i++) {
        const h = 10 - Math.abs(i)*2
        arch(face*12.2, 6+h/2, z+i*1.72, 1.35, h, 1.55, '#f2dfbe')
        arch(face*12.25, 6.8+h, z+i*1.72, 1.52, 1.51, 1.47, cream)
      }
      arch(face*11.63, 24.7, z, .53, 5, 11, '#bda88a')
      for (let i=-3;i<=3;i++) arch(face*12, 24.7, z+i*1.37, .44, 3.5, 1.1, stone)
    }
    arch(0, 22.9, z, 8.04, 12.2, 13.2, stone)
  }
  for (let i=0; i<21; i++) {
    const t = (i+.5)*pi/21
    const z = 7.33*Math.cos(t), y = 21.3+7.33*Math.sin(t)
    arch(0, (29+y)/2, z, 23, 29-y, 1.15, stone)
    arch(0, y, z, 1.25, i===10 ? 2.6 : 1.75, 24.2, i%2 ? cream : '#eddbba', -pi/2, t-pi/2)
  }
  arch(0, 35, 0, 23, 12, 41, stone)
  arch(0, 32, 0, 24.2, 1.3, 42.2, cream)
  arch(0, 35, 0, 23.6, 3.4, 41.6, '#ae9b81')
  arch(0, 39.5, 0, 25.1, 1.8, 43.1, cream)
  arch(0, 44.5, 0, 22.8, 8, 40.8, stone)
  arch(0, 49, 0, 24, 1.3, 42.1, cream)
  for(const face of [-1,1]) for (let i=-9;i<=9;i++) {
    arch(face*12, 37.6, i*2.15, 1.13, 1.2, 1, cream)
    arch(face*12, 35.1, i*2.15, .66, 2.6, 1.36, stone)
    arch(face*11.6, 44.5, i*2.1, .65, 5.2, 1.78, '#f5e1be')
  }
  if (drape) drape(x0+arc, y0+25.6*k, z0-4.8*k, 9.6*k, 14.4*k)
  else for (let i=0; i<3; i++) arch(0, 18.4, (i-1)*3.2, .14, 14.4, 3.2, flag[i])
  arch(0, .35, 0, 9, .7, 5, bronze)
  // Luxor obelisk, gilded pyramidion and two patinated fountain basins.
  box(concorde, 1, 0, 7, 2, 7, stone)
  box(concorde, 4, 0, 4.4, 4, 4.4, '#a78e74')
  for (let i=0; i<25; i++) {
    const d = i < 22 ? 2.92-i*.054 : (25-i)*.54
    box(concorde, 6.5+i, 0, d, 1.02, d, i>=22 ? '#ffcb49' : '#d6a874')
  }
  const scale = Math.min(1, (radius-5)/30)
  fountains({
    box: (u, d, y, w, h, depth, ink, lean, yaw=0) =>
      box(concorde+(23+d)*scale, y*scale, -u*scale, w*scale, h*scale, depth*scale, ink, pi/2+yaw, lean),
    prop() {},
  })
  box((arc+concorde)/2, -.57, 0, arc-concorde+280, .83, 480, '#bdb4a6')
  function person(x: number, z: number, yaw: number, lift=0) {
    const a = .88+.2*rand()
    place(rand()>.36?'fan':'walker', x0+x, y0+lift, z0+z, a,a,a,
      shirts[Math.floor(rand()*shirts.length)], yaw + (rand()-.5)*.8)
  }
  function block(x: number, z: number, yaw: number) {
    if (!clear(x,z,19)) return
    const h = 18+Math.floor(rand()*3)*3
    const wall = [stone, '#efdfc3', '#edd2b0', '#e4d8c5'][Math.floor(rand()*4)]
    const detail = (u:number, y:number, v:number, w:number, height:number, depth:number, ink:string) =>
      box(x + u*Math.cos(yaw) + v*Math.sin(yaw), y, z + v*Math.cos(yaw) - u*Math.sin(yaw), w, height, depth, ink, yaw)
    detail(0,h/2-1,0, 22.1,h+2,15,wall)
    detail(0,h+1.6,0,21.9,3.2,14.4,slate)
    detail(6,h+3.68,0,1.9,1.7,1.6,wall)
    for(const y of [4.5,h-3.5,h]) detail(0,y,-7.75,22.2,.43,1.22,cream)
    const canopy = rand()>.5?'#b33732':'#214442'
    for(let i=-3;i<=3;i++) {
      detail(i*3,2,-7.52,2.4,3.9,.26,bronze)
      for(let y=6.4;y<h;y+=3) detail(i*3,y,-7.52,1.38,2.03,.22,rand()<.16?'#aea094':'#536474')
      if(i%2===0) detail(i*3,h+1.26,-7.2,1.54,1.95,.57,cream)
    }
    detail(0,3.65,-8.19,19.65,.57,2.03,canopy)
    detail(0,h-2.95,-8.16,22,.58,.13,bronze)
  }
  // Continue the skyline past the diagonal entry road. The avenue is
  // open at the junction, but the next block still frames the approach.
  const join = c.merge - c.line
  for (let i=0; i<10; i++) {
    const x = concorde-96+22*i
    if (Math.abs(x-join+110)>31) block(x,123,0)
  }
  for (let i=0; i<4; i++) block(concorde-94, 19+i*21, pi/2)
  function tree(x: number, z: number) {
    const a=1.17+.38*rand()
    place('broadleaf',x0+x,y0,z0+z,a,a*1.12,a,1,rand()*6)
  }
  for(let i=0;i<9;i++) tree(concorde-62+i*7, 68+rand()*12)
  for (const sign of [-1,1]) {
    const yaw = sign>0 ? 0 : pi
    for(let x=-lead; x<=ahead; x+=22) {
      if(sign>0 && Math.abs(x-join+45)<68) continue
      block(x,sign*48,yaw)
    }
    for (let x=-lead; x<ahead; x+=12) {
      if(sign>0 && (Math.abs(x-join+26)<48 || !clear(x,sign*26,16))) continue
      box(x,.02,sign*26,12.1,.23,23,'#d4cbbb')
      for (const d of [19,31]) tree(x,d*sign)
      place('lamp',x0+x+3.5,y0,z0+sign*14.8,1.24,1.24,1.24,1,yaw)
      banner(x-2,sign*15,sign)
    }
    for(let x=-lead; x<ahead; x+=2.5) {
      // The race stand on the line already includes fans and railings.
      // Continue behind it, keeping the inside of both lanes clear.
      if (sign<0 || Math.abs(x-join+6)>36) {
        // Fans fill the wide pavement under the double allée. Leave the
        // crossroads and the return carriageway free of spectators.
        for (let row=0; row<3; row++) {
          const start=x+rand()*.5
          for(let i=0;i<3;i++) person(start+i*.8,sign*(lane+6.32+row*.88+rand()*.28),yaw,.14)
        }
        const count = 2+Math.floor(2*rand())
        for(let i=0;i<count;i++) person(x+i*.79,sign*(lane+5.33+.36*rand()),yaw)
      }
      if (sign>0 && (Math.abs(x-join+9)<40 || !clear(x,sign*(lane+3.77),3.7))) continue
      if (sign>0 && x > -122 && x < 84) continue
      box(x,.61,sign*(lane+3.77),2.52,1.06,.12,rand()>.24?'#ffd336':'#24375a')
      for(let i=0;i<3;i++) person(x+i*.79,sign*(lane+4.4+.24*rand()),yaw)
    }
    const pivot = sign>0 ? arc : concorde
    for(let i=0;i<18;i++) {
      const t = -angle+(pi+2*angle)*i/17
      const dx = sign*Math.sin(t), dz=sign*Math.cos(t)
      if (dz>0 && dx>0 && sign<0) continue
      const d = radius+36
      block(pivot+d*dx, d*dz, Math.atan2(dx,dz))
      if (i%2===1) tree(pivot+(radius+18)*dx,(radius+18)*dz)
      banner(pivot+(radius+10)*dx,(radius+10)*dz,sign)
    }
    const d = radius+4.5
    for(let t=-angle;t<pi+angle;t+=.85/d) {
      const dx = sign*Math.sin(t), dz=sign*Math.cos(t)
      if (dz>0 && dx>.76 && sign<0) continue
      if (rand()>.09) person(pivot+(d+1+rand()*.45)*dx, (d+1+rand()*.45)*dz, Math.atan2(dx,dz))
      if (Math.floor(t*d/.85)%3===0 && clear(pivot+(d-.69)*dx,(d-.69)*dz,3.55)) {
        const yaw=Math.atan2(dx,dz)
        box(pivot+(d-.69)*dx,.54,(d-.69)*dz,2.55,1,.13,rand()>.5?'#254976':'#ffce38',yaw)
      }
      person(pivot+d*dx, d*dz, Math.atan2(dx,dz))
    }
  }
}
