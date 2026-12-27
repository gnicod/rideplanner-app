export { type ClimbMark, type SignKit, type SignPoint, bornesFor, climbCategory, climbMarks, colSignLines, hairpinLines, signKit, signPoints } from './src/shared/climb-signs'
export {
  BRAKE_LAG_S,
  CORNER_STEP_M,
  DRY_BRAKE_MS2,
  DRY_GRIP_MU,
  MIN_KAPPA,
  WET_BRAKE_MS2,
  WET_GRIP_MU,
  buildCornerTable,
  cornerCapAt,
  cornerSeverityAt,
  curvatureFromTrack,
  descentTuckCdaK,
  type CornerTable,
} from './src/shared/corners'
export { MOTION, waterTimeScale } from '@terrae/engine/simulation'
export {
  CORNER_BRAKE_MS2,
  DEFAULT_POWER_W,
  DEFAULT_SPEED_RIDER,
  MAX_DRIVE_ACCEL_G,
  MAX_POWER_W,
  MAX_RIDE_SPEED_MS,
  MIN_POWER_W,
  SPEED_LAG_S,
  WHEEL_INERTIA_FACTOR,
  type SpeedRider,
  aeroTuckFactor,
  nextSpeed,
  steadyPower,
  steadySpeed,
  stepSpeed,
} from './src/shared/ride-speed'
export { RIDER_PAINT, RIM_DEPTH_MM, ROAD_FRAMES, TT_SLOTS, RIDER_SLOTS, type RiderEquipment, type RiderPiece, type RiderSlot, type RiderTone } from './src/shared/rider-equipment'
export { PedalStroke, descentFov, previewDistance, surfaceMotion } from './src/shared/rider-motion'
export { ONCOMING_LANE_M, SAME_LANE_M } from './src/shared/ambient-riders'
