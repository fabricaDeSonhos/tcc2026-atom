import { Link } from '@tanstack/react-router'
import { Icon } from '@iconify/react'
import { cn } from 'cubs-components'

import { HelperText } from '@components/HelperText'
import { Typography } from '@components/Typography'
import { PageTitleSkeleton } from '@components/PageTitleSkeleton'
import { useLanguage } from '@/contexts/LanguageContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useSharedPages } from '@/hooks/useSharedPages'
import { i18n } from '@/lib/i18n'
import { createPageNavigationState, normalizePageTitle } from '@/lib/pageNavigation'
export function CollaboratingPage() {
  const { slug: lang } = useLanguage()
  const { workspaceId } = useWorkspace()
  const shared = useSharedPages({ workspaceId })
  const pages = shared.data ?? []

  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:w-3/4">
      <header className="flex items-center gap-2">
        <Typography variant="h1">{i18n('pages.app.colaborando.titulo')}</Typography>
        <HelperText
          content={i18n('pages.app.colaborando.descricao')}
          label={i18n('pages.app.colaborando.ajuda')}
        />
      </header>

      {!workspaceId ? (
        <p className="mt-5 text-sm">
          {i18n('pages.app.colaborando.sem-workspace')}{' '}
          <Link to="/$lang/workspaces" params={{ lang }} search={{ choose: true, tab: 'workspaces' }} className="text-primary-ink underline">
            {i18n('common.navigation.workspace-overview')}
          </Link>
        </p>
      ) : shared.isPending ? (
        <div role="status" className="mt-5 grid gap-2.5 sm:grid-cols-2">
          <span className="sr-only">{i18n('common.carregando')}</span>
          {[0, 1, 2].map((skeleton) => (
            <div
              key={skeleton} aria-hidden
              className="h-20 animate-pulse rounded-2xl border border-divider-contrast bg-glass"
            />
          ))}
        </div>
      ) : shared.isError || pages.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-3 px-4 py-10 text-center opacity-60">
          <Icon icon={shared.isError ? 'lucide:unplug' : 'lucide:users'} fontSize={22} />
          <span className="text-sm" role={shared.isError ? 'alert' : undefined}>
            {i18n(shared.isError ? 'pages.app.colaborando.erro' : 'pages.app.colaborando.vazio')}
          </span>
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 grid-cols-6">
          {pages.map((page) => (
            <li key={page.id}>
              <Link
                to="/$lang/page/$pageId"
                params={{ lang, pageId: page.id }}
                state={createPageNavigationState(page.id, page.title)}
                className={cn(
                  'flex h-48 flex-col gap-1.5 rounded-2xl border border-divider-contrast bg-glass p-3.5',
                  'shadow-lg shadow-dark-900/5 backdrop-blur-md transition-[background-color,box-shadow,transform] hover:-translate-y-0.5 hover:bg-active hover:shadow-xl',
                )}
              >
                <div className='flex-1 flex flex-col'>
                  <span className="flex items-center gap-2">
                    <Icon icon="lucide:table" fontSize={16} className="shrink-0 text-primary-ink" />
                    <Typography
                      variant="h3"
                      as="span"
                      className="text-md min-w-0 flex-1 whitespace-normal line-clamp-2"
                    >
                      {normalizePageTitle(page.title) ?? <PageTitleSkeleton />}
                    </Typography>
                  </span>
                  <Typography variant="caption" as="span" className="opacity-70">
                    {i18n('pages.app.colaborando.dono', {
                      owner: page.owner_name ?? page.owner_email,
                    })}
                  </Typography>
                </div>
                <Typography variant="caption" as="span" className="opacity-70">
                  Atualizado há 10 dias
                </Typography>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
