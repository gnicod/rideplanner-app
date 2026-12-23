import { masonry } from './highland-models'
import type { Point } from './frontier-models'

// X spans the road on both portal meshes. The posts and all low trim
// stay off the shoulder, and the lowest tassel hangs above the camera.
function festival() {
  const m = masonry()
  for (const edge of [-1, 1]) {
    m.block(6.6 * edge, -4, 0, .24, 13.4, .24, '#772517')
    m.block(6.6 * edge, -.7, 0, .65, 1.65, .65, '#a79173')
  }
  for (let i = -5; i <= 5; i++) {
    const x = 1.23 * i
    const y = 6.97 + .038 * x*x
    const right = i === 5 ? 6.6 : x+1.23
    const left = i === -5 ? -6.6 : x
    const cord = (u: number, h: number): Point => [u, 7.72 + .038*u*u + h, 0]
    const a = cord(left, 0), b = cord(right, 0), c = cord(right, .095), d = cord(left, .095)
    m.quad(a,b,c,d,'#59332a')
    m.quad(d,c,b,a,'#59332a')
    m.block(x, y+.28, 0, .09, .54, .09, '#59332a')
    m.block(x, y-.72, 0, .082, .64, .082, '#f2b735')
    m.block(x, y-.46, 0, .41, .15, .41, '#ffb431')
    m.block(x, y+.37, 0, .42, .15, .42, '#ffab23')
    m.block(x, y-.34, 0, .72, .76, .72, i%2 ? '#f65b19' : '#dc2716', .87)
    m.block(x, y-.09, 0, .74, .17, .74, '#ffae47')
  }
  return m.finish()
}

function suspensionTower() {
  const m = masonry()
  for (const s of [-1,1]) {
    m.block(7.7*s, -26, 0, 4.1, 28, 5, '#777572')
    m.block(7.7*s, 1.6, 0, 2.71, 34, 3.14, '#98261c', .66)
    // Ribbed cast-iron tower feet, capped cable saddles and keeper plates.
    m.block(7.7*s, 2.15, 0, 3.03, 2.14, 3.49, '#74281e')
    m.block(7.7*s, 35.5, 0, 2.44, .72, 2.76, '#383643', .67)
    for (const d of [-1,1]) for (const y of [2.67,3.54,12.3,22.3,32.3]) {
      for (const x of [-.84,.84]) m.block(7.7*s+x, y, d*1.72, .2, .19, .23, '#ffb34e')
    }
    for (const y of [2,12,22,32,35]) m.block(7.7*s, y, 0, 2.91, .61, 3.33, '#dc693b')
  }
  for (const y of [12,22,32]) m.block(0, y, 0, 15, 1.6, 2.25, '#b83924')
  for (const side of [-1,1]) for (let i = 0; i < 2; i++) {
    const v = 13.5 + 10*i
    const a: Point = [side*7.3,v,0]
    const b: Point = [0,v+8.5,0]
    const c: Point = [side*7.3,v+1.23,0]
    m.tri(a,b,c,'#9b2717')
    m.tri(c,b,a,'#9b2717')
  }
  return m.finish()
}

function sunflowers() {
  const m = masonry()
  for (let i = -2; i <= 2; i++) {
    const x = i*.75
    const z = .31*Math.sin(i*3.77)
    const y = 1.52+.22*Math.sin(5.1*i)
    m.block(x,-.38,z,.073,y+.38,.073,'#516326')
    for (const s of [-1,1]) {
      const a: Point = [x,y-.45,z]
      const b: Point = [x+s*.43,y-.27,z+.24]
      const c: Point = [x+s*.23,y-.68,z+.17]
      m.tri(a,b,c,'#6b8c2e')
      m.tri(a,c,b,'#729043')
    }
    const angle = 1.04 + .36 * Math.sin(i*12.89)
    const p = (a: number, r: number): Point => [
      x + r*Math.cos(a)*Math.cos(angle), y + r*Math.sin(a),
      z + r*Math.cos(a)*Math.sin(angle) - r*Math.sin(a)*.26,
    ]
    for (let j = 0; j < 12; j++) {
      const a = j*Math.PI/6
      const u = p(a,.12), v = p(a+Math.PI/6,.12), tip = p(a+.26,.33)
      m.tri([x,y,z],u,v,'#622e17')
      m.tri([x,y,z],v,u,'#784221')
      m.tri(u,tip,v,'#ffb20e')
      m.tri(v,tip,u,'#f4cb2c')
    }
  }
  return m.finish()
}

function pyramid() {
  const m = masonry()
  for (let i = 0; i < 8; i++) {
    const w = 43 - i*4.32
    m.block(0,i ? i*2.8 : -9,0,w,i ? 2.59 : 11.59,w,i%2 ? '#b37547' : '#bc8753',.933)
    m.block(0,i*2.8+2.55,0,w-1,.33,w-1,'#e3b674')
  }
  m.block(0,22.4,0,9.3,5.15,8.7,'#bd582d')
  m.block(0,27.42,0,10.5,1.02,9.84,'#e4ad6f')
  m.block(0,28.35,0,8.96,1.43,8.16,'#925531',.81)
  for (const edge of [-1,1]) {
    m.block(0,22.4,4.36*edge,3.8,4.33,.2,'#382b2b')
    for (let j = 0; j < 40; j++) {
      const z = (24.3-.49*j)*edge
      m.block(0,-2,z,5.7,2.56+j*.56,.6,j%2 ? '#d2a370' : '#ac8059')
      for (const u of [-1,1]) m.block(3.21*u,-2,z,.86,3.53+j*.56,.66,'#855844')
    }
  }
  return m.finish()
}

function mineHead() {
  const m = masonry()
  for (const a of [-1,1]) for (const b of [-1,1]) {
    m.block(2.84*a,-6,2.84*b,.56,22,.58,'#6e3f24')
    for (let j=0;j<3;j++) {
      const x = a*2.84, z = b*2.84, y = 5*j
      const beam = (p: Point, q: Point) => {
        const c: Point = [q[0], q[1]+.53, q[2]]
        const d: Point = [p[0], p[1]+.53, p[2]]
        m.quad(p,q,c,d,'#9a5831')
        m.quad(d,c,q,p,'#8e552b')
      }
      beam([x,y,z],[-x,y+5,z])
      beam([x,y,z],[x,y+5,-z])
    }
  }
  for (const y of [0,5,10,15]) m.block(0,y,0,6.45,.42,6.45,'#613c2c')
  m.block(0,15.4,0,6.6,4.7,6.7,'#9f5730')
  m.block(0,20,0,8.62,3.42,8.73,'#514448',.24)
  for(const s of [-1,1]) {
    m.block(0,16.3,s*3.36,4.2,2.6,.18,'#38282a')
    m.block(s*3.31,16.3,0,.18,2.6,4.2,'#38282a')
  }
  return m.finish()
}

export const DISTRICT_MODELS = {
  'festival-lights': festival,
  'suspension-tower': suspensionTower,
  sunflowers, pyramid, 'mine-head': mineHead,
}
