import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Check, ChevronDown } from 'lucide-react'
import type { CompiledWorld } from '../../packages/terrae-worlds'
import { album, photoLocations, subjects, type Subject } from '../lib/free-ride/landmark-photos'

const labels = {
  festival: ['Festival', 'Fête locale', 'Fiesta local'],
  passage: ['Crossing', 'Traversée', 'Travesía'],
  haven: ['Secret stop', 'Halte secrète', 'Rincón secreto'],
  rare: ['Rare encounter', 'Rencontre rare', 'Encuentro excepcional'],
}

type Pictures = Partial<Record<Subject, string>>

export function LandmarkAlbum({ world, owner }: { world: CompiledWorld; owner: string }) {
  const { i18n } = useTranslation()
  const lang = i18n.language.startsWith('fr') ? 1 : i18n.language.startsWith('es') ? 2 : 0
  const [images, setImages] = useState<Pictures | null>({})
  const [selected, select] = useState<Subject | null>(null)
  const spots = useMemo(() => photoLocations(world), [world])
  useEffect(() => {
    let active = true
    const urls: Pictures = {}
    void album(owner, world.def.id).then((result) => {
      if (!active) return
      if (!result) {
        setImages(null)
        return
      }
      for (const type of subjects) {
        const image = result[type]
        if (image) urls[type] = URL.createObjectURL(image)
      }
      setImages(urls)
    })
    return () => {
      active = false
      for (const url of Object.values(urls)) URL.revokeObjectURL(url)
    }
  }, [world, owner])
  const wanted = subjects.filter((k) => spots.some((p) => p.subject === k))
  if (!wanted.length) return null
  const count = Object.keys(images ?? {}).length
  const next = spots.find((p) => !images?.[p.subject])
  const hint = next && world.roads.get(next.road)?.def
  return (
    <details data-testid="landmark-album" className="mb-3 border-b border-border pb-2">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
        <Camera size={16} className="text-accent" />
        <span className="flex-1">{['Photo challenge', 'Défi photo', 'Reto fotográfico'][lang]}</span>
        {count === wanted.length && <Check size={16} className="text-accent" />}
        <span className="tabular-nums">
          {count} / {wanted.length}
        </span>
        <ChevronDown size={15} />
      </summary>
      {images ? (
        <>
          <p className="mb-2 leading-5 text-text-muted">
            {
              [
                'Ride past each scene to save a photo. Tap a photo to enlarge it.',
                'Passez devant chaque scène pour enregistrer une photo. Touchez une photo pour l’agrandir.',
                'Pasa junto a cada escena para guardar una foto. Toca una foto para ampliarla.',
              ][lang]
            }
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {wanted.map((type) => (
              <button
                type="button"
                className="overflow-hidden rounded-lg border border-border bg-bg-sunken text-left disabled:text-text-muted aria-pressed:border-accent"
                disabled={!images[type]}
                key={type}
                aria-pressed={selected === type}
                onClick={() => select(type === selected ? null : type)}
              >
                {images[type] ? (
                  <img className="aspect-video w-full object-cover" alt="" src={images[type]} />
                ) : (
                  <span className="grid aspect-video place-items-center">
                    <Camera size={20} strokeWidth={1.4} />
                  </span>
                )}
                <span className="block p-2 font-semibold">{labels[type][lang]}</span>
              </button>
            ))}
          </div>
          {selected && images[selected] && (
            <img className="mt-2 w-full rounded-lg" src={images[selected]} alt={labels[selected][lang]} />
          )}
          {hint && next && (
            <p className="my-2 text-accent">
              {labels[next.subject][lang]} ·{' '}
              {hint.id === 'hidden' || hint.id === 'secret'
                ? ['Explore the hidden road', 'Explorez la route secrète', 'Explora el camino secreto'][lang]
                : hint.name}
            </p>
          )}
        </>
      ) : (
        <p>
          {
            ['Photo storage unavailable', 'Stockage des photos indisponible', 'Almacenamiento de fotos no disponible'][
              lang
            ]
          }
        </p>
      )}
    </details>
  )
}
