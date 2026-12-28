import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, PAGE_TITLE } from '../components/ui/styles'
import { request } from '../lib/indoor/coach-request'
import { useAuth } from '../hooks/use-auth'
import { mcpCopy } from './mcp-copy'

const endpoint = 'https://rideplanner.app/mcp'
const copy = {
  fr: {
    how: 'Ajoutez cette adresse dans votre assistant MCP avec OAuth. Connectez-vous à Ride et autorisez l’accès. Vous pourrez ensuite fermer Ride.',
    copy: 'Copier', copied: 'Copié', revoke: 'Révoquer', login: 'Se connecter à Ride',
    read: 'Lecture seule', write: 'Lecture et modification du plan', empty: 'Aucun assistant connecté.',
    check: 'Vérifiez le domaine de retour. Le nom est fourni par l’application. Refusez si vous n’avez pas lancé cette connexion.',
    access: 'Pendant 90 jours, cet assistant pourra lire vos activités synchronisées, votre puissance, vos résultats et votre plan, même quand Ride est fermé.',
    error: 'Demande expirée ou indisponible. Relancez la connexion depuis votre assistant.', failed: 'Impossible de gérer les accès. Rechargez la page.',
    yes: 'Autoriser', no: 'Refuser', until: 'Jusqu’au',
  },
  es: {
    how: 'Añade esta dirección a tu asistente MCP con OAuth. Inicia sesión en Ride y autoriza el acceso. Después puedes cerrar Ride.',
    copy: 'Copiar', copied: 'Copiado', revoke: 'Revocar', login: 'Iniciar sesión en Ride',
    read: 'Solo lectura', write: 'Lectura y edición del plan', empty: 'No hay asistentes conectados.',
    check: 'Comprueba el dominio de retorno. La aplicación proporciona el nombre. Rechaza si no iniciaste la conexión.',
    access: 'Durante 90 días el asistente podrá leer actividades sincronizadas, potencia, resultados y planes aunque cierres Ride.',
    error: 'Solicitud caducada o no disponible. Reinicia la conexión desde el asistente.', failed: 'No se pueden gestionar los permisos. Recarga la página.',
    yes: 'Autorizar', no: 'Rechazar', until: 'Hasta',
  },
  en: {
    how: 'Add this URL to your MCP assistant with OAuth. Sign in to Ride and approve access. You can then close Ride.',
    copy: 'Copy', copied: 'Copied', revoke: 'Revoke', login: 'Sign in to Ride',
    read: 'Read only', write: 'Read and edit plan', empty: 'No connected assistants.',
    check: 'Check the return domain. The app supplies its own name. Deny if you did not start this connection.',
    access: 'For 90 days this assistant can read synced activities, power, race results and your plan even when Ride is closed.',
    error: 'Request expired or unavailable. Restart the connection from your assistant.', failed: 'Could not manage access. Reload the page.',
    yes: 'Allow', no: 'Deny', until: 'Until',
  },
}
type Info = { name: string; origin: string; write: boolean }
type Connection = Info & { id: string; expires: string }

export default function RemoteMcp({ consent }: { consent?: string }) {
  const { i18n } = useTranslation()
  const t = i18n.language.startsWith('fr') ? copy.fr : i18n.language.startsWith('es') ? copy.es : copy.en
  const local = mcpCopy(i18n.language)
  const { user, getToken, login, isLoading, isAuthenticated } = useAuth()
  const [links, setLinks] = useState<Connection[]>()
  const [info, setInfo] = useState<Info>()
  const [write, setWrite] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const path = consent ? '/mcp/requests/' + encodeURIComponent(consent) : '/mcp/connections'

  useEffect(() => {
    if (!isAuthenticated || (consent && window.self !== window.top)) return
    let cancelled = false
    if (consent) {
      void request<Info>(path, getToken).then(r => {
        if (!cancelled) r.ok ? setInfo(r.data) : setFailed(true)
      })
    } else {
      void request<Connection[]>(path, getToken).then(r => {
        if (!cancelled) r.ok ? setLinks(r.data) : setFailed(true)
      })
    }
    return () => { cancelled = true }
  }, [path, getToken, isAuthenticated, consent, user?.sub])

  async function decide(allow: boolean) {
    setBusy(true)
    const result = await request<{ redirect: string }>(path, getToken, {
      method: 'POST', body: JSON.stringify({ allow, write: allow && write }),
    })
    if (result.ok) window.location.replace(result.data.redirect)
    else setFailed(true)
  }
  async function revoke(id: string) {
    setBusy(true)
    const result = await request(path + '/' + id, getToken, { method: 'DELETE' })
    if (result.ok) setLinks(list => list?.filter(link => link.id !== id))
    else setFailed(true)
    setBusy(false)
  }

  const signIn = isLoading ? <progress /> : !isAuthenticated ? <button className={BUTTON_PRIMARY} onClick={login}>{t.login}</button> : null
  if (consent) return <main className="mx-auto max-w-lg space-y-5 p-6">
    <h1 className={PAGE_TITLE}>Ride MCP</h1>
    {failed || window.self !== window.top ? <p role="alert">{t.error}</p> : signIn ?? (info ?
      <section className={CARD + ' space-y-4 p-5'}>
        <p>{user?.email || user?.name}</p>
        <div className="break-all"><bdi>{info.name}</bdi><strong className="block">{info.origin}</strong></div>
        <p>{t.check}</p><p>{t.access}</p>
        {info.write && <label className="block"><input type="checkbox" checked={write} onChange={e => setWrite(e.target.checked)} /> {local.edits}
          {write && <span className="block text-sm">{local.warning}</span>}</label>}
        <div className="flex flex-wrap gap-3">
          <button disabled={busy} className={BUTTON_SECONDARY} onClick={() => decide(false)}>{t.no}</button>
          <button disabled={busy} className={BUTTON_PRIMARY} onClick={() => decide(true)}>{t.yes} · {write ? t.write : t.read}</button>
        </div>
      </section> : <progress />)}
  </main>
  return <div className="space-y-3 border-b border-current/15 pb-4 text-sm">
    <p>{t.how}</p>
    <div className="flex flex-wrap items-center gap-2">
      <code className="select-all break-all">{endpoint}</code>
      <button className={BUTTON_SECONDARY} onClick={async () => {
        try { await navigator.clipboard.writeText(endpoint); setCopied(true) } catch { setCopied(false) }
      }}>{copied ? t.copied : t.copy}</button>
    </div>
    {failed && <p role="alert">{t.failed}</p>}
    {signIn ?? (links ? links.length ? links.map(link => <div key={link.id} className="flex flex-wrap items-center justify-between gap-2">
      <div className="break-all"><bdi>{link.name}</bdi> · {link.origin}
        <p>{link.write ? t.write : t.read} · {t.until} {new Date(link.expires).toLocaleDateString(i18n.language)}</p></div>
      <button disabled={busy} className={BUTTON_SECONDARY} onClick={() => revoke(link.id)}>{t.revoke}</button>
    </div>) : <p>{t.empty}</p> : !failed && <progress />)}
  </div>
}
