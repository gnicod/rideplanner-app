import { Vector3 } from 'three'

// Bike-local metres. The pelvis pivots over the padded rear of the saddle.
// Allow a few millimetres of compression at the shorts/saddle interface.
export const SADDLE_TOP = 0.978
export const BIB_RADIUS = 0.111
export const SEATED_HIP = new Vector3(-0.229, SADDLE_TOP + BIB_RADIUS - 0.009, 0)
export const RAISED_HIP = new Vector3(-0.06, SEATED_HIP.y + 0.065, 0)
export const ROAD_SHOULDER = new Vector3(0.37, 1.39, 0)
