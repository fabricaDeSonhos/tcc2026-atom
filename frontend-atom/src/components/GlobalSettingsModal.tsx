import { Icon } from '@iconify/react'
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button, cn, SOFT_SELECTION_CLASSES, Switch } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'

import { Avatar } from '@components/Avatar'
import { Typography } from '@components/Typography'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/hooks/useTheme'
import { i18n } from '@/lib/i18n'
import { assignUserVisualIdentities } from '@/lib/userVisualIdentity'
import { useMediaQuery } from '@/shared/cubs-components/lib/useMediaQuery'
import type { UserIdentity } from '@/types/user'

export type GlobalSettingsFragment = '#profile' | '#settings'

export interface GlobalSettingsContentProps {
  initialFragment: GlobalSettingsFragment
  onSignOut: () => void
}

const SECTIONS = [
  { fragment: '#profile', label: 'profile', icon: 'lucide:user-round' },
  { fragment: '#settings', label: 'settings', icon: 'lucide:settings' },
] as const

const SETTINGS_KEYS = 'pages.app.global-settings.'
const MAX_NAME_LENGTH = 120

interface ProfilePanelProps {
  user: UserIdentity
  onSave: (name: string) => Promise<UserIdentity>
  onSignOut: () => void
}

function ProfilePanel({ user, onSave, onSignOut }: ProfilePanelProps) {
  const [name, setName] = useState(user.name ?? '')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const emailHelpId = useId()
  const [visual] = assignUserVisualIdentities([user])
  const cleanName = name.trim().replace(/\s+/g, ' ')
  const canSave = cleanName.length > 0 && cleanName.length <= MAX_NAME_LENGTH && cleanName !== user.name
  const saving = status === 'saving'

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || saving) return

    setStatus('saving')
    try {
      const updated = await onSave(cleanName)
      setName(updated.name ?? '')
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  return (
    <>
      <Avatar slug={visual.slug} color={visual.color} label={user.name || user.email}
        className="mt-6 size-24 text-3xl ring-0 sm:size-28 sm:text-4xl" />

      <form onSubmit={(event) => void save(event)} className="mt-6 grid gap-4">
        <TextInput
          label={i18n(SETTINGS_KEYS + 'name')}
          autoComplete="name"
          required
          maxLength={MAX_NAME_LENGTH}
          disabled={saving}
          value={name}
          inputClassName="h-12 px-3 text-lg font-semibold"
          onChange={(event) => {
            setName(event.target.value)
            setStatus('idle')
          }}
        />
        <div>
          <TextInput
            label={i18n(SETTINGS_KEYS + 'email')}
            type="email"
            disabled
            aria-describedby={emailHelpId}
            value={user.email}
            surface="contrast"
            inputClassName="h-10 cursor-not-allowed text-foreground/70"
            endAdornment={<Icon icon="lucide:lock-keyhole" aria-hidden="true" className="size-4 opacity-65" />}
          />
          <Typography as="p" variant="caption" id={emailHelpId} className="mt-1.5">
            {i18n(SETTINGS_KEYS + 'email-help')}
          </Typography>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="submit" disabled={!canSave || saving}>
            {i18n(SETTINGS_KEYS + (saving ? 'saving' : 'save'))}
          </Button>
          {status === 'saved' && <span role="status" className="text-sm">{i18n(SETTINGS_KEYS + 'saved')}</span>}
          {status === 'error' && <span role="alert" className="text-sm text-p-red">{i18n(SETTINGS_KEYS + 'save-error')}</span>}
        </div>
      </form>

      <div className="mt-6 border-t border-divider pt-4">
        <Button variant="text" color="red" onClick={onSignOut}>
          <Icon icon="lucide:log-out" aria-hidden="true" className="size-4" />
          {i18n(SETTINGS_KEYS + 'sign-out')}
        </Button>
      </div>
    </>
  )
}

function PreferencesPanel() {
  const { theme, toggleTheme } = useTheme()
  const helpId = useId()

  return (
    <div className="mt-6 rounded-xl border border-divider p-4">
      <Typography variant="body" as="h3" className="flex items-center gap-2 font-semibold">
        <Icon icon="lucide:moon" aria-hidden="true" className="size-4" />
        {i18n(SETTINGS_KEYS + 'appearance')}
      </Typography>
      <div className="mt-4 flex items-start justify-between gap-3 border-t border-divider pt-4">
        <div className="min-w-0">
          <Typography variant="body" className="font-medium">{i18n('common.modo-escuro')}</Typography>
          <Typography as="p" variant="caption" id={helpId} className="mt-1">
            {i18n(SETTINGS_KEYS + 'theme-help')}
          </Typography>
        </div>
        <Switch
          aria-label={i18n('common.modo-escuro')}
          aria-describedby={helpId}
          checked={theme === 'dark'}
          onCheckedChange={toggleTheme}
        />
      </div>
    </div>
  )
}

/**
 * O gatilho do menu escolhe qual seção a modal abre primeiro.
 */
export function GlobalSettingsContent({ initialFragment, onSignOut }: GlobalSettingsContentProps) {
  const [fragment, setFragment] = useState(initialFragment)
  const { user, updateProfileName } = useAuth()
  const id = useId()
  const desktop = useMediaQuery('(min-width: 40rem)')

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const arrowKeys = desktop ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
    let targetIndex: number
    if (event.key === 'Home') targetIndex = 0
    else if (event.key === 'End') targetIndex = SECTIONS.length - 1
    else if (arrowKeys.includes(event.key)) targetIndex = 1 - index
    else return

    event.preventDefault()
    const target = SECTIONS[targetIndex]
    setFragment(target.fragment)
    document.getElementById(`${id}-tab-${target.label}`)?.focus()
  }

  return (
    <div className="grid min-h-96 grid-rows-[auto_1fr] sm:grid-cols-[11rem_minmax(0,1fr)] sm:grid-rows-1">
      <nav
        role="tablist"
        aria-label={i18n(SETTINGS_KEYS + 'navigation')}
        aria-orientation={desktop ? 'vertical' : 'horizontal'}
        className="flex flex-wrap gap-1 border-b border-divider px-3 pb-3 sm:flex-col sm:border-r sm:border-b-0 sm:py-3"
      >
        {SECTIONS.map((section, index) => {
          const selected = section.fragment === fragment

          return (
            <Button
              key={section.fragment}
              id={`${id}-tab-${section.label}`}
              role="tab"
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
              aria-controls={`${id}-panel-${section.label}`}
              variant="text"
              color="from-theme"
              className={cn(
                'justify-start gap-2 px-2 py-2 text-xs font-medium sm:w-full sm:text-sm',
                selected && SOFT_SELECTION_CLASSES,
              )}
              onClick={() => setFragment(section.fragment)}
              onKeyDown={(event) => moveTab(event, index)}
            >
              <Icon icon={section.icon} aria-hidden="true" className="size-4 shrink-0" />
              {i18n(SETTINGS_KEYS + section.label)}
            </Button>
          )
        })}
      </nav>

      {SECTIONS.map((section) => (
        <section
          key={section.fragment}
          id={`${id}-panel-${section.label}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${section.label}`}
          hidden={fragment !== section.fragment}
          className="min-w-0 px-4 pt-4 pb-5 sm:px-7 sm:pb-7"
        >
          <Typography variant="h2">{i18n(SETTINGS_KEYS + section.label)}</Typography>
          {section.fragment === '#settings'
            ? <PreferencesPanel />
            : user && <ProfilePanel key={user.id} user={user} onSave={updateProfileName} onSignOut={onSignOut} />}
        </section>
      ))}
    </div>
  )
}
