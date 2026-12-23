import { useTranslation } from 'react-i18next'
import type { StravaJob } from '../../lib/indoor/strava'

const KEY = {
  sending: 'indoor.stravaUploading',
  processing: 'indoor.stravaProcessing',
  done: 'indoor.stravaDone',
  duplicate: 'indoor.stravaDuplicate',
  failed: 'indoor.stravaFailed',
  unknown: 'indoor.stravaUnknown',
}

export function StravaStateLine({ job }: { job: StravaJob }) {
  const { t } = useTranslation()
  if (job.phase === 'ready') return null
  return <p role={job.phase === 'failed' || job.phase === 'unknown' ? 'alert' : 'status'} data-testid="indoor-strava-state">
    {t(KEY[job.phase])}{' '}
    {job.phase === 'done' && job.activityId &&
      <a className="inline-flex min-h-11 items-center font-semibold text-orange-400 underline underline-offset-4"
        href={'https://www.strava.com/activities/' + job.activityId} target="_blank" rel="noopener noreferrer">{t('indoor.stravaView')}</a>}
  </p>
}
