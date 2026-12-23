import { lazy, Suspense } from 'react'
import { flagOn } from '../../config/flags'

// Behind ?ff=world3d. With the flag off nothing of the preview loads: the entry (strings)
// and the view (three.js, the world builder) are their own lazy chunks
const World3dEntry = lazy(() => import('./World3dEntry'))

export function World3dButton({ className = '' }: { className?: string }) {
  if (!flagOn('world3d')) return null
  return (
    <Suspense fallback={null}>
      <World3dEntry className={className} />
    </Suspense>
  )
}
