import { skipToken, useQuery } from '@tanstack/react-query'

import { useAuth } from '@/contexts/AuthContext'
import { sharedPagesService } from '@/services/SharedPagesService'

// O escopo global é explícito. null representa a ausência de workspace ativa.
export function useSharedPages(scope: { workspaceId: string | null } | 'global') {
  const { user } = useAuth()
  const workspaceId = scope === 'global' ? null : scope.workspaceId
  const queryKey = scope === 'global'
    ? ['shared-pages', user?.id, 'global']
    : ['shared-pages', user?.id, 'workspace', workspaceId]

  return useQuery({
    queryKey,
    queryFn: scope === 'global'
      ? () => sharedPagesService.listShared()
      : workspaceId
        ? () => sharedPagesService.listSharedInWorkspace(workspaceId)
        : skipToken,
    enabled: Boolean(user),
  })
}
