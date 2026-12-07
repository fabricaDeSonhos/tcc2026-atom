import { Icon } from '@iconify/react'
import { Link } from '@tanstack/react-router'

import { useLanguage } from '@/contexts/LanguageContext'
import { useSharedPages } from '@/hooks/useSharedPages'
import { i18n } from '@/lib/i18n'
import { createPageNavigationState, normalizePageTitle } from '@/lib/pageNavigation'

export function SharedWithMeSection() {
  const { slug: lang } = useLanguage()
  const shared = useSharedPages('global')
  const pages = shared.data ?? []

  return (
    <section aria-labelledby="shared-with-me-heading" className="shrink-0">
      <h2 id="shared-with-me-heading" className="mb-2 flex items-center gap-2 px-2 py-2 text-sm font-semibold">
        <Icon aria-hidden icon="lucide:users" className="size-4 text-primary-ink" />
        {i18n('pages.app.colaborando.compartilhadas')}
      </h2>
      {shared.isPending ? (
        <p role="status" className="px-2 py-3 text-xs text-foreground/55">{i18n('common.carregando')}</p>
      ) : shared.isError ? (
        <div className="px-2 py-3 text-xs">
          <p role="alert" className="text-p-red">{i18n('pages.app.colaborando.erro')}</p>
          <button type="button" onClick={() => void shared.refetch()} disabled={shared.isFetching} className="mt-2 text-primary-ink underline">
            {i18n('route-error.retry')}
          </button>
        </div>
      ) : pages.length === 0 ? (
        <p className="px-2 py-3 text-xs text-foreground/55">{i18n('pages.app.colaborando.vazio-global')}</p>
      ) : (
        <ul className="max-h-56 space-y-0.5 overflow-y-auto overscroll-contain">
          {pages.map((page) => (
            <li key={page.id}>
              <Link
                to="/$lang/page/$pageId"
                params={{ lang, pageId: page.id }}
                search={{}}
                state={createPageNavigationState(page.id, page.title)}
                className="flex min-w-0 items-center gap-2.5 rounded-lg px-2 py-2.5 hover:bg-active focus-visible:bg-active"
              >
                <Icon aria-hidden icon="lucide:file-text" className="size-4 shrink-0 text-foreground/50" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {normalizePageTitle(page.title) ?? i18n('pages.app.pagina.sem-titulo')}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-foreground/55">
                    {i18n('pages.app.colaborando.dono', { owner: page.owner_name ?? page.owner_email })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
