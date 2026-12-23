import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ClimbName } from '../../lib/cols'
import type { FinalCard, FinalCardClimb } from '../../lib/final-card'
import { signedGrade } from '../../lib/descents'
import { crosswindMissingWords } from '../../lib/stage-facts'
import { climbTitle } from '../../hooks/use-climb-names'
import { ClimbSideLine } from '../map/ClimbSideLine'

interface Props {
  card: FinalCard
  names: ReadonlyMap<number, ClimbName>
  /** 'sheet': a block inside the roadbook; 'card': the standalone "Print final 10 km" card, bigger type */
  size: 'sheet' | 'card'
  /** The wind layer is on with a forecast for an older version of the route: "refresh the wind" */
  windStale?: boolean
}

const km1 = (km: number) => km.toFixed(1)

/**
 * The final-10 km card: the last climb and finish rise (steepest 500 m, km to go at the top),
 * each with its listed side line, the last descent, km markers 10/5/3/2/1 with the next km's gradient, crosswind sectors
 * (only with a fresh forecast, else "not loaded · turn on the wind layer", the facts line's words) and cobbles. Black on paper, B/W safe.
 * Figures only: no speeds, no danger ratings, no 100 m figures
 */
export function FinalCardBlock({ card, names, size, windStale = false }: Props) {
  const { t } = useTranslation()
  const big = size === 'card'
  const text = big ? 'text-[11pt]' : 'text-[8pt]'
  const figure = big ? 'text-[16pt]' : 'text-[10pt]'
  const labelW = big ? 'w-[30mm]' : 'w-[22mm]'

  const climbLine = (c: FinalCardClimb) => {
    const max = c.max500 === null
      ? t('finalCard.max500None')
      : t(c.max500Window ? 'finalCard.max500Window' : 'finalCard.max500', { grade: c.max500.toFixed(1), toGo: km1(c.max500ToGoKm ?? 0) })
    return (
      <>
        <b>{climbTitle(t, names.get(c.peakIdx), c.n, false)}</b>
        {' · '}
        {t('finalCard.climbFigures', { km: km1(c.lengthKm), gain: c.gain, avg: c.avgGrad.toFixed(1) })}
        {' · '}
        <b data-testid="final-card-max">{max}</b>
        {' · '}
        {t('finalCard.topToGo', { km: km1(c.topToGoKm) })}
      </>
    )
  }

  const d = card.descent
  return (
    <div data-testid="final-card" className={`${text} leading-snug tabular-nums`} title={t('roadbook.gradeNote')}>
      <dl className="flex flex-col gap-[1.5mm]">
        {card.climbs.length === 0 && (
          <Row label={t('finalCard.climb')} labelW={labelW}>
            <span data-testid="final-card-climb">{t('finalCard.noClimb')}</span>
          </Row>
        )}
        {card.climbs.map((c) => (
          <Row key={c.kind} label={t(c.kind === 'climb' ? 'finalCard.climb' : 'finalCard.rise')} labelW={labelW}>
            <span data-testid={`final-card-${c.kind}`}>{climbLine(c)}</span>
            {/* The listed side ("Listed side: X from Y" / "Not a listed side"), never a guess */}
            <ClimbSideLine name={names.get(c.peakIdx)} className="italic" />
          </Row>
        ))}
        {d && (
          <Row
            label={d.last ? <span className="px-[2px] border border-ink font-bold">{t('descent.lastTag')}</span> : t('finalCard.descent')}
            labelW={labelW}
          >
            <span data-testid="final-card-descent">
              {t('finalCard.descentFigures', { km: km1(d.lengthKm), grade: signedGrade(d.avgGrad, 1), top: km1(d.topToGoKm) })}
              {d.steepest && (
                <>
                  {' · '}
                  <b>{t('finalCard.max500', { grade: signedGrade(d.steepest.grad, 1), toGo: km1(d.steepest.toGoKm) })}</b>
                </>
              )}
            </span>
          </Row>
        )}
      </dl>

      <table data-testid="final-card-markers" className="mt-[2mm] border-collapse">
        <tbody>
          <tr>
            <th scope="row" className={`${labelW} pr-2 text-left font-semibold align-bottom`}>{t('finalCard.kmToGo')}</th>
            {card.markers.map((m) => (
              <td key={m.km} className={`px-[2.5mm] border-l border-ink/40 text-center font-display font-bold ${figure} leading-none`}>{m.km}</td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${labelW} pr-2 text-left font-semibold`}>{t('finalCard.nextKm')}</th>
            {card.markers.map((m) => (
              <td key={m.km} data-testid="final-card-marker" data-km={m.km} className="px-[2.5mm] border-l border-ink/40 text-center font-display">
                {m.grad === null ? '–' : `${signedGrade(m.grad, 1)}%`}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <dl className="mt-[2mm] flex flex-col gap-[1.5mm]">
        <Row label={t('finalCard.wind')} labelW={labelW}>
          <span data-testid="final-card-wind" data-state={card.wind.state}>
            {card.wind.state === 'off'
              ? crosswindMissingWords(t, windStale ? 'stale' : 'off').join(' ')
              : card.wind.sectors.length === 0
                ? t('finalCard.windNone')
                : card.wind.sectors.map((s) => t('finalCard.windSector', { from: km1(s.fromToGoKm), to: km1(s.toToGoKm), side: t(`routeStats.echelon.${s.side}`) })).join(' · ')}
          </span>
        </Row>
        {card.cobbles.length > 0 && (
          <Row label={t('finalCard.cobbles')} labelW={labelW}>
            <span data-testid="final-card-cobbles">
              {card.cobbles.map((c) => t('finalCard.cobblesStretch', { length: km1(c.lengthKm), from: km1(c.fromToGoKm), to: km1(c.toToGoKm) })).join(' · ')}
            </span>
          </Row>
        )}
      </dl>
    </div>
  )
}

function Row({ label, labelW, children }: { label: ReactNode; labelW: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className={`${labelW} shrink-0 font-semibold`}>{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}
