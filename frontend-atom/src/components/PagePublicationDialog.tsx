import { Icon } from '@iconify/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from 'cubs-components'
import { AppError } from '@/lib/errors'
import { pagePublicationService, type PagePublicationAction } from '@/services/PagePublicationService'
import { SecretLink } from './FormPublicationDialog'

export function PagePublicationDialog({ pageId, lang, beforePublish }: {
  pageId: string
  lang: string
  beforePublish: () => Promise<void>
}) {
  const queryClient = useQueryClient()
  const queryKey = ['page-publication', pageId]
  const status = useQuery({ queryKey, queryFn: () => pagePublicationService.status(pageId), gcTime: 0, retry: false })
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'rotate' | 'revoke'>()
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>()
  const publication = status.data
  const published = publication?.published === true
  const url = published && publication.key
    ? `${window.location.origin}/${lang}/public-page/${publication.id}#key=${encodeURIComponent(publication.key)}`
    : undefined

  const apply = async (action: PagePublicationAction | 'revoke') => {
    setBusy(true)
    setFeedback(undefined)
    try {
      if (action === 'revoke') {
        await pagePublicationService.revoke(pageId)
        queryClient.setQueryData<typeof publication>(queryKey, (current) => current && {
          ...current, published: false, key: undefined,
        })
        setFeedback({ message: 'Link revogado.' })
        await status.refetch()
      } else {
        if (action !== 'rotate') await beforePublish()
        const nextPublication = await pagePublicationService.publish(pageId, action)
        queryClient.setQueryData(queryKey, nextPublication)
        setFeedback({ message: action === 'update' ? 'Versão publicada atualizada.' : 'Link público gerado.' })
      }
      setConfirm(undefined)
    } catch (error) {
      setFeedback({ error: true, message: error instanceof AppError ? error.message : 'Não foi possível concluir a publicação.' })
      if (error instanceof AppError && error.status === 409) await status.refetch()
    } finally {
      setBusy(false)
    }
  }

  return <section className="grid min-w-0 gap-5">
    <header className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-ink">
        <Icon aria-hidden="true" icon="lucide:globe" className="size-5" />
      </span>
      <div>
        <h2 className="text-lg font-semibold">Link público da página</h2>
        <p className="mt-1 text-sm text-muted-foreground">Qualquer pessoa com o link pode ler o documento publicado e responder aos formulários incluídos.</p>
      </div>
    </header>
    <div className="grid min-w-0 gap-4 rounded-lg bg-active/60 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-semibold">{publication ? `Versão ${publication.version}` : 'Publicação'}</p>
        <p role="status" className="text-xs text-muted-foreground">
          {status.isPending ? 'Carregando…' : published
            ? `Publicada em ${new Date(publication.updatedAt).toLocaleString(lang)}`
            : publication ? 'Acesso revogado' : status.isError ? 'Status indisponível' : 'Ainda não publicada'}
        </p>
      </div>
      {url && <SecretLink key={url} label="Link público" url={url} showCopyLabel />}
      {published && !url && <p className="text-xs text-muted-foreground">O link atual continua ativo. Gere uma nova chave para ter um link copiável.</p>}
      {status.isError && <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="alert" className="text-sm text-p-red">Não foi possível carregar a publicação.</p>
        <Button variant="outlined" onClick={() => { void status.refetch() }}>Tentar novamente</Button>
      </div>}
    </div>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-sm text-p-red' : 'text-sm text-p-green'}>{feedback.message}</p>}
    {confirm && <div className="grid gap-3 rounded-lg border border-divider p-3">
      <p className="text-sm">{confirm === 'rotate' ? 'Gerar outra chave invalida o link atual.' : 'Revogar encerra o acesso por este link.'}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="text" disabled={busy} onClick={() => setConfirm(undefined)}>Cancelar</Button>
        <Button color={confirm === 'revoke' ? 'red' : undefined} disabled={busy} onClick={() => { void apply(confirm) }}>
          {confirm === 'rotate' ? 'Gerar nova chave' : 'Revogar link'}
        </Button>
      </div>
    </div>}
    {status.isSuccess && !confirm && <div className="flex flex-wrap items-center justify-end gap-2">
      {published && <div className="mr-auto flex flex-wrap gap-1">
        <Button variant="text" color="red" disabled={busy} onClick={() => setConfirm('revoke')}>Revogar acesso</Button>
        <Button variant="text" color="from-theme" disabled={busy} onClick={() => setConfirm('rotate')}>Gerar nova chave</Button>
      </div>}
      <Button disabled={busy} onClick={() => { void apply(published ? 'update' : 'publish') }}>
        <Icon aria-hidden="true" icon={busy ? 'lucide:loader-circle' : 'lucide:link'} className={busy ? 'size-4 animate-spin' : 'size-4'} />
        {published ? 'Publicar nova versão' : 'Publicar e gerar link'}
      </Button>
    </div>}
  </section>
}
