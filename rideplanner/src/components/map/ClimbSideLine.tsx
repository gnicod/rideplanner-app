import { useTranslation } from 'react-i18next'
import { climbSideOf, shortColName, type ClimbName } from '../../lib/cols'

/**
 * One line under a named climb (screen card, phone list, print): "Listed side: Galibier from
 * Valloire" when the climb rides a curated side, "Not a listed side" when it tops out at the
 * col by none of them. Nothing when no col matched or the sides are still loading: never a
 * guessed side, and never a figure (the curated side's numbers live in the col sheet).
 * Never wraps: the place truncates, the prefix stays; the DOM text and the title are full
 */
export function ClimbSideLine({ name, className = '' }: { name: ClimbName | undefined; className?: string }) {
  const { t } = useTranslation()
  const side = climbSideOf(name)
  if (!name || !side) return null
  if (side.kind === 'unlisted') {
    return (
      <span data-testid="climb-side-line" data-side="unlisted" className={`block min-w-0 truncate whitespace-nowrap ${className}`}>
        {t('cols.notListedSide')}
      </span>
    )
  }
  const col = shortColName(name.name)
  const full = t('cols.listedSideFull', { col, place: side.place })
  return (
    <span data-testid="climb-side-line" data-side={side.versantId} title={full} className={`flex min-w-0 whitespace-nowrap ${className}`}>
      <span className="shrink-0">{t('cols.listedSide')}</span>{' '}
      <span className="ml-1 min-w-0 truncate">{t('cols.listedSidePlace', { col, place: side.place })}</span>
    </span>
  )
}
