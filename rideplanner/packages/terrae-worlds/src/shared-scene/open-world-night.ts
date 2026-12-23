import * as THREE from 'three'
import { ROAD_UNIFORMS } from '@terrae/engine/scene-kit'
import { seeded } from '@terrae/engine/scene-kit'
import type { Sight } from './sight-plan'

export function litFrontage(name: string) {
  return name === 'lantern-post' || name === 'festival-lights' || /^(temple|pagoda|tile-house|paifang)(-far)?$/.test(name)
}

// Give only the paper lanterns and illuminated windows the lamp joint.
// Full buildings use the same material as their simpler distant meshes.
export function lightWindows(name:string, g:THREE.BufferGeometry) {
  if(g.hasAttribute('aPart') || !litFrontage(name)) return
  const post=name==='lantern-post', cord=name==='festival-lights'
  const pos=g.getAttribute('position'),colour=g.getAttribute('color')
  const groups=new Float32Array(pos.count)
  for(let i=0;i<pos.count;i+=3) {
    const r=colour.getX(i), b=colour.getZ(i), green=colour.getY(i)
    const x=pos.getX(i), y=pos.getY(i)
    const lamp=post ? Math.abs(x)>.31 && y<4.26 && y>2.66
      : cord ? r>.5 && y>5.85 : r>.63 && green<.12 && b<.035
    const window=!post && !cord && b>r*1.6 && b>green*1.25 && green<.073 && r<.052 && y<5.4
    if(lamp || window) groups.fill(lamp ? 101 : 1+Math.floor(Math.abs(x)),i,i+3)
  }
  g.setAttribute('aPart',new THREE.BufferAttribute(groups,1))
}

// One moving pool of warm light on the actual road triangles, including
// bends and banked corners. Keep the shared road material unchanged.
export function bikeLamp(
  base: THREE.Material,
  origin: { x: number; z: number },
  light?: { texture: THREE.DataTexture; centre: THREE.Vector2; span: number },
  passage?: { key: string; glsl: string },
) {
  const mount = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const material=base.clone()
  const beam={value:new THREE.Vector4()}
  const power={value:0}
  const elapsed = { value: 0 }
  const compile=base.onBeforeCompile
  const key=base.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+(light ? '|ride-beam-street' : '|ride-beam')+(passage ? '|passage-'+passage.key : '')
  material.onBeforeCompile=(sh,renderer)=>{
    compile.call(base,sh,renderer)
    Object.assign(sh.uniforms,{rideBeam:beam,ridePower:power})
    if (light) {
      sh.uniforms.streetGlow = { value: light.texture }
      sh.uniforms.streetWet = ROAD_UNIFORMS.wet
      sh.uniforms.streetCentre = { value: light.centre }
      sh.fragmentShader = 'uniform sampler2D streetGlow; uniform vec2 streetCentre; uniform float streetWet;\n' + sh.fragmentShader
    }
    // Interpolate a single signed marker at the beginning and end of
    // town. Positive surface IDs (including map and review surfaces) keep
    // their standard meaning.
    sh.fragmentShader = sh.fragmentShader.replace('floor(vSurf + 0.5)', '(vSurf < -1.5 ? 3.0 : floor(vSurf + 0.5))')
    if (passage) {
      sh.uniforms.passageTime = elapsed
      sh.vertexShader = 'attribute vec3 aPassage; varying vec3 vPassage;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPassage = aPassage;')
      sh.fragmentShader = 'varying vec3 vPassage; uniform float passageTime;\n' + sh.fragmentShader
    }
    sh.vertexShader='varying vec2 vRideRoad;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vRideRoad = position.xz;')
    sh.fragmentShader='varying vec2 vRideRoad; uniform vec4 rideBeam; uniform float ridePower;\n'+sh.fragmentShader.replace(
      '#include <opaque_fragment>',`
      ${passage?.glsl ?? ''}
      if (ridePower > .001) {
        vec2 rel = vRideRoad - rideBeam.xy;
        float ahead = dot(rel,rideBeam.zw);
        float side = abs(dot(rel,vec2(-rideBeam.w,rideBeam.z)));
        float cone = 1.-smoothstep(.2,1.,side/(.39+max(0.,ahead)*.19));
        float rangeK = smoothstep(.5,5.,ahead)*(1.-smoothstep(8.,29.,ahead));
        // Cool reflected skylight on the road around the lamp. The warm
        // core and the broad, softer spill move with the handlebar.
        vec2 grain = fract(vRideRoad * vec2(.62,.85)) -.5;
        float gleam = .82 + .18 * (1.-dot(grain,grain)*2.);
        outgoingLight += vec3(.011,.022,.054)*ridePower*gleam;
        outgoingLight += (vec3(.46,.395,.25)*cone + vec3(.039,.042,.058)*(1.-smoothstep(0.,4.,side)))
          *rangeK*ridePower*gleam;
        ${light ? `
        vec2 st = (vRideRoad - streetCentre) / ${light.span.toFixed(1)};
        float falloff = 1. - smoothstep(.3, .46, length(st));
        float amber = texture2D(streetGlow, st + .5).r * falloff;
        outgoingLight += vec3(.38,.132,.029) * ridePower * gleam * amber;
        // Wet macadam picks up a longer broken reflection of the lit frontage.
        if (streetWet > .01 && falloff > .01) {
          vec2 ripple = vec2(grain.x,grain.y)*.002;
          vec2 line = rideBeam.zw*.028;
          float reflection = texture2D(streetGlow, st+.5+line+ripple).r*.64
            + texture2D(streetGlow, st+.5+line*1.85+ripple).r*.36;
          outgoingLight += vec3(.86,.34,.085)*reflection*falloff*ridePower*streetWet*gleam;
        }
        ` : ''}
      }
      #include <opaque_fragment>`)
  }
  return {
    material,
    setElevation(elevation: number, dt = 0) {
      elapsed.value += dt
      power.value = 1 - THREE.MathUtils.smoothstep(elevation, 0, 9)
    },
    aim(pose: (mount: THREE.Vector3, forward: THREE.Vector3) => void) {
      if (!power.value) return
      pose(mount, forward)
      // The road shader reads the network's unshifted vertex coordinates.
      beam.value.set(mount.x + origin.x, mount.z + origin.z, forward.x, forward.z)
    },
  }
}

// A fixed pool of paper lanterns follows the nearest festival. The lights
// rise from each street independently of the direction it is approached.
export function lanternFlight(root:THREE.Group, sites:Sight[], height:(x:number,z:number)=>number) {
  const anchors=sites.filter(p=>p.kind==='lanterns'||p.kind==='retreat'||p.kind==='harbour'||p.kind==='village'||p.kind==='summit')
  if(!anchors.length) return
  const rand=seeded(709)
  const points=Array.from({length:42},(_,i)=>({x:rand()*106-53,z:rand()*104-52,phase:rand(),scale:.55+rand()*.63,i}))
  const mat=new THREE.MeshBasicMaterial({color:'#ff9d38',transparent:true,depthWrite:false})
  const mesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(.63,.39,1.3,7),mat,points.length)
  mesh.frustumCulled=false
  const obj=new THREE.Object3D()
  const ink=new THREE.Color()
  root.add(mesh)
  for(const p of points)mesh.setColorAt(p.i,ink.setRGB(1.7,.58+rand()*1.64,.6+rand()))
  let anchor:Sight|undefined
  let base=0
  return {
    update(x:number,z:number,time:number,elevation:number){
      mesh.visible=false
      if(elevation>=14)return
      const next=anchors.find(p=>Math.hypot(p.x-x,p.z-z)<452)
      if(!next)return
      if(anchor!==next){
        anchor=next
        base=height(anchor.x,anchor.z)
      }
      mesh.visible=true
      mat.opacity=(1-THREE.MathUtils.smoothstep(elevation,2,14))*(1-THREE.MathUtils.smoothstep(Math.hypot(anchor.x-x,anchor.z-z),330,452))
      for(const p of points){
        const a=(time*.013+p.phase)%1
        obj.position.set(anchor.x+p.x+a*21,base+11+a*52,anchor.z+p.z+4*Math.sin(time*.26+p.i))
        obj.scale.setScalar(p.scale*THREE.MathUtils.smoothstep(a,0,.1)*(1-THREE.MathUtils.smoothstep(a,.76,1)))
        obj.rotation.z=.16*Math.sin(time*.47+p.i)
        obj.updateMatrix()
        mesh.setMatrixAt(p.i,obj.matrix)
      }
      mesh.instanceMatrix.needsUpdate=true
    },
    dispose(){mat.dispose()},
  }
}
