import { TrackFollower } from '@terrae/engine/simulation'
import { BikeVehicle, bikeInput, START_SPEED_MS } from '../engine/bike-vehicle'
import { bikeLampPose, type RiderKit } from '../shared-scene/rider'
import { createCyclists } from './cyclists'
import { createRideGame } from './ride-game'
import { RiderRig } from './rider-rig'
import type { RoutePlugin } from '@terrae/engine/contracts'

export function cyclingPlugin(kit?: RiderKit): RoutePlugin {
  return {
    createCrowd: createCyclists,
    createActor(scene, floor, scale, drawn, track, start, roadY) {
      const rig = new RiderRig(scene, floor, scale, drawn, kit, roadY)
      const input = bikeInput()
      const bike = new BikeVehicle(new TrackFollower(track), start)
      const pose = bike.pose()
      return {
        group: rig.group,
        pose,
        get lean() { return rig.currentLean },
        gradeAt: s => bike.follower.gradeAt(s),
        step(dt, ground) {
          bike.step(dt, input, ground)
          rig.spin(dt, bike.ridden.speed, bike.ridden.grade, input.power)
          return bike.ended
        },
        place(track, dt, half, inTube) {
          bike.pose()
          rig.place(pose, track, dt, half, inTube)
        },
        cameraProbe: () => rig.cameraProbe(),
        updateCamera: (camera, track, dt, inTube, surface) => rig.updateCamera(camera, pose, track, dt, inTube, surface),
        aimLamp: (mount, forward) => bikeLampPose(rig.rider, mount, forward),
        seek(m) {
          bike.seek(m)
          rig.snap()
        },
        setTrack: track => bike.follower.setTrack(track),
        setCruise: speed => { input.cruise = speed },
        setPower(w) {
          input.power = w
          input.cruise = null
        },
        setCadence: rpm => { rig.stroke.cadence = rpm },
        setRider: profile => { bike.rider = profile },
        setCamera: mode => rig.setCamera(mode),
        look: (dx, dy) => rig.look(dx, dy),
        zoom: factor => rig.zoom(factor),
        restart: () => bike.setSpeed(START_SPEED_MS),
        game: context => createRideGame({ ...context, bike, input, rig }),
        dispose: () => rig.dispose(),
      }
    },
  }
}
