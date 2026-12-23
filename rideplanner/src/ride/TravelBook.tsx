import { useEffect, useState } from 'react'
import { BookOpen, Download, Route } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { album, subjects } from '../lib/free-ride/landmark-photos'
import { CIRCUIT, STOPS, titleOf, type Journal } from '../lib/free-ride/around-world'
import { signature, isCrossing } from '../../packages/terrae-worlds'
import { hrefFor } from './use-hash-route'
import { DEVICE } from '../lib/access'
import { useAuth } from '../hooks/use-auth'

const thumb = (id: string) => '/ride/thumbs/world-' + id + '.webp'
const photos = async (owner: string, id: string) => {
  const frames = await album(owner, id)
  return subjects.flatMap((key) => (frames?.[key] ? [frames[key]] : []))
}
const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

// Assemble a standalone, printable book only on request. The stored
// camera frames stay local even when the expedition journal is synced.
async function exportBook(owner: string, journal: Journal, heading: string, subtitle: string, lang: string) {
  const doc = document.implementation.createHTMLDocument(heading)
  doc.documentElement.lang = lang
  const meta = doc.createElement('meta')
  meta.setAttribute('charset', 'utf-8')
  doc.head.prepend(meta)
  const add = (parent: HTMLElement, tag: string, text: string) => {
    const el = doc.createElement(tag)
    el.textContent = text
    parent.append(el)
    return el
  }
  add(
    doc.head,
    'style',
    `body{background:#102632;color:#f4f4e9;font:17px/1.6 system-ui;margin:0 auto;width:min(95%,840px)}h1,h2{line-height:1.1}h1{font-size:clamp(34px,6vw,65px)}h2{font-size:38px;margin:12px 0}article{padding:42px 0;border-top:1px solid #6c898e;break-inside:avoid}div{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px}img:only-child{grid-column:span 2}small{color:#74e9c8;letter-spacing:2px}@media print{body,small{background:white;color:#111}article{break-before:page}}`,
  )
  add(doc.body, 'h1', heading)
  add(doc.body, 'p', subtitle)
  const regions = journal.visited.filter((id) => !isCrossing(id) && CIRCUIT.includes(id))
  for (const [index, id] of regions.entries()) {
    const section = add(doc.body, 'article', '')
    add(section, 'small', String(index + 1).padStart(2, '0') + ' / ' + regions.length)
    add(section, 'h2', titleOf(id))
    add(section, 'p', signature(id)!.name)
    const pictures = await photos(owner, id)
    if (!pictures.length) {
      const response = await fetch(thumb(id))
      if (response.ok) pictures.push(await response.blob())
    }
    const grid = add(section, 'div', '')
    for (const frame of pictures) {
      const image = doc.createElement('img')
      image.alt = titleOf(id)
      image.src = await dataUrl(frame)
      grid.append(image)
    }
  }
  const link = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob(['<!doctype html>', doc.documentElement.outerHTML], { type: 'text/html;charset=utf-8' }),
  )
  link.download = 'RidePlanner-' + journal.date + '-' + regions.length + '.html'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function TravelBook({ journal, focus }: { journal: Journal; focus: string }) {
  const { t, i18n } = useTranslation()
  const { user, isLoading } = useAuth()
  const owner = user?.sub ?? DEVICE
  const language = i18n.language.startsWith('fr') ? 1 : i18n.language.startsWith('es') ? 2 : 0
  const [frames, setFrames] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [page, setPage] = useState(0)
  const heading = ['My world tour', 'Mon tour du monde', 'Mi vuelta al mundo'][language]
  const count = journal.visited.filter((id) => !isCrossing(id)).length
  const subtitle = [
    (journal.metres / 1000).toFixed(1) + ' km',
    journal.days + ' ' + (journal.days === 1 ? ['day', 'jour', 'día'] : ['days', 'jours', 'días'])[language],
    count + ' / ' + CIRCUIT.length + ' ' + ['worlds', 'mondes', 'mundos'][language],
  ].join(' · ')
  useEffect(() => {
    if (isLoading) return
    let active = true
    let urls: string[] = []
    void photos(owner, focus).then((blobs) => {
      if (!active) return
      urls = blobs.map((b) => URL.createObjectURL(b))
      setFrames(urls)
    })
    return () => {
      active = false
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [focus, isLoading, owner])
  const download = async () => {
    setBusy(true)
    setError(false)
    try {
      await exportBook(owner, journal, heading, subtitle, i18n.language)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      data-testid="expedition-book"
      className="grid gap-3 border-t border-white/15 p-4 md:col-span-2 md:grid-cols-[minmax(0,1.3fr)_1fr]"
    >
      <div className="relative overflow-hidden rounded-xl bg-black/20">
        <img
          className="aspect-video h-full max-h-56 w-full object-cover"
          alt={titleOf(focus)}
          src={frames[page] ?? thumb(focus)}
        />
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/90 to-transparent px-3 pb-2 pt-10">
          <strong>{titleOf(focus)}</strong>
          {frames.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {frames.map((url, i) => (
                <button
                  type="button"
                  className="size-10 rounded-full bg-black/55 text-sm font-bold aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                  key={url}
                  aria-pressed={page === i}
                  onClick={() => setPage(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="self-center text-sm">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <BookOpen size={18} />
          {heading}
        </h3>
        <p className="my-1 text-text-main">{subtitle}</p>
        <a
          className="mt-2 flex min-h-11 items-center gap-2 font-semibold text-accent hover:underline"
          href={hrefFor({ name: 'route', id: 'world-' + focus + '-signature' })}
        >
          <Route size={16} />
          {signature(focus)?.name}
        </a>
        {journal.visited.length === STOPS.length && (
          <p className="font-bold text-warning">{t('rideApp.around.complete')}</p>
        )}
        {count > 0 && (
          <button
            type="button"
            disabled={busy || isLoading}
            onClick={() => void download()}
            className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 font-bold hover:bg-white/20 disabled:opacity-60"
          >
            <Download size={15} />
            {busy
              ? '…'
              : ['Save illustrated book', 'Enregistrer le carnet illustré', 'Guardar el libro ilustrado'][language]}
          </button>
        )}
        {error && (
          <p role="alert">
            {
              ['Could not save your book.', 'Impossible d’enregistrer le carnet.', 'No se pudo guardar el libro.'][
                language
              ]
            }
          </p>
        )}
      </div>
    </div>
  )
}
