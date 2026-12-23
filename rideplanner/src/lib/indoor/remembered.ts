// Remembered sensors (spec A5, B1 cut): the name and Chrome id of each paired device, in
// IndexedDB, so Get ready can offer "Reconnect KICKR CORE 2" next time: one tap through
// getDevices() where Chrome allows it, else the chooser pre-filtered on the name. Storage can
// be blocked (private window): every call fails soft to "nothing remembered".

import type { DeviceKind } from './device-manager'
import { DEVICES, idbRequest } from './indoor-db'

export interface RememberedDevice {
  /** 'shifter': the Zwift Click (shifter.ts) */
  kind: DeviceKind | 'shifter'
  id: string
  name: string
  lastUsed: number
}

/** The last device of each kind (trainer, heart rate, power meter, cadence) */
export async function loadRemembered(): Promise<RememberedDevice[]> {
  return (await idbRequest<RememberedDevice[]>(DEVICES, 'readonly', (st) => st.getAll())) ?? []
}

export async function remember(d: RememberedDevice): Promise<void> {
  await idbRequest(DEVICES, 'readwrite', (st) => st.put(d))
}
