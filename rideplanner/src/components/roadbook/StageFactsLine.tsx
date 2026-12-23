import { useTranslation } from 'react-i18next'
import { surfaceSummaryText } from '../../hooks/use-surface'
import { formatPrintClock } from '../../lib/ride-eta'
import { factChunks, type SheetFacts } from '../../lib/stage-facts'
import { useRouteStore } from '../../store/route-store'

/**
 * The sheet's facts line, under the profile: water, surface, main roads and crosswind on
 * this sheet's stretch. A measured figure, or what is missing and what to do ("not loaded ·
 * turn on the wind layer"). One table row with fixed columns (table-fixed): a cell breaks
 * only between its chunks, never inside a figure ("38 km", "07:40"), and never between the
 * label and its first word. `stampClock`: the fetch time the header stamp already prints
 */
export function StageFactsLine({ facts, stampClock = null }: { facts: SheetFacts; stampClock?: string | null }) {
  const { t } = useTranslation()
  const profile = useRouteStore((s) => s.routingProfile)
  const chunks = factChunks(t, facts, (segments) => surfaceSummaryText(t, segments), formatPrintClock, stampClock, profile)
  const reason = (fact: { state: string; reason?: string }) => (fact.state === 'missing' ? fact.reason : undefined)
  return (
    <table data-testid="roadbook-facts" className="w-full mt-1 table-fixed border-collapse border-y border-ink/60 text-[7.5pt] leading-tight tabular-nums text-left">
      <colgroup>
        <col className="w-[42mm]" />
        <col />
        <col className="w-[44mm]" />
        <col className="w-[48mm]" />
      </colgroup>
      <tbody>
        <tr className="align-top">
          <Fact testId="roadbook-water" state={facts.water.state} label={t('roadbook.facts.water')} chunks={chunks.water} />
          <Fact testId="roadbook-surface" state={facts.surface.state} label={t('surface.title')} chunks={chunks.surface} pending={facts.surfaceLoading} />
          <Fact testId="roadbook-main-roads" state={facts.mainRoads.state} reason={reason(facts.mainRoads)} label={t('routeStats.mainRoads')} chunks={chunks.mainRoads} />
          <Fact testId="roadbook-crosswind" state={facts.crosswind.state} reason={reason(facts.crosswind)} label={t('routeStats.crosswind')} chunks={chunks.crosswind} />
        </tr>
      </tbody>
    </table>
  )
}

/** "longest gap 187 km": a no-break space between a number and what follows it */
function glueFigures(words: string): string {
  return words.replace(/(\d)\s+(?=\S)/g, '$1 ')
}

function Fact({ testId, state, reason, label, chunks, pending = false }: {
  testId: string
  state: string
  reason?: string
  label: string
  chunks: string[]
  pending?: boolean
}) {
  const { t } = useTranslation()
  const [first, ...rest] = chunks
  return (
    <td data-testid={testId} data-state={state} data-reason={reason} data-print-pending={pending || undefined} className="py-[2px] pr-2">
      {/* The value starts on its label's line: a no-break space after the label. A first chunk
          too long for the column (a long translation) wraps between its words, never inside a
          figure ("187 km"), rather than spill into the next cell */}
      <span data-testid="fact-head">
        <b className="font-display text-[8.5pt] whitespace-nowrap">{t('roadbook.facts.label', { label })}</b>{' '}{glueFigures(first)}
      </span>
      {rest.map((c, i) => <span key={i}> <span className="whitespace-nowrap">{c}</span></span>)}
    </td>
  )
}
