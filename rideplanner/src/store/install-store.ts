import { create } from 'zustand'

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>
}

interface InstallState {
  prompt: InstallPrompt | null
  showAppleHelp: boolean
}

export const useInstallStore = create<InstallState>(() => ({ prompt: null, showAppleHelp: false }))

// Each entry owns its browser prompt. Capture it before any menu or lazy screen opens.
export function listenForInstall() {
  const ios = navigator as Navigator & { standalone?: boolean }
  if (ios.standalone || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) return

  if (ios.standalone === false) useInstallStore.setState({ showAppleHelp: true })
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    useInstallStore.setState({ prompt: event as InstallPrompt })
  })
  window.addEventListener('appinstalled', () => {
    useInstallStore.setState({ prompt: null, showAppleHelp: false })
  })
}
