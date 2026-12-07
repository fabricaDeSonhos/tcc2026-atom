import { lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from 'cubs-components'

import { BlockFeedSkeleton } from '@components/BlockFeedSkeleton'
import { useFeedback } from '@/contexts/FeedbackContext'
import { i18n } from '@/lib/i18n'
import { pageDocumentService } from '@/services/PageDocumentService'
import { EDITOR_IDLE_MS, readDocumentSnapshot, type DocumentSnapshot } from './block-editor/documentChanges'
import { pagePdfService } from '@/services/PagePdfService'
import { useDocumentRealtime } from '@/hooks/useDocumentRealtime'
import { usePageCollaboration } from '@/hooks/usePageCollaboration'
import { AppError } from '@/lib/errors'
import type { EditorFormSource } from './block-editor/editorEnvironmentContext'

export interface PageBlockEditorHandle { pageId: string; flush: () => Promise<void> }
type DocumentEdit = { snapshot: DocumentSnapshot }

const BlockEditor = lazy(() =>
  import('./block-editor/Editor').then(({ Editor }) => ({ default: Editor })),
)

/**
 * Conteúdo da aba de documento da página.
 *
 * O documento tem persistência própria e edição de conteúdo em blocos.
 */
interface PageBlockEditorProps {
  ref?: Ref<PageBlockEditorHandle>
  pageId: string
  readOnly?: boolean
  formSource?: EditorFormSource
}

export function PageBlockEditor(props: PageBlockEditorProps) {
  return <PageDocumentEditor key={props.pageId} {...props} />
}

function PageDocumentEditor({
  ref,
  pageId,
  readOnly = false,
  formSource,
}: PageBlockEditorProps) {
  const document = useQuery({
    queryKey: ['page-document', pageId],
    queryFn: () => pageDocumentService.load(pageId),
  })
  const catalog = useQuery({ queryKey: ['page-pdf-catalog', pageId], queryFn: () => pagePdfService.catalog(pageId) })
  const realtime = useDocumentRealtime(pageId)
  const mode = document.data?.mode ?? 'legacy'
  const { session, view } = usePageCollaboration({ ...realtime, pageId, enabled: mode !== 'legacy', writable: !readOnly && mode === 'collaborative' })
  useEffect(() => {
    if (view.status === 'paused') void document.refetch()
  }, [document.refetch, view.status])
  const savingRef = useRef<{ edit: DocumentEdit; request: Promise<unknown> } | null>(null)
  const feedback = useFeedback()
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastEditRef = useRef<DocumentEdit | null>(null)
  const mountedRef = useRef(true)
  const persist = useCallback(async (edit: DocumentEdit, report = true, failLoud = false) => {
    const shouldReport = () => report && mountedRef.current && lastEditRef.current === edit
    const previous = savingRef.current
    const request = previous?.edit === edit ? previous.request : Promise.resolve(previous?.request)
      .catch(() => undefined)
      .then(() => pageDocumentService.save(pageId, readDocumentSnapshot(edit.snapshot)))
    savingRef.current = { edit, request }
    try {
      await request
      if (shouldReport()) feedback({ title: i18n('pages.app.pagina.views.document.save-success'), variant: 'success' })
    } catch (error) {
      if (savingRef.current?.request === request) savingRef.current = null
      if (error instanceof AppError && error.status === 409 && shouldReport()) {
        feedback({ title: i18n('pages.block-editor.collaboration.reload'), variant: 'error' })
        if (failLoud) throw error
        return
      }
      if (shouldReport()) feedback({ title: i18n('pages.app.pagina.views.document.save-error'), variant: 'error' })
      if (failLoud) throw error
    }
  }, [feedback, pageId])
  useImperativeHandle(ref, () => ({ pageId, flush: async () => {
    if (mode === 'collaborative') {
      if (view.draft) throw new Error(i18n('pages.block-editor.collaboration.conflict'))
      return session?.flush()
    }
    if (pendingRef.current) { clearTimeout(pendingRef.current); pendingRef.current = null }
    if (lastEditRef.current) await persist(lastEditRef.current, false, true)
  } }), [mode, pageId, persist, session, view.draft])
  const save = useCallback((snapshot: DocumentSnapshot) => {
    const edit = { snapshot }
    lastEditRef.current = edit
    if (pendingRef.current) clearTimeout(pendingRef.current)
    pendingRef.current = setTimeout(() => {
      pendingRef.current = null
      void persist(edit)
    }, EDITOR_IDLE_MS)
  }, [persist])
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (pendingRef.current) {
        clearTimeout(pendingRef.current)
        pendingRef.current = null
        if (lastEditRef.current) void persist(lastEditRef.current, false)
      }
    }
  }, [pageId, persist])
  if (document.isPending || (!document.data && document.isFetching)) return <BlockFeedSkeleton />
  if (document.isError) return <div role="alert" className="grid min-h-72 place-content-center justify-items-center gap-3 rounded-xl border border-divider p-6 text-center">
    <p className="text-sm opacity-70">Não foi possível carregar o documento. Nenhuma alteração foi feita.</p>
    <Button variant="outlined" onClick={() => { void document.refetch() }}>Tentar novamente</Button>
  </div>
  const collaborationStatus = realtime.denied ? 'denied' : mode === 'paused' ? 'paused' : mode === 'collaborative' ? view.status : null
  const isInitialSync = collaborationStatus === 'loading' && !view.ready
  return (
    <div className="w-full">
      {catalog.isError && <p role="alert" className="mb-3 text-sm opacity-65">{i18n('pdf.catalog-error')}</p>}
      {collaborationStatus && !isInitialSync && <p role="status" className="mb-2 text-xs opacity-80">{i18n(`pages.block-editor.collaboration.${collaborationStatus}`)}</p>}
      {view.draft && <details className="mb-3 text-sm">
        <summary>{i18n('pages.block-editor.collaboration.draft')}</summary>
        <textarea readOnly aria-label={i18n('pages.block-editor.collaboration.draft')} className="mt-1 min-h-24 w-full rounded border border-divider p-2" value={view.draft} />
        <Button variant="text" onClick={() => session?.dismissDraft()}>{i18n('pages.block-editor.collaboration.dismiss-draft')}</Button>
      </details>}
      <Suspense fallback={<BlockFeedSkeleton />}>
        {isInitialSync && <BlockFeedSkeleton />}
        {!realtime.denied && (mode !== 'collaborative' || view.ready) && <BlockEditor
          key={`${mode}:${view.generation}`}
          content={document.data?.content ?? undefined}
          readOnly={readOnly || mode === 'paused'}
          collaboration={mode === 'collaborative' ? session ?? undefined : undefined}
          recursiveColumns={catalog.data?.columns ?? []}
          recursiveRelations={catalog.data?.relations ?? []}
          hasChildren={Boolean(catalog.data?.children.length)}
          formSource={formSource}
          onChange={save}
          onChangeDeferred={save}

        />}
      </Suspense>
    </div>
  )
}
