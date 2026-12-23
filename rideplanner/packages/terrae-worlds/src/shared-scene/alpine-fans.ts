import * as THREE from 'three'

type Point = [number, number, number]
export type Cheer = 'wave' | 'flag' | 'clap'

// Local +Y is up, -Z faces the road. White fabric takes the instance colour.
// Bake each pose once so the draw count is independent of the number of limbs.
export function alpineFan(pose: Cheer, flag: 'france' | 'italy' | 'catalonia' | 'norway' | 'japan' = 'france') {
  const arms: { elbow: Point; start: number; end: number; sign: number }[] = []
  let flagStart = 0
  const positions: number[] = []
  const colours: number[] = []
  const skin = pose === 'wave' ? '#9a5738' : pose === 'clap' ? '#dc976d' : '#f2b47e'
  const ink = '#18243a'
  const shirt = '#ffffff'
  const hair = pose === 'clap' ? '#934c26' : '#322130'
  const sphere = new THREE.IcosahedronGeometry(1, 0)
  const tube = new THREE.CylinderGeometry(.8, 1, 1, 7).toNonIndexed()
  const box = new THREE.BoxGeometry().toNonIndexed()
  const up = new THREE.Vector3(0, 1, 0)
  const v = new THREE.Vector3()
  function part(geometry: THREE.BufferGeometry, center: Point, size: Point, colour: string, rotation = new THREE.Quaternion()) {
    const rgb = new THREE.Color(colour)
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...center), rotation, new THREE.Vector3(...size))
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix)
      positions.push(v.x, v.y, v.z)
      colours.push(rgb.r, rgb.g, rgb.b)
    }
  }
  function limb(a: Point, b: Point, radius: number, colour: string) {
    const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    const mid: Point = [(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2]
    part(tube, mid, [radius, delta.length(), radius], colour, new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()))
  }
  // Two different stances, with the weight over one foot and the free knee bent.
  const shift = pose === 'wave' ? -.055 : .035
  for (const sign of [-1, 1]) {
    const foot = sign * (pose === 'clap' ? .13 : .21)
    const z = sign * .085
    const knee: Point = [sign * .14, .49, z * .5 - .06]
    part(sphere, [foot, .062, z - .05], [.1, .078, .19], '#e7eced')
    limb(knee, [foot, .075, z], .072, skin)
    limb([shift + sign * .095, .91, 0], knee, .112, ink)
    const shoulder: Point = [shift + sign * .185, 1.36, -.04]
    const clap = pose === 'clap'
    const raised = pose === 'flag' || (pose === 'wave' && sign > 0)
    const elbow: Point = [shift + sign * (clap ? .24 : .345), raised ? 1.59 : 1.13, clap ? -.24 : -.103]
    const hand: Point = clap ? [shift + sign * .055, 1.395, -.386]
      : raised ? [shift + sign * .42, 1.85, -.16] : [shift + sign * .19, .955, -.15]
    const cuff: Point = [(shoulder[0]+elbow[0])/2, (shoulder[1]+elbow[1])/2, (shoulder[2]+elbow[2])/2]
    limb(shoulder, cuff, .092, shirt)
    limb(cuff, elbow, .066, skin)
    const start = positions.length / 3
    limb(elbow, hand, .061, skin)
    part(sphere, hand, [.065, .087, .055], skin)
    if (clap || (pose === 'wave' && raised)) arms.push({ elbow, start, end: positions.length / 3, sign })
  }
  part(sphere, [shift, .894, 0], [.228, .145, .153], ink)
  part(tube, [shift, 1.155, -.025], [.259, .513, .167], shirt, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), Math.PI))
  limb([shift, 1.34, -.04], [shift, 1.54, -.068], .082, skin)
  part(sphere, [shift, 1.58, -.082], [.147, .185, .156], skin)
  part(sphere, [shift, 1.682, -.066], [.161, .109, .17], hair)
  part(box, [shift, 1.596, -.213], [.235, .049, .043], ink)
  if (pose === 'flag') {
    const pole = shift + .42
    limb([pole, 1.35, -.16], [pole, 2.67, -.16], .017, '#574537')
    // Continuous double-sided cloth anchored along the pole.
    flagStart = positions.length / 3
    const senyera = flag === 'catalonia'
    const stripe = [flag === 'italy' ? '#009246' : '#1844c4', '#f2f5f5', '#f42335']
    const nordic = flag === 'norway'
    // 6:1:2:1:12 horizontal bands, 6:1:2:1:6 vertical bands.
    const bands = [0, 6, 7, 9, 10, 16]
    // Split the white field along the circular disc so the cloth ripples
    // continuously across the emblem without a second overlapping surface.
    const japan = flag === 'japan'
    const edge = (j: number, row: number) => {
      const radius = Math.sqrt(Math.max(0, .18 ** 2 - (j * .03 - .45) ** 2))
      return [0, .3 - radius, .3 + radius, .6][row]
    }
    const rows = japan ? 3 : nordic ? 5 : senyera ? 9 : 1
    const columns = japan ? 30 : nordic ? 22 : senyera ? 8 : 18
    for (let row = 0; row < rows; row++) {
      for (let j = 0; j < columns; j++) {
        if (japan && row === 1 && (j < 9 || j >= 21)) continue
        const cross = j === 7 || j === 8 || row === 2 ? '#00205b'
          : (j >= 6 && j < 10) || row === 1 || row === 3 ? '#f8fafc' : '#ba0c2f'
        const rgb = new THREE.Color(japan ? (row === 1 ? '#bc002d' : '#f8fafc') : nordic ? cross : senyera ? (row % 2 ? '#db1422' : '#ffcc15') : stripe[Math.floor(j / 6)])
        for (const index of [0,1,2, 1,3,2, 2,1,0, 2,3,1]) {
          const v = row + (index >> 1)
          const u = j + index % 2
          positions.push(pole + u * (japan ? .03 : nordic ? .04 : .936 / columns),
            2.1 + (japan ? edge(u, v) : nordic ? bands[v] * .04 : v * .55 / rows), -.16)
          colours.push(rgb.r, rgb.g, rgb.b)
        }
      }
    }
  }
  sphere.dispose()
  tube.dispose()
  box.dispose()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  geometry.computeVertexNormals()
  // The three poses share their geometry across the entire course. Update only
  // the moving vertices, so shadows follow the same positions as the colour pass.
  const buffer = geometry.getAttribute('position') as THREE.BufferAttribute
  buffer.setUsage(THREE.DynamicDrawUsage)
  geometry.computeBoundingSphere()
  geometry.boundingSphere!.radius += .32
  function update(seconds: number) {
    buffer.clearUpdateRanges()
    for (const { elbow, start, end, sign } of arms) {
      const clap = pose === 'clap'
      const angle = clap ? .32 * sign * (1 - Math.cos(seconds * 15)) : .63 * Math.sin(seconds * 7.6)
      const c = Math.cos(angle), s = Math.sin(angle)
      const axis = clap ? 2 : 1
      for (let i = start; i < end; i++) {
        const x = positions[i*3] - elbow[0]
        const y = positions[i*3 + axis] - elbow[axis]
        buffer.setX(i, elbow[0] + c*x - s*y)
        buffer.setComponent(i, axis, elbow[axis] + s*x + c*y)
      }
      buffer.addUpdateRange(start * 3, (end - start) * 3)
    }
    if (flagStart) {
      for (let i = flagStart; i < buffer.count; i++) {
        const u = positions[i*3] - positions[flagStart*3]
        const phase = 10*u - seconds*6
        buffer.setY(i, positions[i*3+1] + u * (.052*Math.sin(phase) - .055))
        buffer.setZ(i, -.16 + u * (.12*Math.sin(phase) + .065*Math.sin(phase*.5)))
      }
      buffer.addUpdateRange(flagStart * 3, (buffer.count - flagStart) * 3)
    }
    buffer.needsUpdate = true
  }
  update(0)
  return { geometry, update }
}

// A group carries farther up the road than behind the rider. The same centres
// drive the visible people and the sound, including after a jump along the course.
export function crowdProximity(metres: number, centres: readonly number[]) {
  let nearest = 1
  for (const centre of centres) {
    const gap = centre - metres
    nearest = Math.min(nearest, Math.abs(gap) / (gap > 0 ? 32 : 19))
  }
  return 1 - nearest * nearest * (3 - 2 * nearest)
}
