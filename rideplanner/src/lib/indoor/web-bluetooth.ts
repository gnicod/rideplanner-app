// The slice of the Web Bluetooth API the indoor ride uses. TypeScript's DOM lib has no
// Web Bluetooth types, and this is all we touch, so it is typed here (no new dependency).
// Chrome on Android, ChromeOS, Windows, macOS and Linux has it; Safari, iOS and Firefox don't.

export interface BtCharacteristicProperties {
  read?: boolean
  write?: boolean
  writeWithoutResponse?: boolean
  notify?: boolean
  indicate?: boolean
}

export interface BtCharacteristic extends EventTarget {
  readonly value?: DataView | null
  /** Lower-case 128-bit UUID */
  readonly uuid?: string
  readonly properties?: BtCharacteristicProperties
  startNotifications(): Promise<BtCharacteristic>
  stopNotifications(): Promise<BtCharacteristic>
  readValue?(): Promise<DataView>
  writeValue?(value: BufferSource): Promise<void>
  writeValueWithResponse?(value: BufferSource): Promise<void>
  writeValueWithoutResponse?(value: BufferSource): Promise<void>
}

export interface BtService {
  getCharacteristic(uuid: number | string): Promise<BtCharacteristic>
  /** Every characteristic of the service (the Zwift service: listen to all of them) */
  getCharacteristics?(): Promise<BtCharacteristic[]>
}

export interface BtServer {
  readonly connected: boolean
  connect(): Promise<BtServer>
  disconnect(): void
  getPrimaryService(uuid: number | string): Promise<BtService>
}

export interface BtDevice extends EventTarget {
  readonly id: string
  readonly name?: string
  readonly gatt?: BtServer
  /** Chrome (behind a flag on some builds): 'advertisementreceived' events while it advertises */
  watchAdvertisements?(): Promise<void>
}

export interface BtRequestFilter {
  services?: Array<number | string>
  name?: string
  namePrefix?: string
  /** Chrome 92+: devices advertising this company id */
  manufacturerData?: Array<{ companyIdentifier: number }>
}

export interface BtRequestOptions {
  filters: BtRequestFilter[]
  optionalServices?: Array<number | string>
}

export interface BtApi {
  requestDevice(options: BtRequestOptions): Promise<BtDevice>
  getAvailability?(): Promise<boolean>
  /** Devices this site was already allowed (Chrome; some platforms need a flag) */
  getDevices?(): Promise<BtDevice[]>
}

/** navigator.bluetooth, or null where the browser has none */
export function bluetooth(): BtApi | null {
  if (typeof navigator === 'undefined') return null
  const bt = (navigator as Navigator & { bluetooth?: BtApi }).bluetooth
  return bt && typeof bt.requestDevice === 'function' ? bt : null
}
