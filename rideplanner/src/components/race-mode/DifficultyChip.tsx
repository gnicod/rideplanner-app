import { useTranslation } from 'react-i18next'
import type { RaceDifficulty } from '../../lib/race/difficulty'

const LABEL: Record<RaceDifficulty, string> = { easy: 'raceMode.easy', normal: 'raceMode.normal', hard: 'raceMode.hard', pro: 'raceMode.pro' }
const PIPS: Record<RaceDifficulty, number> = { easy: 1, normal: 2, hard: 3, pro: 4 }

/** A race's difficulty as a small tag: four pips (filled up to the level) and its name */
export function DifficultyChip({ difficulty, testId = 'race-difficulty-chip' }: { difficulty: RaceDifficulty; testId?: string }) {
  const { t } = useTranslation()
  const name = t(LABEL[difficulty])
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-strong px-2 py-0.5 text-[12px] font-semibold leading-tight text-text-main" data-testid={testId} data-difficulty={difficulty} title={t('raceMode.difficultyIs', { name })}>
      <span className="flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i <= PIPS[difficulty] ? 'bg-course' : 'bg-text-muted/30'}`} />)}
      </span>
      <span className="sr-only">{t('raceMode.difficultyIs', { name })}</span>
      <span aria-hidden="true">{name}</span>
    </span>
  )
}
