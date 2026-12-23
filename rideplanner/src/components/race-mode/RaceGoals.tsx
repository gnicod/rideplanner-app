import { useTranslation } from 'react-i18next'
import type { Goal } from '../../lib/race/objectives'

export function RaceGoals({ goals }: { goals?: Goal[] }) {
  const { t } = useTranslation()
  if (!goals?.length) return null
  return (
    <ul className="my-1 font-sans text-[13px] leading-snug" aria-label={t('raceMode.goals')} data-testid="race-goals">
      {goals.map(goal => (
        <li key={goal.key} className="flex items-start gap-1.5">
          <span aria-hidden="true">{goal.done ? '✓' : '○'}</span>
          {goal.done && <span className="sr-only">{t('raceMode.achieved')}</span>}
          {t(`raceMode.goal_${goal.key}`, { name: goal.name, km: goal.km })}
        </li>
      ))}
    </ul>
  )
}
