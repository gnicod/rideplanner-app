import * as THREE from 'three'
import { rideModel } from './world-model'

interface Site {
  s: number
  d: number
  sample(s: number, d: number): { x: number; y: number; z: number; yaw: number } | null
}

export function grazingGroups(root: THREE.Group, material: THREE.MeshLambertMaterial, sites: Site[]) {
  const body = rideModel('red-roo'), head = rideModel('roo-head')
  const groups = sites.flatMap(({ s, d, sample }) => {
    const centre = sample(s, d)
    if (!centre) return []
    const group = new THREE.Group()
    group.name = 'Red kangaroos'
    group.position.set(centre.x, 0, centre.z)
    const heads: THREE.Mesh[] = []
    for (const [along, off, k] of [[-4, 0, 1.09], [0, 3.2, .75], [4.1, .6, .96]]) {
      const p = sample(s + along, d + Math.sign(d) * off)
      if (!p) continue
      const animal = new THREE.Mesh(body, material)
      animal.position.set(p.x - centre.x, p.y - .013, p.z - centre.z)
      animal.rotation.y = p.yaw + Math.sign(d) * (.5 + k)
      animal.scale.setScalar(k)
      const neck = new THREE.Mesh(head, material)
      neck.position.set(.26, 1.18, 0)
      animal.add(neck)
      heads.push(neck)
      group.add(animal)
    }
    root.add(group)
    return { group, heads }
  })
  let time = 0
  return (x: number, z: number, dt: number) => {
    time += dt
    for (const { group, heads } of groups) {
      group.visible = Math.hypot(group.position.x - x, group.position.z - z) < 175
      if (!group.visible || !dt) continue
      heads.forEach((head, i) => {
        head.rotation.y = .52 * Math.sin(time * 1.44 + i * 4)
        head.rotation.z = -.37 * Math.max(0, Math.sin(time * .92 + i * 2)) ** 4
      })
    }
  }
}
