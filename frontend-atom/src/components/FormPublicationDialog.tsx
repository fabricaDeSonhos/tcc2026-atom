import { Icon } from '@iconify/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, cn } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'

import { formService, type FormPublicationSecrets } from '@/services/FormService'

export function FormPublicationDialog({
  pageId,
  viewId,
  lang,
}: {
  pageId: string
  viewId: string
  lang: string
}) {
  const status = useQuery({
    queryKey: ['form-publication', pageId, viewId ?? 'none'],
    queryFn: () => formService.status(pageId, viewId!),
    enabled: true,
    retry: false,
  })
  const [secrets, setSecrets] = useState<FormPublicationSecrets | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const publish = async () => {
    if (!viewId || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await formService.publish(pageId, viewId)
      setSecrets(result)
      await status.refetch()
    } catch {
      setError('Não foi possível publicar o formulário.')
    } finally {
      setBusy(false)
    }
  }
  const revoke = async () => {
    if (!viewId || busy) return
    setBusy(true)
    setError('')
    try {
      await formService.revoke(pageId, viewId)
      setSecrets(null)
      await status.refetch()
    } catch {
      setError('Não foi possível revogar a publicação.')
    } finally {
      setBusy(false)
    }
  }
  const active = secrets ?? status.data
  const fillUrl = secrets
    ? `${window.location.origin}/${lang}/forms/${secrets.publicationId}#key=${secrets.fillKey}`
    : null
  const reviewUrl = secrets
    ? `${window.location.origin}/${lang}/forms/${secrets.publicationId}/review#key=${secrets.reviewKey}`
    : null

  return <>
    <p className="mt-1 text-sm opacity-60">Gere chaves separadas para responder e revisar. Novas chaves invalidam imediatamente os links anteriores.</p>
    {status.isPending ? <div className="flex min-h-32 items-center justify-center"><Icon icon="lucide:loader-circle" className="size-5 animate-spin text-primary-ink" /></div> : <div className="mt-5 grid gap-4">
      {active?.published && !secrets && <div className="rounded-xl border border-divider bg-active p-4 text-sm">
        <p className="font-medium">Formulário publicado</p>
        <p className="mt-1 opacity-60">Preenchimento: {active.fillKeyHint} · Review: {active.reviewKeyHint}</p>
        <p className="mt-2 text-xs opacity-50">Por segurança, os links completos só aparecem quando as chaves são geradas.</p>
      </div>}
      {fillUrl && <SecretLink label="Link para responder" url={fillUrl} />}
      {reviewUrl && <SecretLink label="Link de review" url={reviewUrl} />}
      {error && <p role="alert" className="text-sm text-p-red">{error}</p>}
    </div>}
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      {active?.published && <Button variant="text" color="red" disabled={busy} onClick={() => { void revoke() }}><Icon icon="lucide:ban" className="size-4" />Revogar</Button>}
      <Button disabled={busy} onClick={() => { void publish() }}>
        {busy ? <Icon icon="lucide:loader-circle" className="size-4 animate-spin" /> : <Icon icon="lucide:link" className="size-4" />}
        {active?.published ? 'Rotacionar chaves' : 'Publicar e gerar links'}
      </Button>
    </div>
  </>
}

export function SecretLink({ label, url, showCopyLabel }: {
  label: string
  url: string
  showCopyLabel?: boolean
}) {
  const [feedback, setFeedback] = useState<'copied' | 'error'>()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback('copied')
    } catch {
      setFeedback('error')
    }
  }
  return <div className="min-w-0">
    <div className="flex items-end gap-2">
      <TextInput label={label} readOnly value={url}
        className="min-w-0 flex-1" inputClassName="text-xs" onFocus={(event) => event.target.select()} />
      <Button variant="outlined" aria-label={`Copiar ${label.toLowerCase()}`} onClick={() => { void copy() }}
        className={cn('h-9 shrink-0', feedback === 'copied' && 'text-p-green')}>
        <Icon aria-hidden="true" icon={feedback === 'copied' ? 'lucide:check' : 'lucide:copy'} className="size-4" />
        {showCopyLabel && <span className="hidden min-[420px]:inline">{feedback === 'copied' ? 'Copiado' : 'Copiar'}</span>}
      </Button>
    </div>
    {feedback === 'copied' && <p role="status" className="sr-only">Link copiado.</p>}
    {feedback === 'error' && <p role="alert" className="mt-2 text-xs text-p-red">Selecione o link no campo para copiá-lo manualmente.</p>}
  </div>
}
