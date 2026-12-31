import type { RadioCueKind } from '../lib/audio/ambient-synth'
import type { RadioCall } from '../lib/audio/race-radio-voice'
import { getRadioVoice, getSound } from '../lib/audio/sound-settings'

export interface RadioCue extends RadioCall {
  kind: RadioCueKind
  volume: number
}

export type SendRadio = (kind: RadioCueKind, call: RadioCall) => boolean

export function radioVolume() {
  const { muted, master, layers, director } = getSound()
  return muted || director === 'off' || !getRadioVoice() ? 0 : master * layers.radio
}

export function radioSender(ready: () => boolean, send: (cue: RadioCue) => void): SendRadio {
  return (kind, call) => {
    if (!ready()) return false
    const volume = radioVolume()
    if (volume > 0) send({ ...call, kind, volume })
    return true
  }
}
