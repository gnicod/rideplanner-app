import { groundColour } from './ground-colour'
import { districtWaterAt } from '../shared/open-world/worlds/districts'
import { isSouthern, type SouthernRegion } from '../shared/open-world/worlds/southern'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { seeded, smoothstep, vnoise } from '@terrae/engine/scene-kit'
import { FRONTIER_RANGES } from './frontier-ranges'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'
import type { Sight } from './sight-plan'

// Patagonian granite is a warm grey.
const granite = (id: SouthernRegion) => id === 'patagonia' ? '#9b8d85' : '#787082'
type Tile = Pick<OpenWorldApi, 'w' | 'H' | 'rand' | 'prop' | 'glaciers'>
const tree: Record<SouthernRegion, Shape> = {
  peru: 'acacia', bali: 'tropical', patagonia: 'wind-larch', newzealand: 'silver-fir',
}
const leaf = { peru:'#807637', bali:'#498633', patagonia:'#df8728', newzealand:'#185c44' }

function journeyKit(id: SouthernRegion, base: number): WorldKit {
  const peru = id === 'peru'
  const bali = id === 'bali'
  const ice = id === 'patagonia'
  return {
    tarmac: peru ? '#765f58' : bali ? '#474849' : '#525362',
    sea: true, waterClass: bali ? 'med-turquoise' : 'glacial-turquoise',
    backdrop: FRONTIER_RANGES[id], backdropBase:base,
    ground(x,z,y,slope,_w,out) {
      const field = vnoise(x/165,z/146)
      const brush = vnoise(x/37,z/34)
      const h = y-base
      const bands = Math.sin(h*.41+.017*x+.032*z+field)
      if (peru) {
        const stone = Math.sin(h/12+x/185+brush*.46) > .3 ? '#9c4c36' : '#bb7250'
        out.copy(groundColour('#c1994a')).lerp(groundColour('#6c8139'),smoothstep(-.3,.55,field+bands*.34))
        out.lerp(groundColour(stone),smoothstep(.2,.68,slope+.13*brush))
      } else if (bali) {
        out.copy(groundColour('#9abe39')).lerp(groundColour('#407827'), smoothstep(-.38,.63,bands*.54+field))
        out.lerp(groundColour('#174834'),smoothstep(.18,.57,slope+.16*brush))
        out.lerp(groundColour('#3d3845'),smoothstep(.63,1.3,slope+.13*field))
      } else {
        out.copy(groundColour(ice ? '#c1a34b' : '#98b73d')).lerp(groundColour(ice ? '#596c3c' : '#267651'),smoothstep(-.56,.54,field+.33*brush))
        out.lerp(groundColour(ice ? '#766d79' : '#546367'), Math.max(smoothstep(.22,.88,slope+.12*brush),smoothstep(530,840,h+117*field)))
      }
      if (!bali) {
        const snow = h+field*103+brush*51-185*slope
        const line = peru ? 1450 : ice ? 670 : 926
        out.lerp(groundColour('#e5eeff'),smoothstep(line,line+(ice ? 58:112),snow))
      }
      if (h < 7) out.lerp(groundColour(bali ? '#ffe19f' : ice ? '#989a9d' : '#c1b895'),smoothstep(0,6,7-h))
      out.multiplyScalar(.94+.15*field+.12*brush)
    },
    scatter(x0,z0,size,{H,rand,w,prop,glaciers}) {
      for (let j=0; j<(bali ? 345 : peru ? 124 : 310); j++) {
        const x=x0+rand()*size, z=z0+rand()*size
        const y=H(x,z)
        if (y<districtWaterAt(w.def,x,z)+2 || w.roadNear(x,z).d < 28) continue
        const high = !bali && y-base > (ice ? 550 : 790)
        // The head of each glacier: open snow with a scatter of seracs.
        if (glaciers && glaciers.bare(x,z)>.3) {
          if (glaciers.ice(x,z)>.8 && w.roadNear(x,z).d>46) {
            const k=6+rand()*9
            prop(j%2 ? 'serac':'serac-block',x,y-1,z,k,k*(.5+rand()*.75),k,'#ffffff',j)
          }
          continue
        }
        if (high || Math.abs(H(x+5,z)-y)>3) {
          if (j%4===0) prop('crag',x,y-4,z,6,5+rand()*13,8,ice ? '#94877f' : peru ? '#a64b37' : '#676463',j)
          continue
        }
        const patch = vnoise(x/110,z/88)
        if (patch < -.18) continue
        const k=.74+rand()*.78
        if (peru && z < -2870 && z > -5900 && x > 2350) {
          prop('tropical',x,y-.55,z,k*1.25,k*1.48,k*1.25,'#366249',j)
        } else if (bali || peru) prop(bali && j%4===0 ? 'palm' : tree[id], x,y-.43,z,k,k*(.8+rand()*.69),k,leaf[id],j)
        else prop('forest-fir',x,y-.45,z,k,k*(.84+rand()*.58),k,ice ? '#375c59' : '#235943',j)
      }
      if (z0+size>2200 && z0<3300) {
        for (let i=0;i<17;i++) {
          const x=x0+size*rand(), z=z0+size*rand()
          if (z<2300 || z>3280 || H(x,z)>base-6) continue
          if (ice || !bali && i%3===0) {
            const k=ice ? 7+rand()*rand()*30 : 33+rand()*55
            // Bergs drift low in the water, most of them well out from the shore.
            if (ice) prop('floe',x,base-.6,z,k,k*(.42+rand()*.46),k,'#ffffff',i)
            else prop('crag',x,base-8,z,k,k*(1+rand()*2),k,peru ? '#8d5041' : '#35635a',i)
          } else if (i%4===0) prop('sailboat',x,base,z,1.6,1.6,1.6,'#ffe7b0',i)
        }
      }
    },
    place() {},
  }
}

export const JOURNEY_KITS = {
  peru: journeyKit('peru',2650), bali: journeyKit('bali',0),
  patagonia: journeyKit('patagonia',212), newzealand: journeyKit('newzealand',310),
}

export function journeyVerge(x0:number,z0:number,size:number,{w,H,rand,prop,glaciers}:Tile) {
  const id = w.def.id
  if (!isSouthern(id)) return
  const bali=id==='bali', peru=id==='peru'
  for (const { track:t } of w.roads.values()) for (let i=3;i<t.n-2;i+=3) {
    if (t.x[i]<x0 || t.z[i]<z0 || t.x[i]>=x0+size || t.z[i]>=z0+size) continue
    const [dx,dz]=tangentAt(t,t.s[i])
    const side=i%2 ? 1 : -1
    const edge=side*(8+rand()*7)
    const x=t.x[i]-dz*edge, z=t.z[i]+dx*edge, y=H(x,z)
    const h=y-w.def.waterLevel!
    if (h<1 || w.roadNear(x,z).d<7) continue
    const k=1+rand()*.9
    if (glaciers && glaciers.bare(x,z)>.3) {
      prop('gneiss',x,y-.4,z,k*(.6+rand()),k*.8,k,i%4 ? '#95908d':'#b9b1a6',i)
      continue
    }
    if (!bali && h>(peru ? 1020 : id==='patagonia' ? 630 : 840)) {
      prop('gneiss',x,y-.78,z,k*1.6,k*1.3,k*1.7,granite(id),i)
    } else if (rand()<.52+.22*Math.sin(i/23)) {
      if (peru && z < -2870 && z > -5900 && x > 2350) prop('tropical',x,y-.51,z,k,k*1.35,k,'#366249',i)
      else prop(bali && i%4===0 ? 'palm' : tree[id],x,y-.51,z,k,k,k,leaf[id],i)
    } else if (i%5===0 && !bali) {
      prop(peru ? 'llama' : 'sheep',x,y,z,1,1,1,'#fff5dc',i)
    } else prop('shrub',x,y-.23,z,k,k,k,leaf[id],i)
    const u=t.x[i]-dz*side*5.7, v=t.z[i]+dx*side*5.7
    // Long lines lead the eye through the open stretches. Check both ends
    // against nearby roads so a fence cannot cut across a switchback.
    if (!bali && Math.sin(i/27+side)>-.2 && h<805) {
      const px=t.x[i]-dz*side*7.7, pz=t.z[i]+dx*side*7.7
      if ([-6,0,6].every(q=>w.roadNear(px+q*dx,pz+q*dz).d>6.8 && H(px+q*dx,pz+q*dz)>w.def.waterLevel!+.5)) {
        const rise=H(px+6*dx,pz+6*dz)-H(px-6*dx,pz-6*dz)
        if (Math.abs(rise)<1.9) {
          const yaw=Math.atan2(-dz,dx), tilt=Math.atan2(rise,12)
          const b=H(px,pz)
          if (peru) prop('box',px,b-.14,pz,12.27,1.52,.71,i%2 ? '#a9794a':'#946448',yaw,tilt)
          else {
            for(const lift of [.52,1.02]) prop('box',px,b+lift,pz,12.34,.14,.12,'#946541',yaw,tilt)
            prop('box',px,b-.04,pz,.31,2.52,.31,'#695042',yaw)
          }
        }
      }
    }
    if (h<790 && H(u,v)>w.def.waterLevel!+.3 && w.roadNear(u,v).d>4.9)
      prop('flower-drift',u,H(u,v),v,1.1,k,1.1,peru ? '#f49522' : bali ? '#ff6045' : '#a682ee',Math.atan2(-dz,dx))
  }
}

export type JourneyFeature = 'portal' | 'hamlet' | 'pasture' | 'ice' | 'trees' | 'ruins' | 'temples' | 'falls'
  | 'rice' | 'quay' | 'market' | 'glade' | 'bridge' | 'tower' | 'vineyard' | 'alpacas' | 'terraces' | 'tram'
  | 'observatory' | 'procession' | 'needles' | 'hut' | 'lookout' | 'launch'
export const sequences: Record<SouthernRegion, JourneyFeature[]> = {
  peru:['portal','terraces','alpacas','hamlet','ruins','market','tower','tram','terraces','glade','bridge','pasture','falls'],
  bali:['portal','rice','temples','quay','market','falls','trees','rice','hamlet','temples','bridge','glade','tram'],
  patagonia:['portal','ice','hamlet','tower','falls','trees','quay','pasture','tram','glade','ice','bridge','market'],
  newzealand:['bridge','pasture','falls','hamlet','tower','glade','tram','vineyard','quay','trees','pasture','market','falls'],
}

// The long perimeter roads have 18–28 sites. Change the order after
// the first 13 while keeping the main landmarks at their chosen bends.
export const farSequences: Record<SouthernRegion, JourneyFeature[]> = {
  peru:['market','glade','portal','bridge','ruins','terraces','tower','hamlet','falls','pasture','tram','terraces','alpacas'],
  bali:['glade','bridge','temples','rice','market','quay','tram','portal','trees','temples','falls','hamlet','rice'],
  patagonia:['hamlet','ice','pasture','tower','market','tram','glade','portal','falls','quay','ice','trees','bridge'],
  newzealand:['bridge','market','glade','falls','tower','pasture','quay','vineyard','tram','hamlet','falls','trees','pasture'],
}

// The shore and the secret lane have their own fixed approaches. Inland
// roads tell a different story each time the base sequence comes round.
export function inlandFeature(id:SouthernRegion, road:string, s:number, feature:JourneyFeature, above=Infinity):JourneyFeature {
  if (road==='south' || road==='secret') return feature
  // Away from the lake a glacier needs height. Lenga woods and sheep fill the
  // low pampa, where a wall of ice used to stand in the grass.
  if (id==='patagonia' && above<260 && (feature==='ice' || feature==='portal')) return feature==='ice' ? 'trees' : 'pasture'
  const ridge=road==='north'
  const inner=road==='pass' || road==='spur' || road==='grove'
  const upper=s>=9000
  if (id==='peru' && (feature==='tower' || (feature==='ruins' && (ridge || !upper)))) return 'observatory'
  if (id==='bali' && ((feature==='temples' && (!inner || upper)) || (feature==='market' && inner))) return 'procession'
  if (id==='patagonia' && ((feature==='tower' && above>=260) || (feature==='ice' && (ridge || upper)))) return 'needles'
  if (id==='newzealand') {
    if (feature==='tower') return upper || ridge ? 'hut' : 'lookout'
    if (feature==='vineyard' && (ridge || !inner || upper)) return 'launch'
  }
  return feature
}

export function journeySight(site:Sight, {w,H,prop}:Pick<OpenWorldApi,'w'|'H'|'prop'>) {
  const id=w.def.id
  if (!isSouthern(id)) return
  const t=w.roads.get(site.road)!.track, rand=seeded(site.seed)
  const {s,side,feature}=site
  // Two seracs with a few turned copies read as one broken front.
  const berg=(i:number):Shape=>i%2 ? 'serac':'serac-block'
  const peru=id==='peru', bali=id==='bali', ice=id==='patagonia'
  function at(u:number,v:number) {
    const p=trackAt(t,s+u)
    const [dx,dz]=tangentAt(t,s+u)
    const x=p.x-dz*v,z=p.z+dx*v
    return {x,z,y:H(x,z),lane:p.y,yaw:Math.atan2(-dz,dx)}
  }
  const bank=(u:number,v:number,r:number)=>{
    const p=at(u,v)
    return p.y>districtWaterAt(w.def,p.x,p.z)+.48 && w.roadNear(p.x,p.z).d>r+4.6 ? p : null
  }
  const arch=(shape:Shape)=>{
    const p=at(0,0)
    prop(shape,p.x,p.lane,p.z,1,1,1,'#ffffff',p.yaw+Math.PI/2)
  }
  const house=(shape:Shape,u:number,v:number,k=1)=>{
    const p=bank(u,v,8*k)
    if (!p || Math.abs(p.lane-p.y)>7) return
    const ink=shape==='cottage' || shape==='barn' ? ['#d7422c','#fcc756','#cee0ce'][Math.floor(rand()*3)] : '#ffffff'
    prop(shape,p.x,p.y-.18,p.z,k,k,k,ink,p.yaw+(v<0 ? Math.PI : 0))
  }
  const trees=(edge:number,n:number)=>{
    for(let i=0;i<n;i++) {
      const p=bank(rand()*226-113,edge*(11+rand()*35),5)
      if(!p) continue
      const k=.94+rand()*1.04
      prop(bali && i%2 ? 'palm' : tree[id],p.x,p.y-.36,p.z,k,k,k,leaf[id],i)
    }
  }
  if (feature==='observatory') {
    // The arcade faces the bend. The lower courses follow the contour,
    // leaving a wide path for the llama train on the opposite verge.
    const n=site.road==='north' ? 3 : 1
    for (let j=0;j<n;j++) {
      const k=j===0 ? 1.27 : .72
      const p=bank(j===0 ? 0 : j===1 ? -39 : 39,side*(j===0 ? 28 : 23),15*k)
      if (p) prop('sun-observatory',p.x,p.y-.2,p.z,k,k,k,'#ffffff',p.yaw)
    }
    for (let j=-7;j<=7;j++) {
      const p=bank(j*7,-side*(8+rand()*2),1.6)
      if (p && j%2===0) prop('llama',p.x,p.y,p.z,1.22,1.22,1.22,'#ffffff',p.yaw+rand())
      const q=bank(j*10,side*9.5,4)
      if (q) prop('box',q.x,q.y-.24,q.z,4.7,2.1,1.5,'#bc894e',q.yaw)
    }
    if (site.road==='east' || site.road==='north') arch('sun-portal')
    for (const u of [-67,-32,37,62]) house('adobe',u,-side*21,1)
  } else if (feature==='procession') {
    // The tips of the bamboo hang over the shoulders, with the pendants
    // above the cyclist. Local Z points across the road at each station.
    arch('split-gate')
    const both = site.road==='north'
    for (const e of [-1,1]) {
      for (let i=-7;i<=7;i++) {
        if (!i) continue
        const u=i*13
        const p=bank(u,e*7.2,1.15)
        if (!p) continue
        if (both || e===side || i%2===0)
          prop('penjor',p.x,p.y-.13,p.z,1,1.12+.05*Math.cos(i*.94),1,'#ffffff',p.yaw+(e>0?0:Math.PI))
        const q=bank(u+3,e*6.2,.83)
        if (q && i%3!==0) prop('walker',q.x,q.y,q.z,1,1,1,i%2 ? '#fedd65':'#c71d21',q.yaw)
      }
      for (const u of [-85,-56,-29,32,55,83]) {
        if (e===side || Math.abs(u)<40) house(Math.abs(u)>70?'tile-house':'meru',u,e*21,.78+rand()*.45)
        else house('stall',u,e*14,1)
      }
      for(const u of [-73,-44,44,74]) {
        const p=bank(u,e*13,5)
        if(p)prop('palm',p.x,p.y-.5,p.z,1.48,1.63,1.48,'#498633',p.yaw+u)
      }
    }
  } else if (feature==='needles') {
    // A fractured granite skyline, with a much lower shelf of blue ice
    // on the other side. Always check the full rock footprint on bends.
    for(let i=-3;i<=3;i++) {
      const k=.74+rand()*.54, u=i*36
      const p=bank(u,side*(58+rand()*19),29*k)
      if(p)prop('granite-spire',p.x,p.y-4,p.z,k,k*(.65+.65*rand()),k,'#ffffff',p.yaw+i*.81)
      const q=bank(u,-side*(38+rand()*13),23)
      if(q)prop(berg(i),q.x,q.y-2,q.z,19,13+rand()*19,17,'#ffffff',q.yaw+i)
    }
    for (const u of [-62,-42,38,64]) house('alpine-hut',u,-side*15,.88)
  } else if (feature==='hut' || feature==='launch' || feature==='lookout') {
    if (feature==='lookout') house('lookout',0,side*21,1.38)
    const festival = feature==='launch'
    for (const e of [-1,1]) {
      for (const u of [-89,-52,-18,18,52,89]) {
        if (festival && e!==side) {
          const p=bank(u,e*13,4)
          if (p)prop('stall',p.x,p.y,p.z,1.3,1.3,1.3,u<0?'#d94433':'#ffb226',p.yaw)
        } else {
          const p=bank(u,e*18,10)
          if (p)prop('alpine-hut',p.x,p.y-.4,p.z,1.17,1.17,1.17,'#ffffff',p.yaw+(e>0 ? Math.PI : 0))
        }
        const q=bank(u+4,e*7,1)
        if(q)prop('walker',q.x,q.y,q.z,1,1,1,u<0?'#f75c32':'#29a2cb',q.yaw)
      }
      for(let j=-3;j<=3;j++) {
        const p=bank(j*34,e*11,5)
        if(p)prop('silver-fir',p.x,p.y-.3,p.z,1.3,1.48,1.3,'#194e3f',j)
      }
    }
  } else if (feature==='portal' || feature==='bridge') {
    const span=feature==='bridge'
    arch(span?'bush-bridge':peru?'sun-portal':bali?'split-gate':'ice-vault')
    for (const e of [-1,1]) {
      if (span || ice) {
        for(let i=-4;i<=4;i++) {
          const p=bank(i*9,e*(20+rand()*8),13)
          if (p && ice) prop(berg(i),p.x,p.y-2,p.z,11,9+rand()*17,11,'#ffffff',p.yaw+i)
          else if (p) prop('crag',p.x,p.y-4,p.z,9,10+rand()*25,10,'#65746a',i)
        }
      }
      if (bali) {
        for (const u of [-68,-31,39,71]) house('meru',u,e*21,.74+rand()*.41)
      } else if (peru) {
        for (const u of [-67,-42,39,65]) house('adobe',u,e*16)
      }
      if (!ice) trees(e,17)
      if (peru) {
        for (let j=-5; j<=5; j++) {
          const q=bank(j*10,e*6.6,1.41)
          if (q) prop('llama',q.x,q.y,q.z,1.16,1.16,1.16,'#ffffff',q.yaw+rand())
        }
      }
    }
  } else if(feature==='falls') {
    for (const e of [side,-side]) {
      const p=bank(0,e*53,46)
      if(!p) continue
      const a=p.yaw+(e>0?Math.PI:0)
      const y=H(p.x+Math.sin(a)*16,p.z+Math.cos(a)*16)-.75
      for(const shape of ['sapins-cirque','sapins-falls'] as const) prop(shape,p.x,y,p.z,.46,1.68,.46,'#ffffff',a)
      trees(-e,27)
      break
    }
  } else if(feature==='terraces'||feature==='rice'||feature==='ruins') {
    for(let j=-7;j<=7;j++)for(let level=0;level<6;level++) {
      const p=bank(j*12,side*(15+level*9),8)
      if (!p) continue
      const y=p.y+level*(bali ? 1.04 : 2.4)
      prop('box',p.x,y-6,p.z,12.41,12,10,bali ? '#6d7031' : '#a47548',p.yaw)
      prop('box',p.x,y+.07,p.z,12.48,.3,9.3,bali ? (j%3 ? '#b5cd3e' : '#91c379') : level%2 ? '#91a545':'#d89c42',p.yaw)
    }
    if (bali) house('meru',12,-side*21,1.2)
    if (feature==='ruins') arch('sun-portal')
    trees(-side,15)
  } else if(feature==='tram' || feature==='ice'||feature==='tower') {
    if (feature==='tower') house(peru?'adobe':bali?'meru':'lookout',0,side*21,1.32)
    for (const e of [-1,1]) for(let i=-7;i<=7;i++){
      const p=bank(i*14,e*(30+rand()*19),21)
      if(p && feature==='ice')prop(berg(i),p.x,p.y-2,p.z,16,12+rand()*24,14,'#ffffff',p.yaw+i)
      else if(p)prop('crag',p.x,p.y-6,p.z,14,18+rand()*43,13,ice ? '#a39384' : peru ? '#ad6949':'#686f64',i)
    }
  } else if (feature==='market'||feature==='hamlet'||feature==='temples'||feature==='quay') {
    for(const e of [-1,1])for(let i=-4;i<=4;i++) {
      const u=i*24
      house(peru?'adobe':bali?(i%3===0?'meru':'tile-house'):ice?'chalet':i%3?'cottage':'barn',u,e*18)
      if (feature==='market' || feature==='quay') {
        const p=bank(u,e*8.4,2.7)
        if (p) prop('stall',p.x,p.y,p.z,1.13,1.13,1.13,i%2 ? '#c8382a':'#ffa456',p.yaw)
        const q=bank(u+4,e*6,.75)
        if(q)prop('walker',q.x,q.y,q.z,1,1,1,'#ec902d',q.yaw)
      }
    }
    if (bali) arch('split-gate')
  } else if (feature==='pasture' || feature==='alpacas') {
    for(let i=0;i<24;i++){
      const p=bank(rand()*175-86,side*(8+rand()*21),1.6)
      if(p)prop(peru ? 'llama':'sheep',p.x,p.y,p.z,1.2,1.2,1.2,'#fff6db',rand()*6.28)
    }
    house(peru?'adobe':'barn',21,-side*16)
    trees(-side,18)
  } else {
    trees(side,65)
    trees(-side,43)
    if(feature==='vineyard')for(let i=-12;i<=12;i++)for(let j=0;j<4;j++) {
      const p=bank(i*6,side*(9+j*4),3.2)
      if(p)prop('vine-bay',p.x,p.y,p.z,1,1,1,'#ffffff',p.yaw)
    }
  }
  // An unbroken sequence of foreground details leads into the bigger scenes.
  for(let i=-20;i<=20;i++) {
    const e=i%2 ? -1:1, p=bank(i*6,e*5.94,1)
    if (!p) continue
    const cold=ice && (feature==='ice' || feature==='portal' || feature==='needles')
    if(cold)prop('gneiss',p.x,p.y-.31,p.z,.91,.86,1.1,i%3 ? '#9a9490':'#c9dce4',i)
    else prop('flower-drift',p.x,p.y,p.z,1.22,1.43,1.18,bali?'#ee4935':peru?'#e98d19':ice && i%3 ? '#e8b13c':'#a35bd6',p.yaw)
  }
}
