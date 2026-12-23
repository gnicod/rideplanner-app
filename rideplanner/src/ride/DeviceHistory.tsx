import { useAuth } from '../hooks/use-auth'
import { flushQueue } from '../lib/indoor/ride-sync'
import { BUTTON_COMPACT, CARD, SECTION_TITLE } from '../components/ui/styles'
import { useState } from 'react'
import { clearHistory, deviceHistory, restoreHistory } from '../lib/indoor/device-history'

export function DeviceHistory({ guest }: { guest: boolean }) {
  const { getToken } = useAuth()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<string>) {
    setBusy(true)
    try { setMessage(await action()) }
    catch { setMessage('Could not complete the request. Check the backup and browser storage.') }
    finally { setBusy(false) }
  }
  async function backup() {
    const rides = await deviceHistory()
    if (!rides.length) return 'No completed guest rides yet.'
    const url = URL.createObjectURL(new Blob([JSON.stringify(rides)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'guest-rides.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    return 'Backup created. Keep it private.'
  }
  return <fieldset disabled={busy} className={CARD + ' min-w-0 space-y-3 p-4 text-sm'}>
    <legend className={SECTION_TITLE}>Device history</legend>
    <p>{guest ? 'Guest rides stay in this browser. Clearing site data removes them. Backups can include location and heart rate.' :
      'Import a guest backup into your account. Heart rate syncs only if you enabled it.'}</p>
    {guest && <button className={BUTTON_COMPACT + ' mr-3'} onClick={() => void run(backup)}>Back up completed rides</button>}
    {guest && <button className="min-h-11 text-danger underline underline-offset-4" onClick={() => {
      if (confirm('Delete all completed guest rides in this browser?')) void run(async () => {
        await clearHistory()
        return 'Completed guest rides deleted.'
      })
    }}>Delete completed rides</button>}
    <label className="block">Import a ride backup
      <input type="file" accept=".json" className="block min-h-11 w-full min-w-0 py-2 file:mr-2 file:rounded-control file:bg-bg-sunken file:px-3 file:py-2" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file && confirm(guest ? 'Add these rides to local history? Importing twice creates duplicates.' : 'Upload these rides to your account? Importing twice creates duplicates.')) void run(async () => {
          if (file.size > 64 * 1024 * 1024) return 'Choose a backup under 64 MB.'
          const count = await restoreHistory(JSON.parse(await file.text()))
          if (!guest) void flushQueue(getToken)
          return guest ? 'Rides imported locally: ' + count : 'Rides imported for sync: ' + count
        })
      }} />
    </label>
    <p role="status">{message}</p>
  </fieldset>
}
