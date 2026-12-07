import { createFileRoute } from '@tanstack/react-router'
import { parseChatSearch } from '@/lib/chatNavigation'
import { ChatPage } from '@/pages/app/chat/ChatPage'

export const Route = createFileRoute('/$lang/_authenticated/_app/my-chat')({
  validateSearch: (search: Record<string, unknown>) => {
    const target = parseChatSearch(search)
    return target && typeof search.workspaceId === 'string'
      ? { chat: target.conversationId, thread: target.threadId, workspaceId: search.workspaceId }
      : {}
  },
  component: ChatRoute,
})

function ChatRoute() {
  const search = Route.useSearch()
  const target = parseChatSearch(search)
  return <ChatPage initialTarget={target && search.workspaceId ? { ...target, workspaceId: search.workspaceId } : undefined} />
}
