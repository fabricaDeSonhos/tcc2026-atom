import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ModalProvider } from '@/contexts/ModalContext'
import { useFragmentCapability } from '@/hooks/useFragmentCapability'
import { pagePublicationService } from '@/services/PagePublicationService'
import { PublicFormFields, PublicFormState } from './PublicFormPage'

const Editor = lazy(() => import('@/pages/app/block-editor/Editor').then(({ Editor }) => ({ default: Editor })))

export function PublicPage({ publicationId }: { publicationId: string }) {
  const { value: key, revision } = useFragmentCapability()
  const publication = useQuery({
    queryKey: ['public-page', publicationId, revision],
    queryFn: () => pagePublicationService.read(publicationId, key),
    enabled: Boolean(key),
    gcTime: 0,
    retry: false,
  })
  if (!key) return <PublicFormState icon="lucide:key-round" title="Chave necessária" description="Abra o link público completo para ver a página." />
  if (publication.isPending) return <PublicFormState icon="lucide:loader-circle" title="Carregando página" spinning />
  if (!publication.data || publication.isError) return <PublicFormState icon="lucide:shield-x" title="Página pública indisponível" />
  const { title, content, version, forms } = publication.data
  return <main className="mx-auto mt-[20vh] w-full max-w-full px-4 pb-8 text-foreground sm:px-8 md:max-w-[75%]">
    <h1 className="mb-6 break-words text-3xl font-bold">{title ?? 'Sem título'}</h1>
    {content && <ModalProvider>
      <Suspense fallback={<p role="status" className="text-sm">Carregando documento…</p>}>
        <Editor key={`${publicationId}:${revision}:${version}`} content={content} readOnly
          renderPublishedForm={(viewId, layout) => {
            const form = viewId ? forms[viewId] : null
            return viewId && form ? <PublicFormFields form={form} scope={`${publicationId}:${viewId}`} {...layout} embedded
              onSubmit={(id, fields) => pagePublicationService.submit(publicationId, key, viewId, version, id, fields)}
              relationOptions={(fieldKey, input) => pagePublicationService.relationOptions(publicationId, key, viewId, fieldKey, input)} />
              : <p role="status" className="py-3 text-sm opacity-70">O formulário ficará disponível quando a publicação for atualizada.</p>
          }} />
      </Suspense>
    </ModalProvider>}
  </main>
}
