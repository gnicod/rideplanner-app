// Optional spoken Directeur Sportif Race Radio via browser Web Speech synthesis.
// Guarded by the per-device toggle and Sound settings; silent in headless/test environments.

import { getRadioVoice, getSound } from './sound-settings'

const LANG_MAP: Record<string, string> = {
  fr: 'fr-FR',
  es: 'es-ES',
  en: 'en-GB',
}

export function speakRaceRadio(text: string, lang: string, urgent: boolean): void {
  if (!text || !getRadioVoice()) return
  const s = getSound()
  if (s.muted || s.master <= 0 || s.layers.radio <= 0) return
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return
  try {
    const synth = window.speechSynthesis
    if (urgent) synth.cancel()
    else if (synth.speaking && synth.pending) return
    const u = new SpeechSynthesisUtterance(text)
    const code = lang.slice(0, 2).toLowerCase()
    u.lang = LANG_MAP[code] ?? 'en-GB'
    u.rate = 1.08
    u.volume = Math.min(1, s.master * s.layers.radio)
    synth.speak(u)
  } catch {
    // Ignore blocked or unsupported speech synthesis
  }
}
