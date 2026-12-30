import { sightStation } from '../../packages/terrae-worlds/src/shared-scene/stage-approaches'
import * as T from 'three'
import { trackAt, tangentAt } from '@terrae/engine/simulation'
import { makeSky, makeClouds, lightForSpec, patchFogChunks, makeToon, bindWater, makeWater, roadShading } from '@terrae/engine/scene'
import { prepareModels } from '../../packages/terrae-worlds/content'
import { scenicLandscape, SCENIC_FOG } from '../../packages/terrae-worlds/scenery'
import { prepareRoute } from '../../src/components/world3d/world-stream'
import { GRAND_TOURS, grandStages } from '../../src/ride/grand-tours'
import { riderFrom } from '../../src/lib/ride-time'
import { scenicRoute } from '../../src/ride/scenic-routes'

patchFogChunks()
const renderer = new T.WebGLRenderer({antialias:true})
renderer.setSize(768,432)
document.body.append(renderer.domElement)
const stages = GRAND_TOURS.flatMap(tour=>grandStages(tour,20,riderFrom(null,{effort:'race'})))
await prepareModels('grand-2027',true)
window.snap = (index, options={})=>{
  const stage = stages[index]
  const {track} = prepareRoute(scenicRoute(stage).elevationData)
  const scene = new T.Scene()
  const season = options.season ?? 'summer'
  const L = lightForSpec(options.light ?? 'midday',season)
  const dir = new T.Vector3(-0.79,0.78,-0.23).normalize()
  const sun = new T.DirectionalLight(L.sun,L.sunI*Math.PI)
  sun.position.copy(dir).multiplyScalar(1000)
  scene.add(new T.HemisphereLight(L.hemiSky,L.hemiGround,L.hemiI*Math.PI),sun)
  scene.fog = new T.Fog(L.fog,SCENIC_FOG.near,SCENIC_FOG.far)
  const sky = makeSky(dir,L,false)
  const toon = makeToon()
  const clouds = makeClouds(track,toon,.32,false,false,true)
  const mats = {ourBase:roadShading(toon({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:-4})),
    ourOver:toon({vertexColors:true,polygonOffset:true,polygonOffsetUnits:-8}),water:bindWater(makeWater(L,true,false),dir)}
  const land = scenicLandscape(scene,track,stage.style,season,mats)
  const monument = scene.getObjectByName(stage.style.landmark)
  const target = sightStation(stage.style.landmark,track.total)
  const s = options.back ? track.total-options.back : target-(options.approach??(44+index%4*3))
  land.update(s)
  clouds.setWindow(s)
  const camera = new T.PerspectiveCamera(options.fov??58,16/9,.3,125000)
  const pos = trackAt(track,s)
  const look = trackAt(track,s+25)
  const [tx,tz] = tangentAt(track,s)
  const height = options.height??2.3
  camera.position.set(pos.x,pos.y+height,pos.z)
  camera.lookAt(look.x-tz*(options.pan??0),look.y+height+(options.pitch??2),look.z+tx*(options.pan??0))
  if (monument && !options.back) {
    const box = new T.Box3().setFromObject(monument)
    const aim = box.getCenter(new T.Vector3())
    const forward = trackAt(track,target)
    aim.lerp(new T.Vector3(forward.x,aim.y,forward.z),options.road??.33)
    aim.y = forward.y + (box.max.y-forward.y)*(options.fraction??.36)
    camera.lookAt(aim)
  }
  sky.position.copy(camera.position)
  scene.add(sky,clouds)
  renderer.render(scene,camera)
  const url = renderer.domElement.toDataURL('image/jpeg',.94)
  land.dispose()
  for (const o of [sky,clouds]) { o.geometry.dispose(); o.material.dispose() }
  Object.values(mats).forEach(m=>m.dispose())
  return {url,name:stage.name,id:stage.id}
}
