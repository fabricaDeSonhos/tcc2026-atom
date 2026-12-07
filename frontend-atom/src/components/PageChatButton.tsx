import { useQuery } from '@tanstack/react-query'

import { PageHeaderIconButton } from '@components/PageHeaderIconButton'
import { useAuth } from '@/contexts/AuthContext'
import { chatQueryRoot } from '@/hooks/useChatRealtime'
import { i18n } from '@/lib/i18n'
import { chatService } from '@/services/ChatService'

export function PageChatButton({ pageId, onClick }: { pageId: string; onClick: () => void }) {
  const { user } = useAuth()
  const unread = useQuery({
    queryKey: [...chatQueryRoot, user?.id, 'page-unread', pageId],
    queryFn: () => chatService.pageUnread(pageId),
    enabled: Boolean(user),
    retry: false,
  })
  const count = unread.isSuccess ? unread.data.unreadCount : 0
  const title = i18n('pages.app.chat.page-chat')
  const label = count ? i18n('pages.app.chat.page-chat-unread', { title, count }) : title

  return <PageHeaderIconButton icon="lucide:message-circle" aria-label={label} title={label} onClick={onClick}>
    {count > 0 && <span aria-hidden="true"
      className="pointer-events-none absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-0.5 text-[10px] leading-none font-semibold text-on-primary ring-2 ring-background">
      {count > 99 ? '99+' : count}
    </span>}
  </PageHeaderIconButton>
}
