import { useSyncExternalStore } from 'react'
import { getRadioVoice, getSound, subscribeSound, type LayerId } from '../../lib/audio/sound-settings'

/** i18n key of a layer's name */
export const layerKey = (id: LayerId): string => `world3d.sound${id[0].toUpperCase()}${id.slice(1)}`

/** The Sound settings, live (one store shared by the Light sheet, the Garage and the sound itself) */
export function useSoundSettings() {
  return useSyncExternalStore(subscribeSound, getSound, getSound)
}

/** Whether spoken Directeur Sportif Race Radio voice is enabled on this device */
export function useRadioVoice() {
  return useSyncExternalStore(subscribeSound, getRadioVoice, getRadioVoice)
}
