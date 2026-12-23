export interface LiveNotice {
  title: string
  detail?: string
}

export type Announce = (notice: LiveNotice) => void

// Only queue announcements earned while a phone is connected. Repeat the active
// notice in telemetry so a dropped frame doesn't lose it or restart its timer.
export class LiveNotices {
  private connected = false
  private queue: { notice: LiveNotice; until: number }[] = []

  setConnected(connected: boolean) {
    this.connected = connected
    this.queue = []
  }

  announce: Announce = notice => {
    if (!this.connected) return
    const start = Math.max(performance.now(), this.queue.at(-1)?.until ?? 0)
    this.queue.push({ notice, until: start + 5000 })
  }

  current() {
    const now = performance.now()
    while (this.queue.length && now >= this.queue[0].until) this.queue.shift()
    return this.queue[0]?.notice
  }
}
