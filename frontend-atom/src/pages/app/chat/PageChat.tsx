import { useEffect, useState, type RefObject } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Drawer } from 'cubs-components'
import { i18n } from '@/lib/i18n'
import { chatService, type ChatTarget } from '@/services/ChatService'
import type { PageBlockEditorHandle } from '../PageBlockEditor'
import { ChatConversation } from './ChatConversation'

export type PageChatRequest = { blockId?: string }
type OpenThread = ChatTarget & { blockId?: string | null }

export function PageChat({ pageId, request, onClose, onBlock, onShowDocument, editor }: {
  pageId: string; request: PageChatRequest; onClose: () => void; onBlock: (id: string) => void; onShowDocument: () => void
  editor: RefObject<PageBlockEditorHandle | null>
}) {
  const title = i18n('pages.app.chat.page-chat')
  return <Drawer open onOpenChange={open => { if (!open) onClose() }}
    accessibleTitle={title} closeLabel={i18n('pages.app.chat.close')}
    panelClassName="w-full sm:w-[min(100%,36rem)]" className="flex flex-col overflow-hidden p-0">
    <PageChatContent key={request.blockId ?? 'main'} pageId={pageId} blockId={request.blockId}
      title={title} onBlock={onBlock} onShowDocument={onShowDocument} editor={editor} />
  </Drawer>
}

function PageChatContent({ pageId, blockId, title, onBlock, onShowDocument, editor }: {
  pageId: string; blockId?: string; title: string; onBlock: (id: string) => void; onShowDocument: () => void
  editor: RefObject<PageBlockEditorHandle | null>
}) {
  const [thread, setThread] = useState<OpenThread>()
  const open = useMutation({
    mutationFn: async (id: string | undefined) => {
      if (id && editor.current?.pageId === pageId) await editor.current.flush()
      return { ...await chatService.openPage(pageId, id), blockId: id }
    },
    onSuccess: setThread,
  })
  const { mutate } = open
  useEffect(() => { mutate(blockId) }, [blockId, mutate])

  if (open.isPending) return <p role="status" className="p-4 text-sm">{i18n('pages.app.chat.loading')}</p>
  if (open.isError) return <p role="alert" className="p-4 text-sm">{i18n('pages.app.chat.unavailable')}{' '}
    <button type="button" onClick={() => open.mutate(open.variables)} className="text-primary-ink underline">{i18n('pages.app.chat.retry')}</button>
  </p>
  if (!thread) return null
  return <ChatConversation key={thread.threadId} title={title} target={thread} pageChat
    onBlock={onBlock} onThread={next => { onShowDocument(); setThread(next) }}
    onMain={thread.blockId ? () => open.mutate(undefined) : undefined} />
}
