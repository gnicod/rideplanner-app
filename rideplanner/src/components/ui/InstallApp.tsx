import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useInstallStore } from '../../store/install-store'
import { useRouteStore } from '../../store/route-store'

export function InstallApp({ placement }: { placement: 'planner' | 'ride' }) {
  const { t } = useTranslation()
  const { prompt, showAppleHelp } = useInstallStore()
  if (!prompt && !showAppleHelp) return null

  const label = t('install.action', { app: placement === 'planner' ? 'RidePlanner' : 'RidePlanner Ride' })
  async function install() {
    if (!prompt) {
      useRouteStore.getState().addToast(t('install.apple'), 'info')
      return
    }
    // A native prompt can only be used once, including when dismissed.
    useInstallStore.setState({ prompt: null })
    try {
      await prompt.prompt()
    } catch {
      useRouteStore.getState().addToast(t('install.failed'), 'error')
    }
  }

  return (
    <button
      type="button"
      role={placement === 'planner' ? 'menuitem' : undefined}
      onClick={install}
      title={label}
      className={`flex shrink-0 items-center text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
        placement === 'ride'
          ? 'h-11 w-11 justify-center rounded-xl text-accent hover:bg-bg-card'
          : 'min-h-11 w-full gap-2.5 px-3 text-sm text-text-main hover:bg-bg-main'
      }`}
    >
      <Download size={placement === 'planner' ? 16 : 20} className="shrink-0 text-accent" aria-hidden="true" />
      <span className={placement === 'ride' ? 'sr-only' : undefined}>{label}</span>
    </button>
  )
}
