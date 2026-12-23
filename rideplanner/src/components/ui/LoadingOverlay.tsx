import { useRouteStore } from '../../store/route-store'
import { Loader2 } from 'lucide-react'

export function LoadingOverlay() {
  const isLoading = useRouteStore((s) => s.isLoading)
  const loadingText = useRouteStore((s) => s.loadingText)

  if (!isLoading) return null

  return (
    <div className="fixed inset-0 bg-bg-main/60 backdrop-blur-sm flex flex-col items-center justify-center gap-5 z-[300] animate-in fade-in duration-300">
      <div className="relative flex items-center justify-center">
        <div className="absolute w-20 h-20 rounded-full border-2 border-accent/20 animate-pulse" />
        <Loader2 className="w-10 h-10 text-accent animate-spin" />
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <span className="text-text-main font-bold tracking-tight text-lg">{loadingText || 'Loading...'}</span>
        <span className="text-text-muted text-label font-medium animate-pulse">Please wait</span>
      </div>
    </div>
  )
}
