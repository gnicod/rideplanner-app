import { useCallback, useEffect, useState } from 'react'
import { Info, LogOut, MonitorPlay, Moon, MoreHorizontal, Sparkles, Sun, User, Users } from 'lucide-react'
import { enterPresent } from '../../hooks/use-present-mode'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/use-auth'
import { useWhatsNew } from '../../hooks/use-whats-new'
import { useTeamMode } from '../../hooks/use-team-mode'
import { useAppMode } from '../../store/app-mode-store'
import type { Theme } from '../../hooks/use-theme'
import { WhatsNewDialog } from '../dialogs/WhatsNewDialog'
import { aboutPath } from '../../lib/about-path'
import { InstallApp } from '../ui/InstallApp'

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
]

interface UserMenuProps {
  // The theme hook stays in the always-mounted Toolbar: it applies the theme on load
  theme: Theme
  onToggleTheme: () => void
}

/**
 * Account and app settings behind one rail button: the avatar when logged in, a small
 * "more" button under Log in when logged out. Holds language, theme and What's new, so
 * the rail only carries panel icons. The What's new dot mirrors onto the trigger.
 */
export function UserMenu({ theme, onToggleTheme }: UserMenuProps) {
  const { t, i18n } = useTranslation()
  const { isAuthenticated, user, logout } = useAuth()
  const { hasUnread, markSeen } = useWhatsNew()
  const teamMode = useTeamMode()
  const setMode = useAppMode((s) => s.setMode)
  const [isOpen, setIsOpen] = useState(false)
  const [showWhatsNew, setShowWhatsNew] = useState(false)

  const close = useCallback(() => setIsOpen(false), [])
  const closeWhatsNew = useCallback(() => setShowWhatsNew(false), [])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, close])

  const loggedIn = isAuthenticated && !!user
  const triggerLabel = loggedIn ? (user?.name || user?.email || t('toolbar.account')) : t('toolbar.settings')
  const currentLang = LANGUAGES.find((l) => i18n.language.startsWith(l.code))?.code ?? 'en'

  const openWhatsNew = () => {
    markSeen()
    setShowWhatsNew(true)
    close()
  }

  const dot = hasUnread && (
    <span data-testid="unread-dot" className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-bg-card" />
  )

  return (
    <div className="relative">
      <button
        className={`relative flex items-center justify-center rounded-xl transition-all duration-200 text-text-muted hover:text-text-main hover:bg-bg-main cursor-pointer ${
          loggedIn ? 'w-12 h-12' : 'w-12 h-11'
        } ${isOpen ? 'bg-bg-main text-text-main' : ''}`}
        onClick={() => setIsOpen((v) => !v)}
        title={triggerLabel}
        aria-label={hasUnread ? `${triggerLabel} (${t('whatsNew.unread')})` : triggerLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {loggedIn ? (
          user?.picture ? (
            <img src={user.picture} alt="" className="w-8 h-8 rounded-lg" />
          ) : (
            <User size={20} />
          )
        ) : (
          <MoreHorizontal size={20} />
        )}
        {dot}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} />
          <div
            role="menu"
            className="absolute bottom-0 left-16 mb-2 bg-bg-card border border-border rounded-xl shadow-2xl z-50 w-[232px] max-h-[calc(100dvh-3rem)] overflow-y-auto"
          >
            {loggedIn && (
              <div className="p-3 border-b border-border">
                <p className="text-sm font-medium text-text-main truncate">{user?.name}</p>
                <p className="text-xs text-text-muted truncate">{user?.email}</p>
              </div>
            )}

            <div className="p-3 border-b border-border">
              <p className="text-label font-medium text-text-muted mb-2">{t('toolbar.language')}</p>
              <div className="grid grid-cols-3 gap-1" role="group" aria-label={t('toolbar.language')}>
                {LANGUAGES.map((lang) => {
                  const active = currentLang === lang.code
                  return (
                    <button
                      key={lang.code}
                      role="menuitemradio"
                      aria-checked={active}
                      title={lang.label}
                      onClick={() => i18n.changeLanguage(lang.code)}
                      className={`min-h-11 sm:min-h-9 rounded-lg text-[12px] font-semibold uppercase transition-colors ${
                        active ? 'bg-accent text-accent-foreground' : 'text-text-muted hover:text-text-main hover:bg-bg-main'
                      }`}
                    >
                      {lang.code}
                    </button>
                  )
                })}
              </div>
            </div>

            <button
              role="menuitemcheckbox"
              aria-checked={theme === 'dark'}
              onClick={onToggleTheme}
              className="w-full min-h-11 px-3 flex items-center gap-2.5 text-sm text-text-main hover:bg-bg-main transition-colors"
            >
              {theme === 'dark' ? <Moon size={16} className="text-text-muted" /> : <Sun size={16} className="text-text-muted" />}
              <span className="flex-1 text-left">{t('toolbar.theme')}</span>
              <span
                className={`relative w-8 h-[18px] rounded-full transition-colors ${theme === 'dark' ? 'bg-accent' : 'bg-border'}`}
                aria-hidden
              >
                <span className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-paper shadow transition-all ${theme === 'dark' ? 'left-4' : 'left-0.5'}`} />
              </span>
            </button>

            {/* Team mode: the roadbook team name, Present mode and the /team race-week page */}
            <button
              role="menuitemcheckbox"
              aria-checked={teamMode}
              data-testid="team-mode-toggle"
              onClick={() => setMode(teamMode ? 'solo' : 'team')}
              className="w-full min-h-11 px-3 flex items-center gap-2.5 text-sm text-text-main hover:bg-bg-main transition-colors"
            >
              <Users size={16} className="text-text-muted" />
              <span className="flex-1 text-left">{t('toolbar.teamTools')}</span>
              <span
                className={`relative w-8 h-[18px] rounded-full transition-colors ${teamMode ? 'bg-accent' : 'bg-border'}`}
                aria-hidden
              >
                <span className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-paper shadow transition-all ${teamMode ? 'left-4' : 'left-0.5'}`} />
              </span>
            </button>

            {/* Team meetings on a projector (desktop: it frames the docked ride card) */}
            {teamMode && (
              <button
                role="menuitem"
                data-testid="present-menuitem"
                onClick={() => { close(); enterPresent() }}
                className="w-full min-h-11 px-3 hidden sm:flex items-center gap-2.5 text-sm text-text-main hover:bg-bg-main transition-colors"
              >
                <MonitorPlay size={16} className="text-text-muted" />
                <span className="flex-1 text-left">{t('present.menu')}</span>
                <kbd className="min-w-6 h-6 px-1.5 inline-flex items-center justify-center rounded-md border border-border bg-bg-sunken font-sans text-[11px] font-semibold text-text-muted" aria-hidden="true">P</kbd>
              </button>
            )}

            <button
              role="menuitem"
              onClick={openWhatsNew}
              className="w-full min-h-11 px-3 flex items-center gap-2.5 text-sm text-text-main hover:bg-bg-main transition-colors"
            >
              <Sparkles size={16} className="text-text-muted" />
              <span className="flex-1 text-left">{t('whatsNew.title')}</span>
              {hasUnread && <span className="w-2 h-2 rounded-full bg-accent" aria-label={t('whatsNew.unread')} />}
            </button>

            <InstallApp placement="planner" />

            {/* The static page that explains the app (about/), in the menu's language */}
            <a
              role="menuitem"
              href={aboutPath(i18n.language)}
              data-testid="about-menuitem"
              className="w-full min-h-11 px-3 flex items-center gap-2.5 text-sm text-text-main hover:bg-bg-main transition-colors"
            >
              <Info size={16} className="text-text-muted" />
              <span className="flex-1 text-left">{t('toolbar.about')}</span>
            </a>

            {loggedIn && (
              <button
                role="menuitem"
                onClick={() => {
                  logout()
                  close()
                }}
                className="w-full min-h-11 px-3 text-left text-sm text-danger hover:bg-danger/10 flex items-center gap-2.5 transition-colors border-t border-border"
              >
                <LogOut size={16} />
                {t('toolbar.logout')}
              </button>
            )}
          </div>
        </>
      )}

      {showWhatsNew && <WhatsNewDialog onClose={closeWhatsNew} />}
    </div>
  )
}
