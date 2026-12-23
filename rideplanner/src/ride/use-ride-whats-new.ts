import { createWhatsNew } from '../hooks/use-whats-new'
import { RIDE_CHANGELOG } from './ride-changelog'

/** The Ride app's unread "What's new" state, on its own key: the planner's dot is independent */
export const useRideWhatsNew = createWhatsNew('rideWhatsNewLastSeen', RIDE_CHANGELOG[0]?.id)
