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
      className="w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-200 text-accent-foreground bg-accent hover:bg-accent-hover cursor-pointer"
      title={label}
      aria-label={label}
    >
      <LogIn size={20} />
    </button>
  )
}
