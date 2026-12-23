import { DEVICE } from '../lib/access'
import { readGuestFtpW } from '../lib/race/adaptive-ftp'
import { useRouteStore } from '../store/route-store'

export function useRideFtp(owner?: string) {
  const account = useRouteStore(s => s.currentUser?.ftpW)
  return owner === DEVICE ? readGuestFtpW() : owner ? account : null
}
