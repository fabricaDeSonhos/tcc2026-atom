import { Icon } from '@iconify/react'
import { useQueries } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { displayMentionText } from 'cubs-components'

import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { useOptionalMention } from '@/hooks/useMention'
import { i18n } from '@/lib/i18n'
import { createPageNavigationState, normalizePageTitle } from '@/lib/pageNavigation'
import { databaseService } from '@/services/DatabaseService'
import { mentionIds } from '@/shared/mentions'

interface PageBreadcrumbsProps {
  ancestorIds: readonly string[]
  currentTitle?: string | null
}

export function PageBreadcrumbs({ ancestorIds, currentTitle }: PageBreadcrumbsProps) {
  const { user } = useAuth()
  const { slug: lang } = useLanguage()
  const mentions = useOptionalMention()
  const registerMentions = mentions?.register
  const ancestors = useQueries({
    queries: ancestorIds.map((id) => ({
      queryKey: ['page-breadcrumb-title', user?.id, id],
      queryFn: async () => (await databaseService.getPage(id)).title,
      enabled: !!user,
      retry: false,
    })),
    // Abrir uma página compartilhada não concede acesso aos seus antecessores.
    combine: (results) => results.flatMap((result, index) => result.isSuccess
      ? [{ id: ancestorIds[index], title: result.data }]
      : []),
  })

  useEffect(() => {
    registerMentions?.(ancestors.flatMap(({ title }) => title ? mentionIds(title) : []))
  }, [ancestors, registerMentions])

  if (!ancestors.length || currentTitle === undefined) return null

  const displayTitle = (title: string | null) =>
    normalizePageTitle(displayMentionText(title ?? '', mentions?.resolve, i18n('mentions.unavailable')))
      ?? i18n('pages.app.pagina.sem-titulo')
  const currentLabel = displayTitle(currentTitle)
  const separator = <Icon icon="lucide:chevron-right" className="size-3 shrink-0" aria-hidden="true" />

  return (
    <nav aria-label={i18n('pages.app.pagina.breadcrumb')} className="mb-3 text-sm text-foreground/70">
      <ol role="list" className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {ancestors.map(({ id, title }, index) => {
          const label = displayTitle(title)
          return (
            <li key={id} className="flex min-w-0 max-w-full items-center gap-2">
              {index > 0 && separator}
              <Link
                to="/$lang/page/$pageId"
                params={{ lang, pageId: id }}
                search={{}}
                state={createPageNavigationState(id, title)}
                title={label}
                className="min-w-0 max-w-64 truncate rounded-sm hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {label}
              </Link>
            </li>
          )
        })}
        <li className="flex min-w-0 max-w-full items-center gap-2">
          {separator}
          <span aria-current="page" title={currentLabel} className="min-w-0 max-w-64 truncate font-medium text-foreground">
            {currentLabel}
          </span>
        </li>
      </ol>
    </nav>
  )
}
