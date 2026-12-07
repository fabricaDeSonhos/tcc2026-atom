import { skipToken, useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/AuthContext'
import { workspaceToolbarService } from '@/services/WorkspaceToolbarService'

export function useWorkspaceToolbar(workspaceId: string | null) {
  const { user } = useAuth()
  const queryKey = ['workspace-toolbar', user?.id, workspaceId] as const
  const query = useQuery({
    queryKey,
    queryFn: user && workspaceId ? () => workspaceToolbarService.list(workspaceId) : skipToken,
    staleTime: 30_000,
  })
  return { ...query, queryKey }
}
