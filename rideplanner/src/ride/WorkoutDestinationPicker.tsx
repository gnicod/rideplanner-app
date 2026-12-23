import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Earth, Mountain, X } from 'lucide-react'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { WORLD_TOURS } from './scenic-tours'

export function WorkoutDestinationPicker({ tour, change, world, selectWorld }: {
  tour: boolean
  change: (tour: boolean) => void
  world: typeof WORLD_TOURS[number]
  selectWorld: (id: string) => void
}) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = t('rideApp.changeWorld')
  return <div className="@container" data-testid="coach-ride-in">
    <div className="@lg:grid @lg:grid-cols-[1fr_2fr] @lg:items-center @lg:gap-2">
      <div className="flex items-center justify-between gap-2 @lg:flex-col @lg:items-start @lg:gap-0">
        <span className="text-xs font-medium text-text-muted">{t('rideApp.rideIn')}</span>
        <button type="button" aria-haspopup="dialog" className="inline-flex min-h-11 shrink-0 items-center @lg:min-h-8 gap-1.5 rounded-lg text-sm font-semibold text-accent focus-visible:outline-accent"
          onClick={() => dialog.current?.showModal()}>
          <Earth size={16} aria-hidden="true" />{title}
        </button>
      </div>
      <div role="group" aria-label={t('rideApp.rideIn')} className="grid grid-cols-2 gap-1 rounded-xl bg-bg-sunken p-1">
        {[false, true].map(onTour => {
          const Icon = onTour ? Earth : Mountain
          return <button type="button" key={String(onTour)} aria-pressed={tour === onTour}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-sm font-semibold aria-pressed:bg-accent-soft aria-pressed:text-accent focus-visible:outline-accent"
            onClick={() => change(onTour)}>
            <Icon className="shrink-0" size={16} />
            <span>{onTour ? t('rideApp.tour') : OPEN_WORLDS[world.world].title}</span>
          </button>
        })}
      </div>
    </div>
    <dialog ref={dialog} aria-label={title} className="m-auto max-h-[85dvh] w-[min(48rem,95vw)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-bg-main text-text-main backdrop:bg-black/70">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-bg-main px-4 py-2">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <button type="button" aria-label={t('rideApp.plan.cancel')} onClick={() => dialog.current?.close()}
          className="grid size-11 place-items-center rounded-xl hover:bg-bg-card focus-visible:outline-accent"><X size={20} /></button>
      </div>
      <div className="grid grid-cols-2 gap-3 px-4 pb-4 sm:grid-cols-3">
        {WORLD_TOURS.map(item => {
          const selected = !tour && item.id === world.id
          return <button type="button" key={item.id} aria-pressed={selected}
            className="relative overflow-hidden rounded-xl border border-border bg-bg-card text-left text-sm font-semibold hover:border-accent focus-visible:outline-accent aria-pressed:border-accent aria-pressed:text-accent"
            onClick={() => {
              selectWorld(item.id)
              change(false)
              dialog.current?.close()
            }}>
            <img className="aspect-video w-full object-cover" loading="lazy" src={'/ride/thumbs/' + item.id + '.webp'} alt="" />
            <span className="block px-3 py-2">{OPEN_WORLDS[item.world].title}</span>
            {selected && <Check size={24} className="absolute right-2 top-2 rounded-full bg-accent p-1 text-accent-foreground" aria-hidden="true" />}
          </button>
        })}
      </div>
    </dialog>
  </div>
}
