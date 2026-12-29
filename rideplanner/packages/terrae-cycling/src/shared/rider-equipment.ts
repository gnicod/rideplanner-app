/** Per-piece paint is independent of team and leader colours. Omitting a
 * tone on the helmet follows the selected career or passport finish. */
export const TT_SLOTS = ['ttFrame', 'ttWheels', 'ttBars', 'ttHelmet'] as const
export const RIDER_SLOTS = ['helmet', 'glasses', 'gloves', 'socks', 'shoes', 'frame', 'rims', 'cockpit', ...TT_SLOTS] as const
export const RIM_DEPTH_MM = [56, 30, 80, 42, 65, 90] as const
export type RiderSlot = (typeof RIDER_SLOTS)[number]

export const RIDER_PAINT = {
  pearl: '#fffdfa',
  midnight: '#20293f',
  ocean: '#2573ee',
  mint: '#29d6bf',
  lime: '#c4f54c',
  gold: '#ffb733',
  coral: '#ff5145',
  orchid: '#ab74ed',
}
export type RiderTone = keyof typeof RIDER_PAINT
export type RiderPiece = { variant: number; tone?: RiderTone; rainbow?: boolean; national?: import('../engine/jerseys').Nation; geometry?: 'level' | 'compact' }
export type RiderEquipment = Partial<Record<RiderSlot, RiderPiece>>

// Append only. The locker saves the index, including for the original five frames.
// Depth scales the tube profile. Stay height is a fraction of seat tube length.
export const ROAD_FRAMES = [
  { name: 'aero', depth: 1, stay: 0.8 },
  { name: 'climbing', depth: 0.58, stay: 1 },
  { name: 'endurance', depth: 0.81, stay: 0.68 },
  { name: 'classic', depth: 0.53, stay: 1 },
  { name: 'sprint', depth: 1.18, stay: 0.62 },
  { name: 'twinY', depth: 1.04, stay: 0.76 },
  { name: 'blade', depth: 1.12, stay: 0.71 },
  { name: 'portal', depth: 0.91, stay: 0.79 },
  { name: 'summit', depth: 0.68, stay: 0.83 },
] as const
