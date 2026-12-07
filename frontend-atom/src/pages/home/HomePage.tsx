import { Icon } from '@iconify/react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Trans } from 'react-i18next'

import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { i18n } from '@/lib/i18n'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ring'
const BUTTON = `flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-base font-semibold transition-colors ${FOCUS}`
const PRIMARY = `${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`
const SECONDARY = `${BUTTON} border border-divider-contrast bg-contrast text-foreground hover:bg-active`

const FEATURES = [
  { icon: 'lucide:layout-grid', key: 'paginas' },
  { icon: 'lucide:calendar-days', key: 'agenda' },
  { icon: 'lucide:users', key: 'colaboracao' },
] as const

/** Landing mobile-first: uma coluna no celular, texto e ações lado a lado a partir de `md`. */
export function HomePage() {
  const { slug: lang } = useLanguage()
  const navigate = useNavigate()
  const { user } = useAuth()
  const appName = i18n('common.app-name')

  const createOrganization = () => user
    ? navigate({ to: '/$lang/organizations/new', params: { lang } })
    : navigate({ to: '/$lang/sign-up', params: { lang }, search: { returnTo: `/${lang}/organizations/new` } })

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:px-8">
        <Link to="/$lang" params={{ lang }} className={`flex items-center gap-2 rounded-lg text-lg font-bold ${FOCUS}`}>
          <img src="/cubs.png" alt="" className="size-8" />
          {appName}
        </Link>
        {user
          ? <Link to="/$lang/workspaces" params={{ lang }} search={{ choose: false, tab: 'workspaces' }}
              className={`rounded-full px-4 py-2 text-sm font-semibold text-primary-ink hover:bg-active ${FOCUS}`}>
              {i18n('pages.home.abrir-app', { appName })}
            </Link>
          : <Link to="/$lang/sign-in" params={{ lang }}
              className={`rounded-full px-4 py-2 text-sm font-semibold text-primary-ink hover:bg-active ${FOCUS}`}>
              {i18n('pages.home.entrar')}
            </Link>}
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-12 px-5 py-8 sm:px-8 md:py-16">
        <section className="flex flex-col gap-10 md:flex-row md:items-center md:justify-between md:gap-16">
          <div className="flex flex-col gap-5 md:max-w-xl">
            <img src="/cubs.png" alt={i18n('pages.home.logo-alt', { appName })} className="size-20 sm:size-24" />
            <h1 className="text-4xl font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              <Trans
                i18nKey="pages.home.bem-vindo-ao-cubs"
                values={{ appName }}
                components={{ green: <span className="text-primary-ink" /> }}
              />
            </h1>
            <p className="max-w-md text-lg text-pretty text-foreground/75 sm:text-xl">
              {i18n('pages.home.descricao')}
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 md:max-w-xs">
            {user
              ? <Link to="/$lang/workspaces" params={{ lang }} search={{ choose: false, tab: 'workspaces' }} className={PRIMARY}>
                  {i18n('pages.home.abrir-app', { appName })}
                  <Icon icon="lucide:arrow-right" className="size-5" aria-hidden />
                </Link>
              : <>
                  <Link to="/$lang/sign-up" params={{ lang }} className={PRIMARY}>{i18n('pages.home.criar-conta')}</Link>
                  <Link to="/$lang/sign-in" params={{ lang }} className={SECONDARY}>{i18n('pages.home.entrar-conta')}</Link>
                </>}
            <div className="flex items-center gap-3 text-sm text-foreground/60" aria-hidden>
              <span className="h-px flex-1 bg-divider" />
              {i18n('pages.home.ou')}
              <span className="h-px flex-1 bg-divider" />
            </div>
            <button type="button" onClick={() => void createOrganization()} className={SECONDARY}>
              <Icon icon="lucide:building-2" className="size-5" aria-hidden />
              {i18n('organization.create')}
            </button>
          </div>
        </section>

        <ul className="grid gap-3 sm:grid-cols-3">
          {FEATURES.map(({ icon, key }) => (
            <li key={key} className="flex gap-3 rounded-2xl border border-divider bg-contrast p-4 sm:flex-col">
              <Icon icon={icon} className="size-6 shrink-0 text-primary-ink" aria-hidden />
              <div className="flex flex-col gap-1">
                <h2 className="font-semibold">{i18n(`pages.home.recursos.${key}.titulo`)}</h2>
                <p className="text-sm text-pretty text-foreground/75">{i18n(`pages.home.recursos.${key}.texto`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm text-foreground/60 sm:px-8">
        {appName}
      </footer>
    </div>
  )
}
