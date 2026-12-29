import * as T from 'three'
import { makeRider, type Rider, type RiderKit } from '../../packages/terrae-cycling/riders'
import { makeToon } from '@terrae/engine/scene'
import type { RiderSlot } from '../../packages/terrae-cycling/riding'

type View = RiderSlot | 'full'
const VIEW: Record<View, [number, number, number, number, number, number]> = {
  // focus, framing height, orbit, elevation
  full: [0.065, 0.81, 0, 2.14, -0.61, 0.12],
  ttFrame: [0.0875, 0.5, 0, 1.18, 0, 0],
  ttWheels: [0.0875, 0.45, 0, 1.12, 0, 0.06],
  ttBars: [0.6, 0.92, 0, 0.61, 0.78, 0.38],
  ttHelmet: [0.55, 1.34, 0, 0.62, 0.42, 0.16],
  frame: [0.0875, 0.49, 0, 1.18, 0, 0],
  rims: [0.585, 0.34, 0, 0.86, 0.25, 0.1],
  cockpit: [0.55, 0.84, 0, 0.52, 1.32, 0.91],
  helmet: [0.45, 1.49, 0, 0.62, 0.47, 0.3],
  glasses: [0.493, 1.485, 0, 0.46, 0.99, 0.1],
  gloves: [0.621, 0.895, 0.204, 0.33, 0.43, 0.3],
  socks: [0.076, 0.29, 0.118, 0.5, -0.35, 0.16],
  shoes: [0.139, 0.22, 0.115, 0.45, -0.29, 0.21],
}

// The Garage loads this only while the dialog is open. A still preview draws
// on changes only. A single context and light rig serve all the fittings.
export function riderStudio(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(1.7, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(32, 1, 0.025, 23)
  const key = new T.DirectionalLight('#fff1db', 2.24)
  key.position.set(-2.6, 4.7, 2.1)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.1, bottom: -1.6, near: 0.1, far: 12 })
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.00043
  key.shadow.normalBias = 0.005
  const rim = new T.DirectionalLight('#c3e8ff', 1.34)
  rim.position.set(1, 1, -2)
  const floor = new T.Mesh(new T.PlaneGeometry(18, 18), new T.ShadowMaterial({ opacity: 0.2, color: '#263b42' }))
  floor.rotation.x = -Math.PI * 0.5
  floor.receiveShadow = true
  scene.add(key, rim, floor, new T.HemisphereLight('#fff9ec', '#c0c6d7', 1.6))

  let rider: Rider | undefined
  let view: View = 'full'
  let angle = VIEW.full[4],
    pitch = VIEW.full[5],
    crank = -0.7
  let frame = 0,
    previous = 0
  let playing = false
  const target = new T.Vector3(),
    position = new T.Vector3()
  function draw() {
    if (!rider) return
    const [x, y, z, size] = VIEW[view]
    target.set(x, y, z)
    const frameView = view === 'frame' || view === 'ttFrame' || view === 'ttWheels'
    rider.setBikeOnly(frameView)
    const height = frameView ? Math.max(size, 1.84 / camera.aspect) : size / Math.min(1, camera.aspect)
    const distance = height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    position.set(Math.sin(angle) * Math.cos(pitch), Math.sin(pitch), Math.cos(angle) * Math.cos(pitch))
    camera.position.copy(target).addScaledVector(position, distance)
    camera.lookAt(target)
    rider.pose(crank, crank * 3.1)
    renderer.render(scene, camera)
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  function tick(time: number) {
    if (!playing) return
    frame = requestAnimationFrame(tick)
    const delta = time - previous
    if (delta < 32) return
    crank -= Math.min(60, delta) * 0.0075
    previous = time
    draw()
  }
  function play(on: boolean) {
    cancelAnimationFrame(frame)
    playing = on
    if (on) {
      previous = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  function focus(next: View) {
    view = next
    angle = VIEW[view][4]
    pitch = VIEW[view][5]
    if (view !== 'full') {
      play(false)
      crank = view === 'frame' ? -2.6 : -0.7
    }
    draw()
  }
  function orbit(dx: number, dy: number) {
    angle -= dx
    pitch = T.MathUtils.clamp(pitch + dy, -0.27, 1.19)
    draw()
  }
  let x = 0,
    y = 0
  function grab(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId)
    x = e.clientX
    y = e.clientY
  }
  function move(e: PointerEvent) {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    orbit((e.clientX - x) * 0.012, (e.clientY - y) * 0.009)
    x = e.clientX
    y = e.clientY
  }
  canvas.addEventListener('pointerdown', grab)
  canvas.addEventListener('pointermove', move)
  return {
    equip(kit: RiderKit, timeTrial = false, userWorldKit?: import('../lib/race/jerseys').ChampionKit) {
      if (rider) {
        scene.remove(rider.group)
        rider.dispose()
      }
      rider = makeRider(makeToon(), 1, kit)
      rider.setTT(timeTrial)
      rider.setJersey(null, undefined, { userWorldKit })
      rider.group.traverse((obj) => {
        if (obj instanceof T.Mesh && obj.material instanceof T.MeshLambertMaterial) obj.castShadow = true
      })
      scene.add(rider.group)
      draw()
    },
    focus,
    play,
    orbit,
    dispose() {
      play(false)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', grab)
      canvas.removeEventListener('pointermove', move)
      rider?.dispose()
      floor.material.dispose()
      floor.geometry.dispose()
      key.shadow.dispose()
      renderer.dispose()
    },
  }
}
