import { groundColour } from './ground-colour'
import { LATITUDE_WORLDS, type Latitude } from '../shared/open-world/worlds/latitudes'
import { tangentAt } from '@terrae/engine/simulation'
import { smoothstep, vnoise } from '@terrae/engine/scene-kit'
import { hills, ridges, peak, ringNoise, type BackdropLayer } from './painted-backdrop'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'

const horizon: Record<Latitude,BackdropLayer[]> = {
  lapland: [
    {r:9700,colour:'#7289c3',snow:990,haze:.29, height:a=>hills(a,740,1020,10,26)},
    {r:6200,colour:'#4e6d91',snow:720,haze:.22, height:a=>hills(a,330,640,12,16)},
    {r:4200,colour:'#324c65',haze:.27,height:a=>hills(a,120,350,13,39)+ringNoise(a,288,54)*24},
  ],
  jordan: [
    {r:12300,colour:'#98556c',haze:.24,relief:'sandstone',height:a=>ridges(a,1240,1260,18,8)},
    {r:7800,colour:'#d8784f',haze:.2,relief:'sandstone',height:a=>hills(a,410,690,13,7)+
      870*smoothstep(.33,.51,ringNoise(a,22,17))+180*ringNoise(a,104,8)},
    {r:6300,colour:'#b15037',haze:.16,height:a=>hills(a,190,490,19,64)},
  ],
  egypt: [
    {r:12500,colour:'#b18a99',haze:.34,height:a=>ridges(a,360,540,12,28)},
    {r:7500,colour:'#d4a074',haze:.31,height:a=>hills(a,150,360,12,33)},
    {r:5300,colour:'#e9b879',haze:.24,height:a=>hills(a,45,145,7,10)},
  ],
  sweden: [
    {r:10900,colour:'#6d8ca0',haze:.34,height:a=>hills(a,260,480,13,73)},
    {r:7100,colour:'#44756f',haze:.28,height:a=>hills(a,118,290,11,19)},
    {r:5300,colour:'#48714f',haze:.24,height:a=>hills(a,55,132,21,6)+ringNoise(a,250,6)*17},
  ],
  scotland: [
    {r:12200,colour:'#58628a',haze:.32,relief:'granite',height:a=>ridges(a,1260,1690,16,24)+peak(a,2.7,.3,1340)},
    {r:8100,colour:'#5a6576',haze:.21,relief:'granite',height:a=>ridges(a,720,1080,17,28)+ridges(a,0,290,75,3)},
    {r:5900,colour:'#56682b',haze:.25,height:a=>hills(a,150,725,14,9)},
  ],
}

const leaves = { lapland:'#315666', scotland:'#415d36', sweden:'#629535', jordan:'#828339', egypt:'#639632' }
const trees: Record<Latitude,Shape> = {
  lapland:'snow-ghost', scotland:'wind-larch', sweden:'birch', jordan:'acacia', egypt:'date-palm',
}

function glenView(id: Latitude,x:number,z:number) {
  return id==='scotland' && x>-4130 && x<-3300 && z>1480
}

function kit(id: Latitude, base: number): WorldKit {
  const snow=id==='lapland', isles=id==='sweden', nile=id==='egypt', rose=id==='jordan'
  const desert=nile || rose
  return {
    tarmac: snow ? '#3d4760' : desert ? '#6d5957' : isles ? '#605d64' : '#4e4e53',
    sea:true, waterClass: snow ? 'glacial-milky' : isles ? 'sea' : nile ? 'karst-blue' : rose ? 'med-turquoise' : 'deep-blue',
    lakeBounds:{x0:-10500,x1:10500,z0:1280,z1:4320},
    fineWater:[{x0:-5150,x1:-2610,z0:1800,z1:2450}],
    backdrop:horizon[id], backdropBase:base,
    ground(x,z,y,slope,_w,out) {
      const field=vnoise(x/179,z/147), grain=vnoise(x/39,z/33)
      const h=y-base
      if (snow) {
        out.copy(groundColour('#f1f6ff')).lerp(groundColour('#a6bfeb'),smoothstep(-.4,.74,field+.3*grain))
        out.lerp(groundColour('#576486'),smoothstep(.41,1.1,slope))
      } else if (desert) {
        const beds=Math.sin(h*.27+.011*x+.029*z+grain*.51)
        out.copy(groundColour(rose ? '#e19a63' : '#f7d184')).lerp(groundColour(rose ? '#c3654e' : '#d8a464'),.47+.31*field+.19*beds)
        out.lerp(groundColour(rose ? '#8e3841' : '#ae6e40'),smoothstep(.18,.79,slope+.08*grain))
        if (nile && h<56) {
          const patch=Math.sin(Math.floor((x+z*.24)/79)*6.8+Math.floor(z/51)*3.9)
          out.lerp(groundColour(patch>.38 ? '#d5af41' : patch>-.28 ? '#548234' : '#8ead32'),1-smoothstep(12,55,h+field*25))
        }
      } else {
        out.copy(groundColour(isles ? '#b5c949' : '#a9ac3a')).lerp(groundColour(isles ? '#3f7632' : '#576722'),smoothstep(-.58,.44,field+grain*.32))
        if (!isles) out.lerp(groundColour('#8a497a'),.78*smoothstep(.2,.62,grain+field*.26))
        const rock=Math.max(smoothstep(.24,.81,slope+.13*grain),isles ? 1-smoothstep(1,8,h) : smoothstep(770,1070,h+field*169))
        out.lerp(groundColour(isles ? '#d19880' : '#625d64'),rock)
      }
      out.multiplyScalar(.96+.09*field+.12*grain)
    },
    scatter(x0,z0,size,{H,rand,w,prop}) {
      const limit=snow ? 302 : isles ? 395 : desert ? 95 : 175
      for(let j=0;j<limit;j++) {
        const x=x0+rand()*size, z=z0+rand()*size, y=H(x,z)
        if (y<base-4 && z>1890 && !snow && !rose && j%9===0) {
          if (Math.abs(x+3650)>240 || z>2200)
            prop(nile ? 'felucca' : 'sailboat',x,base,z,1.35,1.35,1.35,'#fff7e2',j)
          continue
        }
        if(y<base+.9 || w.roadNear(x,z).d<26) continue
        if(glenView(id,x,z) || (nile && x>-3940 && x<-2740 && z>1350 && z<1950)) continue
        const high=y-base>(snow ? 420 : isles ? 480 : 535)
        const patch=vnoise(x/131,z/118)
        if(high || Math.abs(H(x+6,z)-y)>3 || (isles && y-base<6) || (desert && y-base>58)) {
          if (j%3===0 && patch>-.38) {
            const k=3+rand()*14
            if (rose && w.roadNear(x,z).d>49) prop('siq-wall',x,y-6,z,1.45,1.3+rand(),1.45,'#ffffff',j)
            else prop('crag',x,y-1.6,z,k,k*(isles ? .42 : .8),k,isles ? '#d59781' : snow ? '#b1c6de' : desert ? '#ce8650' : '#635766',j)
          }
        } else if(patch>(isles || snow ? -.3 : .14)) {
          const k=.74+rand()*.82
          const shape=(!desert && j%3!==0) ? 'forest-fir' : trees[id]
          prop(shape,x,y-.48,z,k,k*(.86+rand()*.68),k,shape==='forest-fir' ? snow ? '#82a6c1' : '#214e35' : leaves[id],j)
        }
      }
    },
    place() {},
  }
}

export const LATITUDE_KITS = Object.fromEntries(LATITUDE_WORLDS.map(def=>
  [def.id,kit(def.id as Latitude,def.waterLevel!)]))

type Tile = Pick<OpenWorldApi,'w'|'H'|'rand'|'prop'>
export function latitudeVerge(id:Latitude,x0:number,z0:number,size:number,{w,H,rand,prop}:Tile) {
  const snow=id==='lapland', isles=id==='sweden', glen=id==='scotland', nile=id==='egypt'
  const water=w.def.waterLevel!
  for (const {track:t} of w.roads.values()) for(let i=2;i<t.n-1;i+=2) {
    if(t.x[i]<x0 || t.z[i]<z0 || t.x[i]>=x0+size || t.z[i]>=z0+size) continue
    const [dx,dz]=tangentAt(t,t.s[i])
    const side=i%4 ? 1 : -1
    const edge=side*(8+rand()*8)
    const x=t.x[i]-dz*edge, z=t.z[i]+dx*edge, y=H(x,z)
    if(y<water+.8 || w.roadNear(x,z).d<7.7 || (glenView(id,x,z) && side>0)) continue
    const patch=Math.sin(i/26+side)+Math.sin(i/61)
    const k=.73+rand()*.67
    if (patch>.22 && (snow || isles || y-water<(glen ? 540 : 100))) {
      prop(trees[id],x,y-.45,z,k,k*(1+rand()*.33),k,leaves[id],i)
    } else if(i%6===0) {
      prop('gneiss',x,y-.43,z,k*1.6,k*1.69,k*1.3,snow ? '#d4e5f4' : isles ? '#dfa891' : glen ? '#5d5354' : '#bd7151',i)
    } else if(!snow) prop(glen ? 'gorse' : 'shrub',x,y-.12,z,k,k,k,glen ? '#b0a32a' : leaves[id],i)
    const u=t.x[i]-dz*side*5.59, v=t.z[i]+dx*side*5.59
    const b=H(u,v)
    if (w.roadNear(u,v).d<5 || b<water+.5) continue
    const yaw=Math.atan2(-dz,dx)
    if(snow) {
      if(i%8<4) prop('snow-pole',u,b,v,1,1,1,'#ff5424',yaw)
      prop('crag',u,b-.38,v,3.8,.78,1.14,'#e3efff',yaw)
    } else if(glen || isles || (nile && y-water<67)) {
      prop('flower-drift',u,b,v,1.29,k*(glen ? 1.77 : 1.2),1.3,glen && i%10 ? '#bf5fbb' : isles ? '#bf85ed' : '#ffcb28',yaw)
    } else if(i%8===0) prop('spinifex',u,b,v,1,1,1,'#e6bb65',yaw)
    if (patch<.34 && (glen || (nile && y-water<60))) {
      const a=t.x[i]-dz*side*7.2, c=t.z[i]+dx*side*7.2
      const rise=H(a+dx*4,c+dz*4)-H(a-dx*4,c-dz*4)
      if(Math.abs(rise)<1.76 && w.roadNear(a,c).d>6.1 && H(a,c)>water+1)
        prop(glen ? 'fell-wall' : 'stonewall',a,H(a,c),c,glen ? 2.04 : .82,1,1,'#ffffff',yaw,Math.atan2(rise,8))
    }
  }
}
