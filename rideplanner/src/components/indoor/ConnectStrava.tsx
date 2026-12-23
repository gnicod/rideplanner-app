import { useTranslation } from 'react-i18next'
import connect from './btn_strava_connect_with_orange.svg'

// Unmodified 1x asset, https://developers.strava.com/guidelines/
export function ConnectStrava({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  return <button type="button" disabled={disabled} onClick={onClick}
    className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
    <img src={connect} alt={t('indoor.stravaConnect')} width={237} height={48} />
  </button>
}
