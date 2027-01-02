import type { WorldKitProps } from './jerseys'
import type { RaceProps as EngineRaceProps } from '@terrae/engine/contracts'

export interface RaceProps extends EngineRaceProps, WorldKitProps {
  coast?: { seconds: number; won: boolean; teamWin?: boolean; poseOnly?: boolean; podium?: EngineRaceProps['podium'] }
  shot?: 'grid' | 'coast' | 'podium' | 'results'
  userKit?: { primary: string; secondary: string }
}
export type RacePropsProvider = () => RaceProps | null

export type * from '@terrae/engine/contracts'
export { BikeVehicle, BRAKE_DECEL_MS2, START_SPEED_MS, bikeInput } from './src/engine/bike-vehicle'
