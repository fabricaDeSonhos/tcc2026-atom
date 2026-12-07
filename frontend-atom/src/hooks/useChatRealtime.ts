import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSocket } from './useSocket'
import { notificationQueryRoot } from './useNotifications'
import { useAuth } from '@/contexts/AuthContext'

export const chatQueryRoot = ['chat'] as const
export const commentedBlocksQueryRoot = [...chatQueryRoot, 'commented-blocks'] as const

export function useChatRealtime() {
  const { user } = useAuth()
  const { socket } = useSocket(Boolean(user))
  const client = useQueryClient()
  useEffect(() => {
    if (!socket) return
    const refresh = () => {
      void client.invalidateQueries({ queryKey: chatQueryRoot })
      void client.invalidateQueries({ queryKey: notificationQueryRoot })
    }
    const update = ({ conversationId }: { conversationId: string }) => {
      void client.invalidateQueries({ queryKey: commentedBlocksQueryRoot })
      void client.invalidateQueries({ queryKey: chatQueryRoot, predicate: ({ queryKey }) =>
        queryKey[2] === 'list' || queryKey[2] === 'page-unread' || queryKey[3] === conversationId })
      void client.invalidateQueries({ queryKey: notificationQueryRoot })
    }
    socket.on('connect', refresh)
    socket.on('chat-changed', update)
    return () => {
      socket.off('connect', refresh)
      socket.off('chat-changed', update)
    }
  }, [client, socket])
}
