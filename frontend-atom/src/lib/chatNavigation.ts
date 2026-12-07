import type { ChatTarget } from '@/services/ChatService'

const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/i

export function parseChatSearch(search: Record<string, unknown>): ChatTarget | undefined {
  return typeof search.chat === 'string' && ulid.test(search.chat) && typeof search.thread === 'string' && ulid.test(search.thread)
    ? { conversationId: search.chat, threadId: search.thread } : undefined
}

export function parseBlockSearch(block: unknown): string | undefined {
  return typeof block === 'string' && block.length > 0 && block.length <= 128 ? block : undefined
}
