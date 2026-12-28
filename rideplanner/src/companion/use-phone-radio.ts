import { useEffect, useState } from 'react'
import { volumeGain } from '../lib/audio/ambient-mix'
import type { Frame } from './protocol'
import { raceRadio } from '../lib/audio/race-radio-voice'
import type { connect } from './link'
import type { RadioCue } from './radio'

// Echo the host's frame stamp so it can expire readiness without synced clocks.
export function usePhoneRadio(client: ReturnType<typeof connect> | null, frame: Frame | null) {
  const [ready, setReady] = useState(false)
  const stamp = frame?.race ? frame.stamp : undefined
  const [player, setPlayer] = useState<ReturnType<typeof raceRadio> | null>(null)
  // Keep the player alive through the results screen for the finish call.
  const active = !!frame && (!!frame.race || !!player)
  useEffect(() => {
    if (!client || !active) return
    const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    let ctx: AudioContext
    try { ctx = new Ctor() } catch { return }
    const available = () => ctx.state === 'running' && !document.hidden
    const update = () => {
      if (!available()) radio.stop()
      setReady(available())
    }
    const unlock = () => {
      if (!available() && !document.hidden) void ctx.resume().catch(() => {})
    }
    // The host controls the voice toggle and mix, independently of phone storage.
    const radio = raceRadio(ctx, ctx.destination, () => true)
    setPlayer(radio)
    const play = ({ kind, volume, ...call }: RadioCue) => {
      if (!available()) return
      radio.volume(volumeGain(volume))
      void radio.play(call, kind !== 'info')
    }
    update()
    ctx.onstatechange = update
    document.addEventListener('visibilitychange', update)
    for (const event of ['touchend', 'click', 'keydown']) window.addEventListener(event, unlock, true)
    client.on('radio', play)
    return () => {
      client.off('radio', play)
      for (const event of ['touchend', 'click', 'keydown']) window.removeEventListener(event, unlock, true)
      document.removeEventListener('visibilitychange', update)
      ctx.onstatechange = null
      radio.dispose()
      setPlayer(null)
      void ctx.close().catch(() => {})
      setReady(false)
    }
  }, [client, active])

  const volume = frame?.radioVolume
  useEffect(() => {
    if (typeof volume === 'number' && volume >= 0 && volume <= 1) player?.volume(volumeGain(volume))
  }, [player, volume])

  useEffect(() => {
    if (client?.connected && stamp !== undefined) client.volatile.emit('radioReady', ready, stamp)
  }, [client, ready, stamp])
  return ready
}
