import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '@iconify/react'
import { Button, MentionTextField, cn } from 'cubs-components'
import { useAuth } from '@/contexts/AuthContext'
import { chatQueryRoot, commentedBlocksQueryRoot } from '@/hooks/useChatRealtime'
import { notificationQueryRoot } from '@/hooks/useNotifications'
import { i18n } from '@/lib/i18n'
import { chatService, type ChatMessage, type ChatTarget } from '@/services/ChatService'
import { mentionId, mentionToken, resolveMentionText } from '@/shared/mentions'

type Thread = ChatTarget & { blockId?: string | null }
const tr = (key: string) => i18n('pages.app.chat.' + key)

export function ChatConversation({ title, target, pageChat, onThread, onBlock, onMain }: {
  title: string; target: Thread; pageChat?: boolean
  onThread?: (target: Thread) => void; onBlock?: (blockId: string) => void; onMain?: () => void
}) {
  const { user } = useAuth()
  const client = useQueryClient()
  const [draft, setDraft] = useState('')
  const draftId = useRef<string | null>(null)
  const timeline = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const scrollToLatest = useRef(true)
  const loadedPosition = useRef(0)
  const readPosition = useRef(0)
  const key = [...chatQueryRoot, user?.id, 'messages', target.conversationId, target.threadId] as const
  const history = useInfiniteQuery({
    queryKey: key, enabled: Boolean(user), initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => chatService.history(target, pageParam),
    getNextPageParam: last => last.nextCursor,
    retry: false,
  })
  const people = useQuery({
    queryKey: [...chatQueryRoot, user?.id, 'people', target.conversationId, target.threadId],
    queryFn: () => chatService.people(target), enabled: Boolean(user && pageChat && !history.isError),
  })
  const read = useMutation({
    mutationFn: (position: number) => chatService.read(target, position),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: notificationQueryRoot })
      void client.invalidateQueries({ queryKey: chatQueryRoot, predicate: ({ queryKey }) =>
        queryKey[2] === 'list' || queryKey[2] === 'page-unread' })
    },
    onError: () => { readPosition.current = 0 },
  })
  const markVisible = () => {
    if (document.visibilityState !== 'visible' || !scrollToLatest.current || loadedPosition.current <= readPosition.current) return
    readPosition.current = loadedPosition.current
    read.mutate(loadedPosition.current)
  }
  const messages = history.isError ? [] : [...new Map(history.data?.pages.flatMap(page => page.items).map(item => [item.id, item])).values()]
    .sort((left, right) => left.position - right.position)
  const latest = messages.at(-1)?.position ?? 0
  const latestInThread = messages.findLast(message => message.threadId === target.threadId && message.authorId !== user?.id)?.position ?? 0
  useEffect(() => {
    loadedPosition.current = latestInThread
    if (scrollToLatest.current) end.current?.scrollIntoView?.({ block: 'end' })
    markVisible()
    // The refs track visibility and the monotonic read position between renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest, latestInThread])
  useEffect(() => {
    document.addEventListener('visibilitychange', markVisible)
    return () => document.removeEventListener('visibilitychange', markVisible)
  })

  const send = useMutation({
    mutationFn: ({ body, id }: { body: string; id: string }) => chatService.send(target, body, id),
    onSuccess: () => {
      setDraft('')
      draftId.current = null
      scrollToLatest.current = true
      if (target.blockId) void client.invalidateQueries({ queryKey: commentedBlocksQueryRoot })
      void client.invalidateQueries({ queryKey: chatQueryRoot, predicate: ({ queryKey }) =>
        queryKey[2] === 'list' || queryKey[3] === target.conversationId })
    },
  })
  const options = (people.data ?? []).map(person => ({
    id: mentionId('users', person.id, 'name'), value: '@' + person.name, label: person.name, section: tr('members'),
  }))
  const names = Object.fromEntries(options.map(person => [person.id, person.value]))
  if (user) names[mentionId('users', user.id, 'name')] = '@' + (user.name || tr('user'))
  const resolve = (text: string) => resolveMentionText(text, names, '@' + tr('user'))
  const mentionInput = pageChat ? { options, resolve, token: mentionToken, label: i18n('mentions.label'), empty: i18n('mentions.empty') } : undefined

  function loadOlder() {
    const element = timeline.current
    const height = element?.scrollHeight ?? 0
    scrollToLatest.current = false
    void history.fetchNextPage().then(() => requestAnimationFrame(() => {
      if (element && element === timeline.current) element.scrollTop += element.scrollHeight - height
    }))
  }

  return <div className="flex min-h-0 flex-1 flex-col">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-divider px-4 py-3">
      <h2 className="truncate font-semibold">{target.blockId ? tr('comments') : title}</h2>
      <div className="flex shrink-0 items-center gap-1">
        {onMain && <Button type="button" variant="text" color="from-theme" onClick={onMain}>{tr('page-chat')}</Button>}
        {target.blockId && onBlock && <Button type="button" variant="text" color="from-theme" onClick={() => onBlock(target.blockId!)}>{tr('go-to-block')}</Button>}
      </div>
    </header>
    <div ref={timeline} role="log" aria-label={title} className="min-h-0 flex-1 overflow-y-auto p-4"
      onScroll={event => {
        const element = event.currentTarget
        scrollToLatest.current = element.scrollHeight - element.clientHeight - element.scrollTop < 24
        markVisible()
      }}>
      {history.isPending && <p role="status" className="text-sm opacity-70">{tr('loading')}</p>}
      {history.isError && <div role="alert" className="text-sm">{tr('unavailable')}
        <button type="button" className="ml-2 text-primary-ink underline" onClick={() => void history.refetch()}>{tr('retry')}</button>
      </div>}
      {history.isSuccess && !messages.length && <p className="py-8 text-center text-sm opacity-65">{tr('empty-history')}</p>}
      {history.hasNextPage && <button type="button" disabled={history.isFetching} className="mx-auto mb-4 block text-sm text-primary-ink" onClick={loadOlder}>{tr('older')}</button>}
      <ul className="flex flex-col gap-3">
        {messages.map(message => <li key={message.id} className={cn('max-w-[90%] sm:max-w-[82%]', message.authorId === user?.id && !message.blockId ? 'self-end' : 'self-start')}>
          <ChatMessageBubble message={message} text={resolve(message.body)} own={message.authorId === user?.id}
            onOpenThread={!target.blockId && message.blockId && onThread ? () => onThread({ conversationId: target.conversationId, threadId: message.threadId, blockId: message.blockId }) : undefined} />
        </li>)}
      </ul>
      <div ref={end} />
    </div>
    {history.isSuccess && <form className="shrink-0 border-t border-divider p-3" onSubmit={event => {
      event.preventDefault()
      if (draft.trim() && !send.isPending) {
        draftId.current ??= crypto.randomUUID()
        send.mutate({ body: draft, id: draftId.current })
      }
    }}>
      {send.isError && <p role="alert" className="mb-2 text-sm text-p-red">{tr('send-error')}</p>}
      <div className="flex items-end gap-2">
        <MentionTextField className="min-w-0 flex-1" aria-label={tr('message')} placeholder={tr('message')}
          inputClassName="rounded-none border-0 px-2 py-1.5"
          multiline value={draft} onValueChange={value => { setDraft(value); draftId.current = null; send.reset() }}
          mentions={mentionInput} maxLength={4000} disabled={send.isPending} />
        <Button type="submit" variant="filled" color="primary" disabled={!draft.trim() || draft.length > 4000 || send.isPending}>
          <Icon icon="lucide:send" aria-hidden="true" /> {tr('send')}
        </Button>
      </div>
    </form>}
  </div>
}

function ChatMessageBubble({ message, text, own, onOpenThread }: {
  message: ChatMessage; text: string; own: boolean; onOpenThread?: () => void
}) {
  return <article className={cn('rounded-xl border border-divider px-3 py-2 text-sm', own ? 'bg-primary/10' : 'bg-glass')}>
    <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
      <span className="font-semibold">{onOpenThread ? i18n('pages.app.chat.commented', { name: message.authorName }) : message.authorName}</span>
      <time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString()} className="opacity-60">
        {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </time>
    </div>
    <p className={cn('mt-1 whitespace-pre-wrap wrap-anywhere', onOpenThread && 'line-clamp-3')}>{text}</p>
    {onOpenThread && <button type="button" onClick={onOpenThread} className="mt-2 flex items-center gap-1 text-xs font-medium text-primary-ink">
      <Icon icon="lucide:message-circle" aria-hidden="true" /> {tr('open-thread')}
    </button>}
  </article>
}
