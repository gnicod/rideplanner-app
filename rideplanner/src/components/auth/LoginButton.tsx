import { accountsEnabled } from '../../lib/access'
import { LogIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/use-auth'

export function LoginButton() {
  const { t } = useTranslation()
  const { login } = useAuth()
  if (!accountsEnabled) return null
  const label = t('auth.login')

  return (
    <button
      onClick={login}
      className="w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-200 text-accent hover:bg-accent-soft cursor-pointer"
      title={label}
      aria-label={label}
    >
      <LogIn size={20} />
    </button>
  )
}
