import { useTranslation } from 'react-i18next'
import { BUTTON_PRIMARY, CARD, FIELD, PAGE_TITLE } from '../components/ui/styles'
import { mcpCopy, mcpGuide } from './mcp-copy'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../hooks/use-auth'
import { useRideFtp } from '../hooks/use-ride-ftp'
import { accountsEnabled, currentOwner, DEVICE, subscribeOwner } from '../lib/access'
import { coachRequest } from './mcp-coach'

export default function RideMcp() {
  const { i18n } = useTranslation()
  const copy = mcpCopy(i18n.language)
  const { login, getToken, isAuthenticated, user, isLoading } = useAuth()
  const owner = isAuthenticated ? user?.sub : DEVICE
  const ftp = useRideFtp(owner)
  const latestFtp = useRef(ftp)
  useEffect(() => { latestFtp.current = ftp }, [ftp])
  const socket = useRef<WebSocket | null>(null)
  const [status, setStatus] = useState<'connected' | 'connecting' | 'disconnected' | 'retry'>('disconnected')
  const [code, setCode] = useState('')
  const [edit, setEdit] = useState(false)
  const busy = status === 'connected' || status === 'connecting'

  useEffect(() => {
    const stop = () => socket.current?.close()
    const unsubscribe = subscribeOwner(() => { if (owner !== currentOwner()) stop() })
    return () => { unsubscribe(); stop() }
  }, [owner])

  function connect() {
    if (!owner || owner !== currentOwner()) return
    let ws: WebSocket
    try {
      ws = new WebSocket('ws://127.0.0.1:' + code.split('-')[0])
    } catch { setStatus('retry'); return }
    socket.current = ws
    setStatus('connecting')
    ws.onopen = () => ws.send(JSON.stringify({ code }))
    ws.onclose = () => setStatus('retry')
    const active = () => ws.readyState === WebSocket.OPEN && owner === currentOwner()
    ws.onmessage = async event => {
      if (!active()) return
      let msg
      try { msg = JSON.parse(event.data) } catch { ws.close(); return }
      if (!msg || typeof msg !== 'object') { ws.close(); return }
      if (msg.connected) {
        setCode('')
        setStatus('connected')
        return
      }
      try {
        const result = await coachRequest(msg, owner, getToken, latestFtp.current, edit, active)
        if (active()) ws.send(JSON.stringify({ id: msg.id, result }))
      } catch (e) {
        if (active()) ws.send(JSON.stringify({ id: msg.id, error: e instanceof Error ? e.message : 'Ride request failed.' }))
      }
    }
  }

  return <main className="h-full overflow-y-auto bg-bg-main px-4 py-8 text-text-main">
    <div className="mx-auto grid max-w-lg gap-4">
      <h1 className={PAGE_TITLE}>Ride MCP</h1>
      {!busy && <p>{copy.intro} <a className="text-accent underline" href={mcpGuide} target="_blank" rel="noopener noreferrer">{copy.guide}</a></p>}
      <div className={CARD + ' grid gap-4 p-4'}>
        <p role="status" className="font-semibold">{copy[status]} · {owner === DEVICE ? copy.device : copy.account}</p>
        {!busy && !isLoading && accountsEnabled && !isAuthenticated &&
          <button className="min-h-11 underline" onClick={login}>{copy.login}</button>}
        {!busy && <label>{copy.code}<input autoComplete="off" spellCheck={false} className={FIELD + ' mt-1'}
          value={code} onChange={e => setCode(e.target.value.trim())} /></label>}
        <p className="text-sm text-text-muted">{copy.share}</p>
        <label><input type="checkbox" checked={edit} disabled={busy} onChange={e => setEdit(e.target.checked)} /> {copy.edits}</label>
        {edit && <p className="text-sm text-text-muted">{copy.warning}</p>}
        <button className={BUTTON_PRIMARY}
          disabled={!busy && (isLoading || !owner || !/^\d{4,5}-[0-9a-f]{32}$/.test(code) || Number(code.split('-')[0]) > 65535)}
          onClick={() => busy ? socket.current?.close() : connect()}>{busy ? copy.disconnect : copy.connect}</button>
      </div>
      <a className="py-2 text-accent underline" href="./#/coach">{copy.back}</a>
    </div>
  </main>
}
