import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { seeded } from '@terrae/engine/scene-kit'
import type { Sight } from './sight-plan'

const WHITE = '#ffffff'
type Scene = Pick<OpenWorldApi,'w'|'H'|'prop'>

// Each group follows the *curving* lane. Lateral offsets are measured
// from the centre line, not the camera. The two directions see the same site.
export function latitudeSight(site:Sight,{w,H,prop}:Scene) {
  const {s,scene,road}=site
  const t=w.roads.get(road)!.track, rand=seeded(site.seed)
  const {id,waterLevel=0}=w.def
  const arctic=id==='lapland', isles=id==='sweden', nile=id==='egypt', glen=id==='scotland'
  const side=road==='south' ? -1 : site.side
  const forest:Shape=arctic ? 'snow-ghost' : isles ? 'birch' : nile ? 'date-palm' : glen ? 'wind-larch' : 'acacia'
  const leaf=arctic ? WHITE : isles ? '#7fa834' : glen ? '#425d26' : '#658734'
  const lane=trackAt(t,s)

  function station(u:number,v:number) {
    const p=trackAt(t,s+u)
    const [dx,dz]=tangentAt(t,s+u)
    const x=p.x-dz*v,z=p.z+dx*v
    return {x,z,y:H(x,z),yaw:Math.atan2(-dz,dx),level:p.y}
  }
  function place(shape:Shape,u:number,v:number,k=1,r=3,angle=0,ink=WHITE,dy=0) {
    const p=station(u,v)
    if(p.y<waterLevel+.4 || w.roadNear(p.x,p.z).d<4.8+r*k) return
    prop(shape,p.x,p.y+dy,p.z,k,k,k,ink,p.yaw+(v>0 ? Math.PI : 0)+angle)
    return p
  }
  function grove(e:number,start=-75,count=12,distance=14) {
    for(let i=0;i<count;i++) {
      const k=.74+.78*rand()
      place(forest,start+i*13+3*rand(),e*(distance+13*rand()),k,3,rand()*6,leaf,-.44)
    }
  }
  function herd(animal:Shape,e:number,start=-54,count=8) {
    for(let i=0;i<count;i++) {
      const k=animal==='sheep' ? 1.15 : i%5===3 ? .79 : 1.22
      place(animal,start+i*9+rand()*2,e*(8+rand()*6),k,2,rand()*2-.93,animal==='sheep' ? '#fff0d6' : WHITE)
    }
  }
  function flowers(e:number,c:string) {
    for(let i=-16;i<17;i++) place('flower-drift',i*5,e*(5.72+rand()*.95),1.46,.42,0,c)
  }
  function village(house:Shape,e:number,from=-66,count=7) {
    for(let i=0;i<count;i++) {
      const u=from+i*22
      const cottage=house==='falu-house' && i%4===2 ? 'ochre-house' : house
      place(cottage,u,e*(14+rand()*6),.85+rand()*.27,8,.13*rand()-.06)
      if(i%2===0) place('lamp',u+7,e*6,1,.6)
      if(!arctic && !glen) place('pot',u-4,e*7,1.52,1,0,'#fe6b43')
    }
    grove(e,from-15,count*2,32)
  }
  function boats() {
    if(road!=='south') return
    for(let i=0;i<5;i++) {
      const p=station(i*41-76,84+i*42)
      if(H(p.x,p.z)<waterLevel-2)
        prop(nile ? 'felucca' : 'sailboat',p.x,waterLevel,p.z,1.45,1.45,1.45,'#fff2cb',p.yaw+i*.81)
    }
  }
  function columns(e:number,count=9) {
    for(let i=0;i<count;i++) {
      const p=station((i-(count-1)/2)*8,e*14)
      if(p.y<waterLevel+.5 || w.roadNear(p.x,p.z).d<9) continue
      const h=7+rand()*6
      prop('box',p.x,p.y-2,p.z,2.2,h+2,2.2,'#d7a065',p.yaw)
      prop('box',p.x,p.y+h,p.z,3.8,1.42,3.8,nile ? '#488383' : '#edbe8e',p.yaw)
    }
  }
  function viaduct(x:number,z:number,y:number,a:number,k:number,n:number) {
    const dx=Math.cos(a), dz=-Math.sin(a)
    for(let i=-n;i<=n;i++) {
      const u=x+32*k*i*dx, v=z+32*k*i*dz
      if(w.roadNear(u,v).d<5+21*k) return
    }
    for(let i=-n;i<=n;i++) prop('dale-arch',x+32*k*i*dx,y,z+32*k*i*dz,k,k,k,WHITE,a)
    if(k>.5) prop('dale-train',x,y+33*k,z,k,k,k,WHITE,a)
  }
  function gorge(e:number,opening:boolean) {
    for(let j=-5;j<=5;j++) {
      if(opening && (Math.abs(j)<2 || (j<0 && j>=-4))) continue
      const p=station(j*23,e*(32+rand()*6))
      if(w.roadNear(p.x,p.z).d<29) continue
      prop('siq-wall',p.x,Math.min(p.level+9,p.y),p.z,1.04,.69+rand()*.78,.91,WHITE,p.yaw+rand()*.46)
      const foot=station(j*23+4,e*20)
      if(w.roadNear(foot.x,foot.z).d>18)
        prop('crag',foot.x,foot.y-3,foot.z,11,11+rand()*21,9,'#ba5e42',foot.yaw+rand())
    }
  }

  switch(scene) {
    case 'igloos':
    case 'cabins':
      village('polar-cabin',side,29,4)
      for (let j = -6; j <= 10; j++) {
        const k = .74 + .28 * Math.sin(j * 7.7)
        place('snow-drift', j * 7, side * (8.2 + k), 1.66 * k, 1.48, j * .21, '#e1ecff', -.35)
      }
      // Frame the low roofs with a denser second stand on the inland bank.
      for(let j=0;j<20;j++) {
        const u=j*12-104
        place('snow-ghost',u,side*(36+rand()*12),1.35+rand()*.78,3,rand()*6)
        place('snow-pole',u,-side*6.2,1,.32)
        if(j%3===0) place('snow-ghost',u,side*9.6,.72+rand()*.36,3)
      }
      for(let j=-3;j<=1;j++) place('glass-igloo',j*15,side*(15+rand()*6),1.16,5)
      herd('reindeer',-side,32,5)
      grove(-side,-89,6,13)
      break
    case 'lavvu':
    case 'sled':
      for(let j=-3;j<=3;j++) place('lavvu',j*18,side*(13+rand()*9),.77+rand()*.66,5)
      herd('reindeer',-side)
      grove(side,-90,14,32)
      break
    case 'ice':
    case 'iceChapel':
      place('ice-vault',0,side*33,1.14,22)
      if(scene==='iceChapel') place('stave-church',-40,side*24,1.52,10)
      for(let i=0;i<10;i++) place('crag',i*14-62,-side*(14+rand()*16),3+rand()*6,1.15,i,'#96cdf3')
      grove(side,-76,11,45)
      break
    case 'tent':
    case 'camp':
      for(let j=-2;j<=2;j++) place('caravan-tent',j*22,side*(19+rand()*7),1.12,8)
      herd('camel',scene==='tent' ? side : -side,-36,6)
      grove(side,-90,13,35)
      break
    case 'treasury': {
      // Carve out the centre of one cliff for the two-storey facade.
      const e=1
      gorge(-e,false)
      gorge(e,true)
      const p=station(0,e*34)
      const y=Math.min(p.y,lane.y+2)
      prop('treasury',p.x,y,p.z,.86,.75,.86,WHITE,p.yaw+Math.PI+.94)
      for(let i=-1;i<2;i++) {
        const q=station(i*25,e*65)
        prop('siq-wall',q.x,y-3,q.z,1.38,1.44+rand()*.34,1.11,WHITE,q.yaw)
      }
      place('caravan-tent',-68,18,1.14,8)
      for(let j=0;j<3;j++) place('camel',-69+j*6,10,1.27,2,-.5+j*.32)
      for(let j=0;j<44;j++) {
        const u=-177+j*5.5
        const e=j%2 ? 1 : -1
        const k=1+rand()*3.5
        place('crag',u,e*(10+rand()*7),k,1.2,j,j%3 ? '#c16d42' : '#f0af72',-k*.36)
        if(j%4===0) place('acacia',u,e*16,1.24,4,.34,'#9b9235')
      }
      flowers(1,'#ff577d')
      break
    }
    case 'siq': gorge(1,false); gorge(-1,false); break
    case 'rockbow':
      place('arch',0,side*33,1.91,12)
      gorge(-side,false)
      herd('camel',side)
      break
    case 'giza':
      // Behind the fields, away from the thinner road cut.
      for(const [x,z,k] of [[-3350,1620,1.98],[-3120,1650,1.6],[-2920,1750,1.18]])
        prop('giza-pyramid',x,H(x,z)-2,z,k,k,k,WHITE,.35)
      for (let j = -12; j <= 12; j++) {
        const e = j % 3 ? -1 : 1
        if (j % 4 === 0) place('fan-palm', j * 11.1, e * (11.4 + Math.cos(j) * 1.15), 1.1 + .21 * Math.sin(j), 3.9, j, '#729437', -.28)
        place('flower-bush', j * 9.7, -8.3, .92 + .28 * Math.cos(j), 2.1, j, j % 2 ? '#f44a68' : '#f8aa1c', -.26)
      }
      place('sphinx',22,-31,1.17,21,-1.93)
      grove(-1,-196,3,11)
      for (let i=0;i<8;i++) {
        const p=station(-158+i*10,-7.2)
        prop('stonewall',p.x,p.y-.18,p.z,1.02,1.04,1.02,'#f5c087',p.yaw)
        if(i%2===0) place('bougainvillea',-158+i*10,-9,1.53,1,0,'#ff2274')
      }
      flowers(-1,'#fc2989')
      for(let j=0;j<8;j++) place('date-palm',-183+j*14,10+rand()*10,1.04,4,j,'#589032')
      for(let j=0;j<6;j++) place('bougainvillea',-96+j*9,-10,1.84,1,0,'#ff2274')
      boats()
      break
    case 'sphinx':
      place('sphinx',0,side*34,1.25,21)
      columns(-side)
      break
    case 'pylons':
    case 'sanctuary':
      place('nile-temple',0,side*32,1.2,19)
      for (const j of [-1,1]) place('obelisk',j*21,side*13,.72,4)
      columns(-side)
      grove(side,-77,12,52)
      break
    case 'obelisk':
      for(const e of [-1,1]) {
        place('obelisk',0,e*14,1.26,4)
        grove(e,-81,14,21)
      }
      break
    case 'tombs':
    case 'dunes':
      for(let i=0;i<7;i++) {
        const p=station(i*34-95,side*(68+rand()*38))
        if (w.roadNear(p.x,p.z).d<53) continue
        if(scene==='tombs') prop('giza-pyramid',p.x,p.y-1,p.z,.33,.32+rand()*.41,.33,WHITE,i)
        else prop('crag',p.x,p.y-5,p.z,38,21+rand()*29,27,'#f1bb6b',p.yaw)
      }
      herd('camel',-side)
      break
    case 'beacon':
    case 'wharf':
    case 'wreath':
    case 'boathouses':
      village(isles ? 'falu-house' : 'croft',side,-99,4)
      village(isles ? 'falu-house' : 'croft',side,38,4)
      if(scene==='wreath' || scene==='wharf') place('midsummer-pole',0,side*13,1.34,6,1.19)
      if(scene==='beacon' || scene==='wreath' || scene==='wharf') {
        if(road==='south') {
          const p=station(144,173)
          for(let j=0;j<4;j++) prop('crag',p.x+22*j,waterLevel-6,p.z+6*j,35,17-j*2,34,'#c28f79',j)
          prop('skerry-light',p.x,waterLevel+10,p.z,1.5,1.5,1.5,WHITE)
        } else place('skerry-light',0,side*18,1,6)
      }
      if (isles) for (let j = -14; j <= 14; j++) {
        const u = j * 8
        const k = 1.2 + 1.2 * (1 + Math.cos(j * 5.2))
        place('split-rock', u, -side*(15 + 5*Math.sin(j)), k, 1.28, j, j%2 ? '#db9980' : '#b47965', -k*.52)
        if (j % 4 === 1) place('birch',u,side*10,1.22,3,j,'#93b622',-.4)
      }
      if(scene==='wreath') {
        // The jetty starts in the bank and continues to the boat.
        for(let j=0;j<7;j++) {
          const z=1882+j*4
          prop('box',-3705,waterLevel+1.4,z,3.8,.4,3.96,'#a56e43')
          for(const e of [-1,1]) prop('box',-3705+e*1.76,waterLevel-.82,z,.3,6,.3,'#653e32')
        }
        prop('llaut',-3698,waterLevel,1902,1.34,1.34,1.34,WHITE,.21)
        for(let i=0;i<12;i++){
          const x=-3810+i*19, z=1878+rand()*12
          prop('crag',x,H(x,z)-2,z,7+rand()*9,3+rand()*4,7,'#cc9283',i)
        }
        for(const [x,z] of [[-3470,1975],[-3360,2140],[-3250,2250],[-3610,2170]]) {
          prop('crag',x,waterLevel-4,z,48,13,35,'#d58f79')
          prop('falu-house',x,waterLevel+8,z,1.4,1.4,1.4,WHITE,-1.5)
          prop('wind-larch',x+9,waterLevel+7,z+5,1.2,1.2,1.2,'#345f24',1.8)
        }
        for(let j=0;j<31;j++) {
          const u=j*4-107
          const p=station(u,-7)
          for(const lift of [.56,1.03])
            prop('box',p.x,p.y+lift,p.z,4.03,.18,.19,'#cf4d30',p.yaw)
          prop('box',p.x,p.y+.54,p.z,.21,1.7,.21,'#ad361f',p.yaw)
        }
      }
      flowers(side,isles ? '#c365d9' : '#d09c26')
      boats()
      break
    case 'dala':
    case 'dale':
      place('dala-horse',0,side*15,1.35,6)
      village('falu-house',-side)
      flowers(side,'#d263b4')
      break
    case 'sails':
      for(let j=-1;j<2;j++) place('windmill',j*49,side*(20+rand()*20),1.34,8)
      grove(-side)
      flowers(side,'#fed338')
      break
    case 'millValley':
      village('ochre-house',side)
      for(let i=-2;i<=2;i++) place('windmill',i*31,-side*22,1,8)
      break
    case 'keep':
      prop('loch-keep',-3650,waterLevel+4,1964,1.5,1.5,1.5,WHITE,-.64)
      for(let i=0;i<16;i++) {
        const a=i*Math.PI/8
        prop('crag',-3650+Math.cos(a)*29,waterLevel-1,1964+Math.sin(a)*27,10,6+rand()*4,8,'#685947',a)
      }
      for(let j=0;j<27;j++) {
        const u=40+j*8
        const e=j%2 ? 1 : -1
        const k=1.6+rand()*3.9
        place('gneiss',u,14+rand()*13,k,1.1,j,'#705a58',-.5)
        for(let l=0;l<4;l++) place('heath',u+l*2+rand(),e*(6.55+rand()*4.1),.54+rand()*.65,1,l,l%3 ? '#8a526c' : '#934991')
        if(j%3===0) place('gorse',u,-13,1.46,2,j,'#df9425')
      }
      for (let j = -14; j < 17; j++) {
        const u = 127 + j * 7.2
        place('split-rock', u, 16.8 + Math.sin(j) * 2.5, 2.8, 1.25, j, '#796362', -1.32)
        place('flower-bush', u, -8.2 - Math.cos(j) * 1.51, 1.1 + .22 * Math.sin(j), 1.7, j, j%4 ? '#b05693' : '#e49d28', -.51)
      }
      viaduct(-3650,1911,waterLevel-3,Math.PI/2,.27,5)
      viaduct(-3900,1610,waterLevel+22,.05,1.38,5)
      herd('highland-cow',-1,100,10)
      flowers(-1,'#bf5ebb')
      place('wind-larch',29,-13,1.68,4,1.4,'#536224')
      break
    case 'viaduct': {
      const p=station(0,side*91)
      viaduct(p.x,p.z,p.y,p.yaw,.94,4)
      village('croft',-side,-24,3)
      break
    }
    case 'highland':
    case 'pasture':
    case 'antlers':
    case 'heather':
      herd(scene==='antlers' ? 'reindeer' : scene==='highland' ? 'highland-cow' : 'sheep',side,-66,14)
      grove(-side)
      if(!arctic) flowers(side,glen ? '#b967b3' : '#efbb48')
      break
    case 'broch':
    case 'stones':
    case 'cairns':
      for(let j=0;j<14;j++) {
        const a=j*Math.PI/7, k=scene==='broch' ? 1.7 : .94
        const p=station(Math.cos(a)*11*k,side*(25+Math.sin(a)*11*k))
        if(p.y<=waterLevel || w.roadNear(p.x,p.z).d<10) continue
        prop('crag',p.x,p.y-1,p.z,1.96*k,(4+rand()*4)*k,2.16*k,arctic ? '#9eaacc' : '#807468',a)
      }
      grove(-side)
      break
    case 'falls': {
      const p=station(0,side*53)
      for(const shape of ['sapins-cirque','sapins-falls'] as const)
        prop(shape,p.x,p.y-1,p.z,.48,1.78,.48,WHITE,p.yaw+(side>0 ? Math.PI : 0))
      grove(-side)
      break
    }
    case 'crofts': village('croft',side); herd('sheep',-side); break
    case 'columns': columns(side); grove(-side); break
    case 'ruins':
    case 'towers':
      for(let i=-2;i<=2;i++) place(glen ? 'tower' : 'adobe',i*24,side*23,1.3,10)
      if(!glen) columns(-side,6)
      break
    case 'market':
    case 'village':
    case 'bazaar':
      village(isles ? 'falu-house' : 'adobe',side)
      for(let j=-5;j<6;j++) place('stall',j*10,-side*10,1,4,0,j%2 ? '#f34a26' : '#fdb629')
      break
    case 'terraces':
    case 'oasis':
    case 'orchard':
      for(const e of [-1,1]) for(let j=0;j<3;j++) grove(e,-85+j*2,14,9+14*j)
      if (!isles) flowers(side,'#ed4e67')
      break
    case 'lookout':
    case 'observatory':
      place('lookout',0,side*21,1.65,8)
      grove(-side)
      break
    case 'forest':
    case 'birches':
      for(const e of [-1,1]) {
        grove(e,-81,14,9)
        grove(e,-78,14,24)
      }
      break
  }
}
