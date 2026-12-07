import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/contexts/AuthContext'
import { scheduleQueryKey } from '@/hooks/useSchedule'
import { notificationService, type NotificationCategory } from '@/services/NotificationService'
import { scheduleService } from '@/services/ScheduleService'
import { chatService } from '@/services/ChatService'
import type { NotificationDto } from '@/services/NotificationService'

const REFRESH_INTERVAL = 30_000

export const notificationQueryRoot = ['notifications'] as const
const notificationQueryKey = (userId: string, workspaceId: string | null) =>
  [...notificationQueryRoot, userId, workspaceId] as const

export function useNotificationCounts(workspaceId: string | null) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...notificationQueryKey(user?.id ?? '', workspaceId), 'counts'],
    queryFn: () => notificationService.counts(workspaceId!),
    enabled: Boolean(user && workspaceId),
    refetchInterval: REFRESH_INTERVAL,
  })
}

export function useNotifications(workspaceId: string | null, category: NotificationCategory) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const key = notificationQueryKey(user?.id ?? '', workspaceId)
  const refresh = () => queryClient.invalidateQueries({ queryKey: key })

  const query = useInfiniteQuery({
    queryKey: [...key, category],
    queryFn: ({ pageParam }) => notificationService.list(workspaceId!, category, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: Boolean(user && workspaceId),
    refetchInterval: REFRESH_INTERVAL,
  })

  const markRead = useMutation({
    mutationFn: (item: NotificationDto) => item.type === 'chat_message'
      ? chatService.read(item.payload, item.payload.position)
      : notificationService.markRead(workspaceId!, item.id),
    onSettled: refresh,
  })
  const decide = useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: 'accepted' | 'declined' }) =>
      scheduleService.decidePinRequest(workspaceId!, requestId, decision),
    onSuccess: async (result) => {
      const refreshAgenda = result.pinnedPage && user && workspaceId
        ? queryClient.invalidateQueries({ queryKey: scheduleQueryKey(user.id, workspaceId) })
        : undefined
      await Promise.all([refresh(), refreshAgenda])
    },
    onError: refresh,
  })

  return {
    query,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    markRead,
    decide,
  }
}
