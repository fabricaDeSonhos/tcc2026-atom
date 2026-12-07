import { Icon } from '@iconify/react'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { useLanguage } from '@/contexts/LanguageContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useNotifications } from '@/hooks/useNotifications'
import { i18n } from '@/lib/i18n'
import { createPageNavigationState } from '@/lib/pageNavigation'
import type { NotificationCategory, NotificationDto } from '@/services/NotificationService'
import { Button, cn } from '@/shared/cubs-components'
import { ConversationLayout, ConversationListItem, type ConversationPresentation } from '../chat/ConversationLayout'

type NotificationPresentation = ConversationPresentation & { preview: string; destination: 'page' | 'chat' }

function renderNotification(item: NotificationDto): NotificationPresentation {
  switch (item.type) {
    case 'schedule_pin_request':
      return {
        destination: 'page',
        icon: 'lucide:pin',
        title: i18n('pages.app.notifications.pin-request-title'),
        preview: i18n('pages.app.notifications.pin-request-description', {
          requester: item.payload.requesterName, page: item.payload.pageTitle,
        }),
      }
    case 'schedule_event_reminder':
      return {
        destination: 'page',
        icon: 'lucide:calendar-clock',
        title: i18n('pages.app.notifications.reminder-title'),
        preview: i18n('pages.app.notifications.reminder-description', { page: item.payload.pageTitle }),
      }
    case 'flow_alert':
      return { destination: 'page', icon: 'lucide:workflow', title: item.payload.title, preview: item.payload.message }
    case 'chat_message':
    case 'chat_mention':
      return {
        destination: 'chat',
        icon: item.type === 'chat_mention' ? 'lucide:at-sign' : 'lucide:message-circle',
        title: item.type === 'chat_mention'
          ? i18n('pages.app.chat.mentioned', { name: item.payload.authorName })
          : item.payload.blockId ? i18n('pages.app.chat.commented', { name: item.payload.authorName }) : item.payload.authorName,
        preview: item.payload.preview,
      }
  }
}

export function NotificationPage({ category }: { category: NotificationCategory }) {
  const { workspaceId } = useWorkspace()
  return <NotificationWorkspace key={category + ':' + workspaceId} workspaceId={workspaceId} category={category} />
}

function NotificationWorkspace({ workspaceId, category }: { workspaceId: string | null; category: NotificationCategory }) {
  const { locale, slug } = useLanguage()
  const navigate = useNavigate()
  const { query, items, markRead, decide } = useNotifications(workspaceId, category)
  const [selectedId, setSelectedId] = useState<string>()
  const selected = query.isError ? undefined : items.find(item => item.id === selectedId)
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })

  function openPage(item: NotificationDto) {
    if (item.type === 'chat_message' || item.type === 'chat_mention') {
      const { conversationId, threadId, pageId, blockId } = item.payload
      const search = { chat: conversationId, thread: threadId }
      if (pageId) {
        void navigate({ to: '/$lang/page/$pageId', params: { lang: slug, pageId }, search: { ...search, block: blockId ?? undefined } })
      } else {
        void navigate({ to: '/$lang/my-chat', params: { lang: slug }, search: { ...search, workspaceId: item.workspaceId } })
      }
      return
    }
    const { pageId, pageTitle } = item.payload
    void navigate({
      to: '/$lang/page/$pageId',
      params: { lang: slug, pageId },
      search: {},
      state: createPageNavigationState(pageId, pageTitle),
    })
  }

  return <ConversationLayout title={i18n(category === 'inbox' ? 'common.navigation.inbox' : 'common.navigation.alerts')}
    selected={Boolean(selected)} onBack={() => setSelectedId(undefined)}
    list={<>
      {!workspaceId && <p className="text-sm text-foreground/65">{i18n('pages.app.notifications.no-workspace')}</p>}
      {workspaceId && query.isPending && <p role="status" className="text-sm text-foreground/65">{i18n('pages.app.notifications.loading')}</p>}
      {query.isError && <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        {i18n('pages.app.notifications.load-error')}
        <Button type="button" variant="text" color="from-theme" onClick={() => { void query.refetch() }}>
          {i18n('pages.app.notifications.retry')}
        </Button>
      </div>}
      {query.isSuccess && !items.length && <p className="rounded-xl border border-divider p-5 text-sm text-foreground/65">
        {i18n(category === 'inbox' ? 'pages.app.notifications.empty-inbox' : 'pages.app.notifications.empty-alerts')}
      </p>}
      {!query.isError && items.length > 0 && <ul className="grid gap-1">
        {items.map(item => <li key={item.id}>
          <ConversationListItem item={item} strategy={renderNotification} unread={!item.readAt} selected={selectedId === item.id}
            onSelect={() => setSelectedId(item.id)} />
        </li>)}
      </ul>}
      {query.hasNextPage && <div className="mt-4 flex justify-center">
        <Button type="button" variant="text" color="from-theme" disabled={query.isFetching}
          onClick={() => { void query.fetchNextPage() }}>
          {i18n('pages.app.notifications.load-more')}
        </Button>
      </div>}
    </>}
    detail={selected ? <div className="overflow-y-auto p-4">
        {(() => {
          const item = selected
          const display = renderNotification(item)
          const requestStatus = item.type === 'schedule_pin_request' ? item.payload.status : null
          const deciding = decide.isPending && decide.variables?.requestId === item.resourceId
          const failed = (!item.readAt && markRead.isError && markRead.variables?.id === item.id)
            || (decide.isError && decide.variables?.requestId === item.resourceId)

          return <article className={cn('rounded-xl border p-4', item.readAt ? 'border-divider' : 'border-primary-ring/25 bg-primary/5')}>
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-ink">
                <Icon icon={display.icon} aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="break-words text-sm font-semibold">{display.title}</h2>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground/75">{display.preview}</p>
                <time className="mt-1.5 block text-xs text-foreground/60" dateTime={item.createdAt}>{time.format(new Date(item.createdAt))}</time>
                {requestStatus && requestStatus !== 'pending' && <p className="mt-1 text-xs text-foreground/70">
                  {i18n('pages.app.notifications.request-status.' + requestStatus)}
                </p>}
              </div>
              {!item.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label={i18n('pages.app.notifications.unread')} />}
            </div>
            {failed && <p role="alert" className="mt-2 text-sm text-p-red">{i18n('pages.app.notifications.error-description')}</p>}
            <div className="mt-3 flex flex-wrap justify-end gap-1">
              {!item.readAt && <Button type="button" variant="text" color="from-theme" disabled={markRead.isPending || deciding}
                onClick={() => markRead.mutate(item)}>
                {i18n('pages.app.notifications.mark-read')}
              </Button>}
              {requestStatus === 'pending' && <>
                <Button type="button" variant="text" color="from-theme" disabled={decide.isPending}
                  onClick={() => decide.mutate({ requestId: item.resourceId, decision: 'declined' })}>
                  {i18n('pages.app.notifications.decline')}
                </Button>
                <Button type="button" variant="filled" color="primary" disabled={decide.isPending}
                  onClick={() => decide.mutate({ requestId: item.resourceId, decision: 'accepted' })}>
                  {i18n('pages.app.notifications.accept-pin')}
                </Button>
              </>}
              {(requestStatus === null || requestStatus === 'accepted') && <Button type="button" variant="text" color="from-theme" onClick={() => openPage(item)}>
                {i18n(display.destination === 'chat' ? 'pages.app.chat.open-chat' : 'pages.app.notifications.open-page')}
              </Button>}
            </div>
          </article>
        })()}
      </div> : null} />
}
