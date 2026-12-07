import { createFileRoute, redirect, useLocation } from '@tanstack/react-router'
import { useEffect } from 'react'

import { currentWorkspaceSession } from '@/lib/currentWorkspaceSession'
import { readPageNavigationTitle } from '@/lib/pageNavigation'
import { findPageWorkspace } from '@/lib/pageWorkspace'
import { Page } from '@/pages/app/Page'
import { parseBlockSearch, parseChatSearch } from '@/lib/chatNavigation'
import { databaseService } from '@/services/DatabaseService'
import { workspaceService } from '@/services/WorkspaceService'

export const Route = createFileRoute('/$lang/_authenticated/_app/page/$pageId')({
  validateSearch: (search: Record<string, unknown>) => search,
  beforeLoad: ({ location, params }) => {
    const search = location.search as Record<string, unknown>
    if (Object.prototype.hasOwnProperty.call(search, 'workspace')) {
      const { workspace: _workspace, ...canonicalSearch } = search
      throw redirect({
        to: '/$lang/page/$pageId',
        params: { lang: params.lang, pageId: params.pageId },
        search: canonicalSearch,
        replace: true,
      })
    }
  },
  // A identidade da página determina a workspace. Trocar a view ou o filtro
  // atualiza apenas a query string e reaproveita os dados do loader.
  staleTime: 0,
  loader: async ({ params }) => {

    // A página é a autoridade para o contexto da workspace. Não basta confiar
    // na sessão existente: a mesma aba pode navegar de uma workspace para
    // outra por um deep-link. Revalidar a cadeia a cada troca de página evita
    // que o shell permaneça exibindo a workspace anterior.
    const [workspaces, breadcrumbs] = await Promise.all([
      workspaceService.listMine(),
      databaseService.getBreadcrumb(params.pageId),
    ])
    let workspace = findPageWorkspace(workspaces, params.pageId, breadcrumbs)
    if (!workspace && workspaces.length) {
      // A shared branch can start at another member's root in the same workspace.
      const resolved = await databaseService.getWorkspaceContext(params.pageId).catch(() => null)
      workspace = workspaces.find(item => item.id === resolved?.workspaceId)
    }
    return { ancestorIds: breadcrumbs.map((crumb) => crumb.parent_id), pageBrandingWorkspaceId: workspace?.id ?? null }
  },
  component: PageRoute,
})

function PageRoute() {
  const { pageId } = Route.useParams()
  const { ancestorIds, pageBrandingWorkspaceId } = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  useEffect(() => {
    if (pageBrandingWorkspaceId) currentWorkspaceSession.set(user.id, pageBrandingWorkspaceId)
  }, [pageId, user.id, pageBrandingWorkspaceId])
  const search = Route.useSearch()
  const chat = parseChatSearch(search)
  const initialTitle = useLocation({
    select: (location) => readPageNavigationTitle(location.state, pageId),
  })
  const openDatabaseViewKey = useLocation({
    select: location => location.state.openDatabaseView ? location.state.__TSR_key : undefined,
  })

  return <Page key={pageId} pageId={pageId} pageWorkspaceId={pageBrandingWorkspaceId} initialTitle={initialTitle} ancestorIds={ancestorIds}
    openDatabaseViewKey={openDatabaseViewKey}
    toolbarFormId={typeof search.toolbarForm === 'string' ? search.toolbarForm : undefined}
    chatLink={chat ? { ...chat, blockId: parseBlockSearch(search.block) } : undefined} />
}
