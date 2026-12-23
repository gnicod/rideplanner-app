import type { ConnectTarget } from './device-manager'

// Match locally. Only literals from this catalogue can become brand/model values.
// More specific prefixes come first. Never return the input, tokens or regex matches.
const catalogue = [
  ['Wahoo', 'KICKR CORE 2', /^(?:wahoo )?kickr core 2\b/],
  ['Wahoo', 'KICKR CORE', /^(?:wahoo )?kickr core\b/],
  ['Wahoo', 'KICKR BIKE SHIFT', /^(?:wahoo )?kickr bike shift\b/],
  ['Wahoo', 'KICKR BIKE', /^(?:wahoo )?kickr bike\b/],
  ['Wahoo', 'KICKR SNAP', /^(?:wahoo )?kickr snap\b/],
  ['Wahoo', 'KICKR MOVE', /^(?:wahoo )?kickr move\b/],
  ['Wahoo', 'KICKR', /^(?:wahoo )?kickr\b/],
  ['Wahoo', 'TICKR X', /^(?:wahoo )?tickr x\b/],
  ['Wahoo', 'TICKR FIT', /^(?:wahoo )?tickr fit\b/],
  ['Wahoo', 'TICKR', /^(?:wahoo )?tickr\b/],
  ['Wahoo', 'TRACKR HEART RATE', /^(?:wahoo )?trackr heart rate\b/],
  ['Wahoo', 'RPM Cadence', /^wahoo rpm cadence\b/],
  ['Tacx', 'NEO 2T', /^(?:(?:garmin )?tacx )?neo ?2t\b/],
  ['Tacx', 'NEO 3M', /^(?:(?:garmin )?tacx )?neo ?3m\b/],
  ['Tacx', 'NEO Bike', /^(?:garmin )?tacx neo bike\b/],
  ['Tacx', 'NEO', /^(?:garmin )?tacx neo\b/],
  ['Tacx', 'FLUX S', /^(?:garmin )?tacx flux s\b/],
  ['Tacx', 'FLUX 2', /^(?:garmin )?tacx flux 2\b/],
  ['Elite', 'Direto XR', /^(?:elite )?direto xr\b/],
  ['Elite', 'Direto', /^(?:elite )?direto\b/],
  ['Elite', 'Suito', /^(?:elite )?suito\b/],
  ['Elite', 'Justo', /^(?:elite )?justo\b/],
  ['Garmin', 'HRM-Pro Plus', /^(?:garmin )?hrm pro plus\b/],
  ['Garmin', 'HRM-Pro', /^(?:garmin )?hrm pro\b/],
  ['Garmin', 'HRM-Dual', /^(?:garmin )?hrm dual\b/],
  ['Garmin', 'Rally', /^garmin rally\b/],
  ['Garmin', 'Cadence Sensor 2', /^garmin cadence sensor 2\b/],
  ['Polar', 'H10', /^polar h10\b/],
  ['Polar', 'H9', /^polar h9\b/],
  ['Polar', 'Verity Sense', /^polar verity sense\b/],
  ['Favero', 'Assioma', /^(?:favero )?assioma\b/],
  ['Saris', 'H3', /^saris h3\b/],
  ['Zwift', 'Hub', /^zwift hub\b/],
  ['Zwift', 'Click v2', /^zwift click v?2\b/],
  ['Zwift', 'Click', /^zwift click\b/],
  ['Zwift', 'Ride', /^zwift ride\b/],
  ['Zwift', 'Play', /^zwift play\b/],
] as const

const brands = ['Wahoo', 'Garmin', 'Tacx', 'Elite', 'Zwift', 'Polar', 'Favero', 'Saris',
  'Stages', 'Magene', 'COROS', 'Quarq', 'Shimano', 'SRAM', '4iiii', 'Van Rysel'] as const
const controllers = ['Click', 'Click v2', 'Play', 'Ride'] as const

export type DeviceTarget = ConnectTarget | 'controller' | 'phone'

export function deviceProfile(target: DeviceTarget, name?: string, advertisedModel?: string) {
  const label = typeof name === 'string' ? name.trim().toLowerCase().replace(/[-_\s]+/g, ' ') : ''
  const match = catalogue.find(([, , pattern]) => pattern.test(label))
  const controller = target === 'controller' && controllers.find(model => model === advertisedModel)
  const brand = controller ? 'Zwift' : match?.[0] ??
    brands.find(b => (label + ' ').startsWith(b.toLowerCase() + ' ')) ?? 'unknown'
  const model = controller || match?.[1] || 'unknown'
  const kind = target === 'controller' && (model === 'Click' || model === 'Click v2') ? 'shifter' : target
  return {
    brand, model, kind,
    device: target === 'hr' || target === 'power' || target === 'cadence' ? 'sensor' : target,
    method: target === 'phone' ? 'companion' : 'bluetooth',
  } as const
}
