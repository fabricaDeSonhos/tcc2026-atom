import { createContext, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/contexts/AuthContext'
import { commentedBlocksQueryRoot } from '@/hooks/useChatRealtime'
import { chatService } from '@/services/ChatService'

interface BlockComments {
  open: (blockId: string) => void
  commentedBlocks: ReadonlySet<string>
}

export const BlockCommentsContext = createContext<BlockComments | null>(null)

export function useBlockComments(pageId: string, enabled: boolean, open: BlockComments['open']) {
  const { user } = useAuth()
  const query = useQuery({
    queryKey: [...commentedBlocksQueryRoot, user?.id, pageId],
    queryFn: () => chatService.commentedBlocks(pageId),
    enabled: enabled && Boolean(user),
  })
  const blockIds = query.isSuccess ? query.data.blockIds : undefined
  return useMemo(() => ({ open, commentedBlocks: new Set(blockIds) }), [blockIds, open])
}
