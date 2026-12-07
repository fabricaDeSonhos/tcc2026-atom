import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/AuthContext'
import { useOrganizationBranding } from '@/lib/organizationBranding'
import { workspaceQueryKey } from '@/lib/workspaceQueryKeys'
import { databaseService } from '@/services/DatabaseService'
import { workspaceService } from '@/services/WorkspaceService'
import { createFileRoute, notFound, Outlet } from '@tanstack/react-router'

import { AccessRouteProvider, isAccessScope } from '@/contexts/AccessRouteContext'

export const Route = createFileRoute('/$lang/_authenticated/access/$scope/$scopeId')({
  beforeLoad: ({ params }) => {
    if (!isAccessScope(params.scope)) throw notFound()
  },
  component: AccessRouteLayout,
})

function AccessRouteLayout() {
  const { scope, scopeId } = Route.useParams()
  const { user } = useAuth()
  const actor = user?.id ?? 'anonymous'
  const organization = useQuery({
    queryKey: ['organization', actor, scopeId],
    queryFn: () => workspaceService.getOrganization(scopeId),
    enabled: Boolean(user && scope === 'organization'),
  })
  const pageContext = useQuery({
    queryKey: ['page-workspace-context', actor, scopeId],
    queryFn: () => databaseService.getWorkspaceContext(scopeId),
    enabled: Boolean(user && scope === 'page'),
  })
  const workspaceId = scope === 'workspace' ? scopeId : pageContext.data?.workspaceId
  const workspace = useQuery({
    queryKey: workspaceQueryKey(actor, workspaceId ?? 'none'),
    queryFn: () => workspaceService.getWorkspace(workspaceId!),
    enabled: Boolean(user && workspaceId),
  })
  useOrganizationBranding(organization.data?.brandingTemplate?.preset ?? workspace.data?.organizationBrandingTemplate?.preset)
  if (!isAccessScope(scope)) return null
  return (
    <AccessRouteProvider value={{ scope, id: scopeId }}>
      <Outlet />
    </AccessRouteProvider>
  )
}
