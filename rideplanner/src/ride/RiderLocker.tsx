import { worldWords } from './world-championship'
import { NATIONAL_KITS, RAINBOW } from '../../packages/terrae-cycling/jerseys'
import { hasRainbowPaint, stageKits } from '../lib/race/championships'
import { TitleHistory, useTitles } from './WorldChampionships'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, LockKeyhole, Pause, Play, RotateCcw, Scan, X } from 'lucide-react'
import {
  RIDER_PAINT,
  RIDER_SLOTS,
  TT_SLOTS,
  type RiderSlot,
  type RiderPiece,
} from '../../packages/terrae-cycling/riding'
import { passportStorage, savedKit } from '../lib/free-ride/passport'
import { COLLECTION, equipPiece, exploredMetres, paintNames, wornEquipment } from '../lib/free-ride/rider-locker'
import { chosenFinish } from '../lib/indoor/career'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './ride-ui'
import { lockerCopy } from './rider-locker-copy'
import { useTranslation } from 'react-i18next'
import { GaragePassport } from './WorldPassport'
import { riderStudio } from './rider-studio'

const isTT = (slot: RiderSlot) => TT_SLOTS.some(key => slot === key)
const DEFAULT: RiderPiece = { variant: 0 }
const POSITIONS = RIDER_SLOTS.flatMap((slot) => COLLECTION[slot].map((model) => model.km))
const CHIP =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-slate-950/75 px-3 text-xs font-semibold text-white hover:bg-slate-950'
const CHOICE =
  'rounded-xl border border-border-strong bg-bg-main hover:bg-bg-sunken aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-accent'

export function RiderPreview({ owner }: { owner?: string }) {
  const titles = useTitles()
  const champion = hasRainbowPaint(titles)
  const nation = titles?.nationals.paint
  const kit = stageKits(titles?.titles ?? [], 'road', titles?.nationals.allTitles).user
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    let studio: ReturnType<typeof riderStudio> | undefined
    try {
      studio = riderStudio(canvas)
      studio.equip({ ...chosenFinish(owner), ...(savedKit(passportStorage(), champion, nation) ?? { body: '#ec372a', band: '#f2f1ec' }) }, false, kit)
    } catch {
      canvas.hidden = true
    }
    return () => studio?.dispose()
  }, [owner, champion, nation, kit])
  return <canvas aria-hidden="true" ref={ref} className="h-52 w-full rounded-xl bg-bg-card" />
}

type LockerProps = { language: string; owner?: string; onClose: () => void }

export default function RiderLocker(props: LockerProps) {
  const titles = useTitles()
  if (!titles) return null
  return <LockerContents {...props} titles={titles} key={String(hasRainbowPaint(titles)) + titles.nationals.paint} />
}

function LockerContents({ language, owner, onClose, titles }: LockerProps & { titles: NonNullable<ReturnType<typeof useTitles>> }) {
  const champion = hasRainbowPaint(titles)
  const nation = titles?.nationals.paint
  const rainbowLabel = worldWords(language).rainbow
  const { t } = useTranslation()
  const [jersey, setJersey] = useState(false)
  const copy = lockerCopy(language)
  const [device] = useState(passportStorage)
  const [initial, setInitial] = useState(() => savedKit(device, champion, nation) ?? { body: '#ec372a', band: '#f2f1ec' })
  const [worn, setWorn] = useState(() => initial.equipment ?? {})
  const [metres] = useState(() => exploredMetres(device))
  const [slot, setSlot] = useState<RiderSlot>('helmet')
  const [piece, setPiece] = useState<RiderPiece>(worn.helmet ?? DEFAULT)
  const timeTrial = isTT(slot)
  const worldKit = stageKits(titles?.titles ?? [],timeTrial ? 'itt' : 'road', titles.nationals.allTitles).user
  const [detail, setDetail] = useState(false)
  const [moving, setMoving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const studio = useRef<ReturnType<typeof riderStudio> | null>(null)

  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  const canvas = useCallback((element: HTMLCanvasElement | null) => {
    if (!element) return
    try {
      studio.current = riderStudio(element)
    } catch {
      setFailed(true)
    }
    return () => {
      studio.current?.dispose()
      studio.current = null
    }
  }, [])
  useEffect(() => {
    studio.current?.equip({ ...chosenFinish(owner), ...initial, equipment: { ...worn, [slot]: piece } }, timeTrial, worldKit)
  }, [initial, owner, slot, piece, worn, timeTrial, worldKit])
  useEffect(() => studio.current?.focus(detail ? slot : 'full'), [slot, detail])
  useEffect(() => studio.current?.play(moving), [moving])

  function changeView(closeUp: boolean) {
    setDetail(closeUp)
    if (closeUp) setMoving(false)
  }
  function select(next: RiderSlot) {
    setJersey(false)
    setSlot(next)
    if (next !== slot) setPiece(worn[next] ?? DEFAULT)
    setError(false)
    changeView(true)
  }
  function preview(next: RiderPiece) {
    setPiece(next)
    setError(false)
    changeView(true)
  }
  function equip() {
    const saved = equipPiece(device, slot, piece, champion, nation)
    setError(!saved)
    if (saved) setWorn(wornEquipment(device, champion, nation))
  }
  const current = worn[slot] ?? DEFAULT
  const active = current.variant === piece.variant && current.tone === piece.tone && current.national === piece.national && !!current.rainbow === !!piece.rainbow && current.geometry === piece.geometry
  // The persisted variant is the catalogue index, independent of display order.
  const models = COLLECTION[slot].map((model, variant) => ({ model, variant }))
  if (slot === 'rims') models.sort((a, b) => parseInt(a.model.name) - parseInt(b.model.name))
  const selected = COLLECTION[slot][piece.variant]
  const proFrames: Partial<Record<string, string>> = copy.proFrames
  const description = slot === 'frame' ? proFrames[selected.name] : undefined
  const locked = metres < selected.km * 1000
  const goal = locked ? selected : COLLECTION[slot].find((model) => metres < model.km * 1000)
  const count = POSITIONS.filter((km) => metres >= km * 1000).length
  const distance = (Math.floor(metres / 10) / 100).toLocaleString(language)
  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      aria-labelledby="kit-title"
      className="m-auto max-h-[96dvh] w-[calc(100%-1rem)] max-w-5xl overflow-y-auto overscroll-contain rounded-2xl border border-border-strong bg-bg-card text-text-main shadow-xl backdrop:bg-black/70"
    >
      <header className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6 sm:py-3">
        <h2 id="kit-title" className="font-display text-xl font-semibold">
          {copy.title}
        </h2>
        <span className="ml-auto text-xs font-medium text-text-muted">
          {count} / {POSITIONS.length} {copy.available}
        </span>
        <button
          className="grid size-11 place-items-center rounded-full hover:bg-bg-sunken"
          aria-label={copy.close}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </header>
      <TitleHistory id="user" />
      <div className="grid lg:grid-cols-[1.3fr_1fr]">
        <div className="relative flex h-[clamp(13rem,31dvh,26rem)] flex-col overflow-hidden bg-linear-to-b from-[#c3d9de] via-[#f2f1e7] to-[#a5bcb9] lg:h-auto lg:min-h-[28rem]">
          {!failed ? (
            <canvas
              ref={canvas}
              tabIndex={0}
              aria-label={copy.turn}
              className="min-h-0 w-full flex-1 touch-none cursor-grab active:cursor-grabbing"
              onKeyDown={(e) => {
                if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                  e.preventDefault()
                  studio.current?.orbit(
                    e.key === 'ArrowRight' ? 0.2 : e.key === 'ArrowLeft' ? -0.2 : 0,
                    e.key === 'ArrowUp' ? 0.12 : e.key === 'ArrowDown' ? -0.12 : 0,
                  )
                }
              }}
            />
          ) : (
            <p className="m-auto max-w-xs p-6 text-center text-slate-800">{copy.no3d}</p>
          )}
          {!failed && (
            <div className="flex flex-wrap items-center justify-center gap-2 px-2 pb-2 sm:pb-4">
              <span className="hidden text-center text-xs text-slate-800 lg:block lg:w-full">{copy.turn}</span>
              <button hidden={jersey} className={CHIP} onClick={() => changeView(!detail)}>
                <Scan size={16} />
                {detail ? copy.full : copy.detail}
              </button>
              <button
                className={CHIP}
                onClick={() => {
                  changeView(false)
                  setMoving(!moving)
                }}
              >
                {moving ? <Pause size={15} /> : <Play size={15} />}
                {moving ? copy.pause : copy.play}
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3 p-3 sm:gap-5 sm:p-6">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-bg-sunken p-1">
            {[false, true].map(tt => (
              <button key={String(tt)} aria-pressed={timeTrial === tt}
                className="min-h-10 rounded-lg px-2 text-sm font-semibold aria-pressed:bg-accent aria-pressed:text-bg-main"
                onClick={() => { if (timeTrial !== tt) select(tt ? 'ttFrame' : 'frame') }}>
                {tt ? copy.timeTrial : copy.road}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button hidden={timeTrial} aria-pressed={jersey} className="min-h-10 grow basis-[29%] rounded-full bg-bg-sunken px-2 text-sm font-semibold aria-pressed:bg-text-main aria-pressed:text-bg-main"
              onClick={() => { setJersey(true); setPiece(worn[slot] ?? DEFAULT); changeView(false) }}>
              {t('rideApp.jersey')}
            </button>
            {RIDER_SLOTS.filter(key => isTT(key) === timeTrial).map((key) => (
              <button
                key={key}
                aria-pressed={!jersey && key === slot}
                className="min-h-10 grow basis-[29%] rounded-full bg-bg-sunken sm:basis-auto px-2 text-sm font-semibold aria-pressed:bg-text-main aria-pressed:text-bg-main"
                onClick={() => select(key)}
              >
                {copy[key]}
              </button>
            ))}
          </div>
          {jersey ? <GaragePassport onEquip={() => setInitial(savedKit(device, champion, nation) ?? { body: '#ec372a', band: '#f2f1ec' })} /> : <>
          <div>
            <div className={models.length === 5 ? 'grid grid-cols-6 gap-2' : 'grid grid-cols-3 gap-2'}>
              {models.map(({ model, variant }) => {
                const pro = slot === 'frame' && proFrames[model.name]
                return (
                  <button
                    key={variant}
                    aria-pressed={piece.variant === variant}
                    className={
                      CHOICE + (models.length === 5 ? (variant < 3 ? ' col-span-2' : ' col-span-3') : '') + ' flex min-h-17 flex-col items-center justify-center gap-1 px-1 text-sm font-semibold'
                    }
                    onClick={() => preview({ ...piece, variant })}
                  >
                    {pro && <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Pro</span>}
                    {slot === 'frame' || slot === 'cockpit' || slot === 'ttFrame' || slot === 'ttHelmet' || slot === 'ttWheels' || slot === 'ttBars' ? copy[COLLECTION[slot][variant].name] : model.name}
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                      {metres < model.km * 1000 ? (
                        <>
                          <LockKeyhole size={12} />
                          {model.km} km
                        </>
                      ) : variant === current.variant ? (
                        <>
                          <Check size={12} />
                          {copy.on}
                        </>
                      ) : (
                        copy.preview
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
            {description && <p className="mt-2 text-sm text-text-muted" aria-live="polite">{description}</p>}
          </div>
          {slot === 'frame' && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">{copy.geometry}</legend>
              <div className="grid grid-cols-3 gap-2">
                {([undefined, 'level', 'compact'] as const).map(geometry => (
                  <button
                    key={geometry ?? 'sloping'}
                    className={CHOICE + ' min-h-11 text-sm font-semibold'}
                    aria-pressed={piece.geometry === geometry}
                    onClick={() => preview({ ...piece, geometry })}
                  >
                    {geometry === 'compact' ? copy.compactFrame : copy[geometry ?? 'sloping']}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="mb-1 flex w-full items-center justify-between text-sm font-semibold">
              {copy.colour}
              <span className="text-xs font-medium text-text-muted">{piece.national ? worldWords(language).paint : piece.rainbow ? rainbowLabel : copy[piece.tone ?? 'team']}</span>
            </legend>
            {nation && <button type="button" aria-pressed={piece.national === nation} data-testid="national-paint"
              className={CHOICE + ' mb-1 flex min-h-11 w-full items-center gap-2 px-3 text-sm font-semibold'}
              onClick={() => preview({ ...piece, rainbow: false, national: piece.national ? undefined : nation })}>
              <span className="h-5 w-10 rounded-sm border border-border-strong" style={{ background: 'linear-gradient(' +
                NATIONAL_KITS[nation].slice(1).map((c,i) => c + ' ' + i*100/3 + '% ' + (i+1)*100/3 + '%').join(',') + ')' }}/>
              {worldWords(language).paint} · {nation}
              {piece.national && <Check size={16} className="ml-auto"/>}
            </button>}
            {champion && <button type="button" aria-pressed={!!piece.rainbow} data-testid="rainbow-paint"
              className={CHOICE + ' flex min-h-11 w-full items-center gap-2 px-3 text-sm font-semibold'}
              onClick={() => preview({ ...piece, national: undefined, rainbow: !piece.rainbow })}>
              <span className="h-5 w-10 rounded-sm" style={{ background: 'linear-gradient(' +
                RAINBOW.map((c,i) => c + ' ' + i*20 + '% ' + (i+1)*20 + '%').join(',') + ')' }} />
              {rainbowLabel}
              {piece.rainbow && <Check size={16} className="ml-auto" />}
            </button>}
            <div className="grid grid-cols-9">
              {[undefined, ...paintNames].map((tone) => (
                <button
                  key={tone ?? 'team'}
                  aria-label={copy[tone ?? 'team']}
                  title={copy[tone ?? 'team']}
                  aria-pressed={!piece.national && !piece.rainbow && piece.tone === tone}
                  onClick={() => preview({ ...piece, tone, national: undefined, rainbow: false })}
                  className="group grid h-11 place-items-center"
                >
                  <span
                    className="grid aspect-square w-[75%] max-w-8 place-items-center rounded-full border border-border-strong ring-offset-2 ring-offset-bg-card group-aria-pressed:ring-2 group-aria-pressed:ring-accent"
                    style={{ background: tone ? RIDER_PAINT[tone] : undefined }}
                  >
                    {!tone ? (
                      <RotateCcw size={14} />
                    ) : !piece.national && !piece.rainbow && piece.tone === tone ? (
                      <Check size={15} className={tone === 'midnight' ? 'text-white' : 'text-black'} />
                    ) : null}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          <div aria-live="polite" className="mt-auto space-y-2">
            {goal && (
              <div>
                <div className="mb-1 flex justify-between text-sm font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <LockKeyhole size={13} />
                    {goal.name}
                  </span>
                  <span>
                    {distance} / {goal.km} km
                  </span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-border-strong">
                  <div className="h-full bg-accent" style={{ width: metres / (goal.km * 10) + '%' }} />
                </div>
              </div>
            )}
            <p className="text-[13px] leading-snug text-text-muted">{timeTrial ? copy.ttHint : slot === 'frame' || slot === 'rims' || slot === 'cockpit' ? copy.cosmetic : copy.progress}</p>
            {error && (
              <p role="alert" className="text-sm text-red-400">
                {copy.error}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button className={BUTTON_SECONDARY} onClick={() => preview(DEFAULT)}>
              {copy.reset}
            </button>
            <button className={BUTTON_PRIMARY + ' flex-1'} disabled={active || locked} onClick={equip}>
              {locked ? (
                <>
                  <LockKeyhole size={16} />
                  {copy.locked}
                </>
              ) : active ? (
                <>
                  <Check size={16} />
                  {copy.on}
                </>
              ) : (
                copy.equip
              )}
            </button>
          </div>
          </>}
        </div>
      </div>
    </dialog>
  )
}
