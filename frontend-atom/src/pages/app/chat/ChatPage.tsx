import { useState } from 'react'
import { useInfiniteQuery, useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Button } from 'cubs-components'
import { TextInput } from '@/shared/cubs-components/forms/TextInput'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { chatQueryRoot } from '@/hooks/useChatRealtime'
import { i18n } from '@/lib/i18n'
import { chatService, type ChatConversation as ChatConversationDto, type ChatTarget } from '@/services/ChatService'
import { ChatConversation } from './ChatConversation'
import { ConversationLayout, ConversationListItem, type ConversationStrategy } from './ConversationLayout'

const tr = (key: string) => i18n('pages.app.chat.' + key)
const strategy: ConversationStrategy<ChatConversationDto> = item => ({
  title: item.title, icon: item.kind === 'page' ? 'lucide:file-text' : 'lucide:message-circle',
})

export function ChatPage({ initialTarget }: { initialTarget?: ChatTarget & { workspaceId: string } }) {
  const { workspaceId } = useWorkspace()
  return workspaceId ? <WorkspaceChat key={workspaceId + ':' + (initialTarget?.threadId ?? '')} workspaceId={workspaceId}
    initialTarget={initialTarget?.workspaceId === workspaceId ? initialTarget : undefined} />
    : <section className="p-5"><h1 className="text-2xl font-semibold">{i18n('common.navigation.chat')}</h1>
      <p className="mt-4 text-sm">{tr('no-workspace')}</p></section>
}

function WorkspaceChat({ workspaceId, initialTarget }: { workspaceId: string; initialTarget?: ChatTarget }) {
  const { user } = useAuth()
  const { slug } = useLanguage()
  const navigate = useNavigate()
  const [selected, setSelected] = useState<(ChatTarget & { title: string }) | null>(null)
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState('')
  const active = selected ?? (initialTarget ? { ...initialTarget, title: i18n('common.navigation.chat') } : null)
  const list = useInfiniteQuery({
    queryKey: [...chatQueryRoot, user?.id, 'list', workspaceId],
    queryFn: ({ pageParam }) => chatService.list(workspaceId, pageParam),
    initialPageParam: 0, getNextPageParam: page => page.nextCursor,
  })
  const members = useInfiniteQuery({
    queryKey: [...chatQueryRoot, user?.id, 'members', workspaceId, search],
    queryFn: ({ pageParam }) => chatService.members(workspaceId, search, pageParam),
    initialPageParam: 0, getNextPageParam: page => page.nextCursor, enabled: adding,
  })
  const open = useMutation({
    mutationFn: (person: { id: string; name: string }) => chatService.openDirect(workspaceId, person.id),
    onSuccess: (target, person) => {
      setSelected({ ...target, title: person.name })
      setAdding(false)
      void list.refetch()
    },
  })
  const items = list.isError ? [] : [...new Map(list.data?.pages.flatMap(page => page.items).map(item => [item.id, item])).values()]

  const back = () => {
    setSelected(null)
    if (initialTarget) void navigate({ to: '/$lang/my-chat', params: { lang: slug }, search: {}, replace: true })
  }
  return <ConversationLayout title={i18n('common.navigation.chat')} selected={Boolean(active)} onBack={back}
    list={<>
      <div className="mb-2 px-1">
        <Button type="button" variant="text" color="primary" onClick={() => { back(); setAdding(value => !value); setSearch('') }}>
          {adding ? tr('back') : tr('new')}
        </Button>
      </div>
      {adding ? <>
        <TextInput aria-label={tr('search-members')} placeholder={tr('search-members')} value={search} maxLength={100} onChange={event => setSearch(event.target.value)} />
        {members.isPending && <p role="status" className="p-3 text-sm">{tr('loading')}</p>}
        {(open.isError || members.isError) && <p role="alert" className="p-3 text-sm">{tr('unavailable')}</p>}
        {members.isSuccess && !members.data.pages[0]?.items.length && <p className="p-3 text-sm opacity-65">{tr('no-members')}</p>}
        {members.data?.pages.flatMap(page => page.items).map(person =>
          <button type="button" key={person.id} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-active"
            disabled={open.isPending} onClick={() => open.mutate(person)}>{person.name}</button>)}
        {members.hasNextPage && <button type="button" className="p-3 text-sm text-primary-ink" onClick={() => void members.fetchNextPage()}>{tr('more')}</button>}
      </> : <>
        {list.isPending && <p role="status" className="p-3 text-sm">{tr('loading')}</p>}
        {list.isError && <p role="alert" className="p-3 text-sm">{tr('unavailable')} <button type="button" className="text-primary-ink underline" onClick={() => void list.refetch()}>{tr('retry')}</button></p>}
        {list.isSuccess && !items.length && <p className="p-3 text-sm opacity-65">{tr('empty-list')}</p>}
        <ul className="grid gap-1">{items.map(item => <li key={item.id}>
          <ConversationListItem item={item} strategy={strategy} selected={active?.conversationId === item.id} unread={item.unread}
            onSelect={() => {
              if (item.pageId) {
                void navigate({ to: '/$lang/page/$pageId', params: { lang: slug, pageId: item.pageId },
                  search: { chat: item.id, thread: item.threadId } })
              } else setSelected({ conversationId: item.id, threadId: item.threadId, title: item.title })
            }} />
        </li>)}</ul>
        {list.hasNextPage && <button type="button" className="p-3 text-sm text-primary-ink" onClick={() => void list.fetchNextPage()}>{tr('more')}</button>}
      </>}
    </>}
    detail={active ? <ChatConversation key={active.threadId}
      title={items.find(item => item.id === active.conversationId)?.title ?? active.title} target={active} />
      : <p className="m-auto p-6 text-center text-sm text-foreground/65">{tr('select')}</p>} />
}
