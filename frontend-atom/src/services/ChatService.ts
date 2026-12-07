import { apiService } from './ApiService'

export type ChatTarget = { conversationId: string; threadId: string }
export type ChatPerson = { id: string; name: string }
export type ChatPage<T> = { items: T[]; nextCursor: number | null }
export type ChatConversation = {
  id: string; kind: 'direct' | 'page'; pageId: string | null; title: string
  threadId: string; lastActivityAt: string; unread: boolean
}
export type ChatMessage = {
  id: string; threadId: string; blockId: string | null; authorId: string; authorName: string
  body: string; position: number; createdAt: string
}
export type ChatNotificationPayload = ChatTarget & {
  pageId: string | null; blockId: string | null; messageId: string; position: number; authorName: string; preview: string
}

const base = (target: ChatTarget) => '/chat/conversations/' + target.conversationId + '/threads/' + target.threadId
export const chatService = {
  list: (workspaceId: string, cursor: number) =>
    apiService.get<ChatPage<ChatConversation>>('/chat/workspaces/' + workspaceId + '/conversations?cursor=' + cursor),
  members: (workspaceId: string, search: string, cursor: number) =>
    apiService.get<ChatPage<ChatPerson>>('/chat/workspaces/' + workspaceId + '/members?' + new URLSearchParams({ search, cursor: String(cursor) })),
  openDirect: (workspaceId: string, userId: string) =>
    apiService.post<ChatTarget>('/chat/workspaces/' + workspaceId + '/direct', { userId }),
  openPage: (pageId: string, blockId?: string) =>
    apiService.post<ChatTarget>('/chat/pages/' + pageId + '/conversation', { blockId }),
  pageUnread: (pageId: string) =>
    apiService.get<{ unreadCount: number }>('/chat/pages/' + pageId + '/unread'),
  commentedBlocks: (pageId: string) =>
    apiService.get<{ blockIds: string[] }>('/chat/pages/' + pageId + '/commented-blocks'),
  history: (target: ChatTarget, before: number | null) =>
    apiService.get<ChatPage<ChatMessage>>(base(target) + '/messages' + (before === null ? '' : '?before=' + before)),
  people: (target: ChatTarget) => apiService.get<ChatPerson[]>(base(target) + '/people'),
  send: (target: ChatTarget, body: string, clientMessageId: string) =>
    apiService.post<{ id: string }>(base(target) + '/messages', { body, clientMessageId }),
  read: (target: ChatTarget, position: number) => apiService.put<void>(base(target) + '/read', { position }),
}
