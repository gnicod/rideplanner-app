import { useTranslation } from 'react-i18next'
import type { RaceRoad } from '../../hooks/use-race-road'
import { roadbookRoadRows, roadFactText, roadKm, roadKmLine, roadLangOf, roadNum, roadSourceText, type RoadLang } from '../../lib/road-export'
import type { RaceRoadPoint } from '../../lib/race-landing'

const PAGE_WIDTH_MM = 194

type Tr = (key: string, vars?: Record<string, string | number>) => string

/** One feature: km line, type, measured fact, source. Never a colour, a score or a warning glyph */
function Row({ p, totalM, t, lang }: { p: RaceRoadPoint; totalM: number; t: Tr; lang: RoadLang }) {
  const fact = roadFactText(t, p, lang)
  return (
    <li data-testid="roadbook-road-row" data-m={Math.round(p.atM)} className="break-inside-avoid py-[1.2mm] border-b border-ink/35">
      <p className="font-display text-[8.5pt] font-semibold tabular-nums whitespace-nowrap">{roadKmLine(t, p.atM, totalM, lang)}</p>
      <p className="text-[8pt] font-bold">{t(`roadFeatures.type.${p.type}`)}</p>
      {fact && <p className="text-[7.5pt] tabular-nums">{fact}</p>}
      <p className="text-[6.5pt] text-ink/75">{roadSourceText(t, p, lang)}</p>
    </li>
  )
}

/**
 * The roadbook's road features page for a race line (council 22, RF2; Export and share's "Road
 * features in the roadbook"): the race page's palette, every listed feature of the final 20 km
 * with km, fact and source, 2-up, summit last-km dividers at their km, then the finish run-in on
 * its own page. The "Not in the map data" line always prints
 */
export function RoadFeaturesSheet({ race }: { race: RaceRoad }) {
  const { t: tf, i18n } = useTranslation()
  const t = tf as unknown as Tr
  const lang = roadLangOf(i18n.language)
  const { road } = race
  const { rows, finish } = roadbookRoadRows(road)
  const fin = road.finish
  const num1 = (n: number) => roadNum(n, lang, 1)
  const osmDate = road.osmBase ? new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(road.osmBase)) : null

  const footer = (
    <footer className="mt-2 pt-1 border-t border-ink text-[6.5pt] text-ink/85 flex flex-col gap-0.5">
      <p>{t('roadFeatures.notInData')}</p>
      {osmDate && <p>{t('roadFeatures.osmCredit', { date: osmDate })}</p>}
    </footer>
  )

  return (
    <div data-testid="roadbook-road" className="break-before-page mt-[6mm] print:mt-0" style={{ width: `${PAGE_WIDTH_MM}mm` }}>
      <div className="bg-paper text-ink text-[8pt] leading-snug font-sans [print-color-adjust:exact]">
        <header className="border-b-2 border-ink pb-1 mb-1.5">
          <h2 className="font-display text-[15pt] font-bold leading-none">{t('roadFeatures.sheetTitle')}</h2>
          <p className="mt-0.5 text-[7.5pt] tabular-nums">{t('roadFeatures.countMapped', { n: road.points.length })}</p>
        </header>
        <ol className="grid grid-cols-2 gap-x-[6mm]">
          {rows.map((r) => {
            if (r.kind === 'point') return <Row key={`p-${r.point.atM}-${r.point.type}`} p={r.point} totalM={road.totalM} t={t} lang={lang} />
            if (r.kind === 'summit') {
              return (
                <li key={`s-${r.atM}`} data-testid="roadbook-road-summit" className="col-span-2 break-after-avoid mt-1 pt-0.5 border-t-2 border-ink font-display text-[9pt] font-semibold">
                  {t('roadFeatures.summitTitle', { col: r.name, elev: r.eleM })}
                </li>
              )
            }
            return (
              <li key={`g-${r.atM}`} className="col-span-2 py-0.5 italic text-[7.5pt]">
                {t('roadFeatures.notMapped', { from: roadKm(r.fromM, lang), to: roadKm(r.toM, lang) })}
              </li>
            )
          })}
        </ol>
      </div>

      {/* The finish run-in on its own page (Camille's spec): facts first, then its points */}
      <section data-testid="roadbook-road-finish" className="break-before-page mt-[6mm] print:mt-0 bg-paper text-ink text-[8pt] leading-snug font-sans">
        <header className="border-b-2 border-ink pb-1 mb-1.5">
          <h2 className="font-display text-[15pt] font-bold leading-none">{t('roadFeatures.finishTitle')}</h2>
          <p className="mt-0.5 text-[8pt] tabular-nums">
            {t('roadFeatures.finishFacts', { g: num1(fin.avgPct), g1: num1(fin.lastKmPct), n: fin.turns })}
            {' · '}
            {fin.widthM === null ? t('roadFeatures.widthAtLineUnknown') : t('roadFeatures.widthAtLine', { w: num1(fin.widthM) })}
          </p>
        </header>
        <ol className="grid grid-cols-2 gap-x-[6mm]">
          {finish.map((p) => <Row key={`f-${p.atM}-${p.type}`} p={p} totalM={road.totalM} t={t} lang={lang} />)}
        </ol>
        {footer}
      </section>
    </div>
  )
}
