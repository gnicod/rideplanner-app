import * as THREE from 'three'
import { model, type Point } from './frontier-models'
import { coastalMirror } from './coastal-detail'

// A continuous circuit in the deep water outside the church landing.
// Local +X is the bow. Derive heading and apparent wake from the same velocity.
export function ferryPose(time: number) {
  const phase = (time - 43) * .034
  const dx = -150 * Math.cos(phase), dz = 70 * Math.sin(phase)
  return {
    x: -1230 - 150 * Math.sin(phase), z: 1765 - 70 * Math.cos(phase),
    yaw: Math.atan2(-dz, dx), speed: Math.hypot(dx, dz) * .034,
  }
}

export function ferryGeometry() {
  const { tri, shell, finish } = model()
  const cream = '#fff5db', red = '#d83429', navy = '#193959', glass = '#295976'
  function ring(x: number, y: number, z: number, w: number, d: number): Point[] {
    return [[x-w,y,z-d], [x+w,y,z-d], [x+w,y,z+d], [x-w,y,z+d]]
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, ink: string) {
    const top = ring(x, y+h, z, w/2, d/2)
    shell(ring(x, y, z, w/2, d/2), top, ink)
    tri(top[0], top[3], top[2], ink)
    tri(top[0], top[2], top[1], ink)
  }
  const hull = (y: number, k: number): Point[] =>
    [[-14,-3], [-12,-4], [8,-4], [13,-2.5], [16,0], [13,2.5], [8,4], [-12,4], [-14,3]]
      .map(([x,z]) => [x*k, y, z*k])
  let bottom = hull(-1.6, .84)
  for (const [y, k, ink] of [[.7,.94,navy], [1.32,.98,red], [2.4,1,cream]] as const) {
    const top = hull(y, k)
    shell(bottom, top, ink)
    bottom = top
  }
  for (let i = 1; i < bottom.length-1; i++) tri(bottom[0], bottom[i+1], bottom[i], '#79848b')
  box(-1,2.4,0,20,3.3,6.6,cream)
  box(-1,5.7,0,21,.27,7.3,navy)
  box(4,5.97,0,6,2.8,5.7,cream)
  box(4,8.77,0,6.6,.27,6.2,red)
  box(-5.4,5.97,0,2.8,3.4,2.3,red)
  box(-5.4,9.37,0,2.9,.7,2.4,navy)
  box(3.2,9,0,.18,4.1,.18,navy)
  box(3.2,11,0,.18,.18,3.3,cream)
  for (const side of [-1,1]) {
    for (let i = 0; i < 10; i++) box(-9.5+i*1.89,3.59,side*3.31,1.47,1.4,.07,glass)
    for (let i = 0; i < 3; i++) box(2.1+i*1.89,6.86,side*2.86,1.65,1.44,.08,glass)
    for (let i = 0; i < 8; i++) box(-10+i*1.4,5.96,side*3.46,.08,1,.08,cream)
    box(-5.1,6.94,side*3.46,10,.1,.1,cream)
    box(7.02,6.86,side*1.35,.08,1.43,2.46,glass)
    box(-1.35,6.4,side*3.1,3.7,.78,1.12,'#ff9428')
  }
  return finish()
}

export function fjordFerry(root: THREE.Group, painted: THREE.Material, sea: number, baseAlt: number) {
  const boat = new THREE.Group()
  const hull = new THREE.InstancedMesh(ferryGeometry(), painted, 1)
  const mirror = coastalMirror(sea - baseAlt)
  const reflection = new THREE.InstancedMesh(hull.geometry, mirror, 1)
  reflection.userData.lookSkip = true
  const foam = new THREE.MeshBasicMaterial({ color: '#defafb', transparent: true, opacity: .48,
    side: THREE.DoubleSide, depthWrite: false })
  const wake = new THREE.BufferGeometry()
  const vertices = []
  for (const side of [-1,1]) {
    for (let i = 0; i < 14; i++) {
      const point = (n: number, edge: number) => [-11-2*n, .18, side*(3 + n*.56 + edge*(1-n/14))]
      vertices.push(...point(i,0), ...point(i,1.8), ...point(i+1,0),
        ...point(i,1.8), ...point(i+1,1.8), ...point(i+1,0))
    }
  }
  wake.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  const trail = new THREE.Mesh(wake, foam)
  boat.add(hull, reflection, trail)
  root.add(boat)
  return {
    update(x: number, z: number, time: number) {
      boat.visible = Math.hypot(x + 1230, z - 1765) < 1600
      if (!boat.visible) return
      const pose = ferryPose(time)
      boat.position.set(pose.x, sea, pose.z)
      boat.rotation.y = pose.yaw
      hull.position.y = reflection.position.y = .1 * Math.sin(time * 1.5)
      hull.rotation.x = reflection.rotation.x = .023 * Math.sin(time * 1.12)
      trail.scale.x = .58 + pose.speed * .082
      foam.opacity = .31 + .12 * Math.sin(time * 3.2) + .026 * pose.speed
      mirror.uniforms.tide.value = time
    },
    dispose() { foam.dispose(); mirror.dispose(); hull.geometry.dispose() },
  }
}
