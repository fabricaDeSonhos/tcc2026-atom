import { Icon } from '@iconify/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { Button, cn } from 'cubs-components'
import { FormFieldControl, formFieldAlignmentClasses, formSubmitAlignmentClasses, formVisibilityAnswer, serializeFormValue, visibleFormFieldIds, type FormFieldAlignment, type FormSubmitLayout, type RelationTarget } from 'cubs-database'

import { useFragmentCapability } from '@/hooks/useFragmentCapability'
import { formService, type DocumentFormDefinition, type FormSubmissionResult } from '@/services/FormService'
import { AppError } from '@/lib/errors'

export function PublicFormPage({ publicationId }: { publicationId: string }) {
  const { value: capability, revision: capabilityRevision } = useFragmentCapability()
  const definition = useQuery({
    queryKey: ['public-form-definition', publicationId, capabilityRevision],
    queryFn: () => formService.definition(publicationId, capability),
    enabled: Boolean(capability),
    gcTime: 0,
    retry: false,
  })
  if (!capability) return <PublicFormState icon="lucide:key-round" title="Chave necessária" description="Abra o link completo recebido para acessar este formulário." />
  if (definition.isPending) return <PublicFormState spinning icon="lucide:loader-circle" title="Carregando formulário" />
  if (definition.isError || !definition.data) return <PublicFormState icon="lucide:shield-x" title="Formulário indisponível" description="A chave expirou, foi revogada ou o formulário não existe mais." />
  const form = definition.data
  return <main className="min-h-screen bg-contrast px-4 py-10 text-foreground">
    <div className="mx-auto w-full max-w-2xl">
      <header className="mb-6">
        <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-p-purple/15 text-p-purple">
          <Icon icon="lucide:clipboard-list" className="size-6" />
        </div>
        <p className="text-sm opacity-60">{form.title ?? 'Cub’s'}</p>
        <h1 className="text-2xl font-semibold">{form.name}</h1>
      </header>
      <PublicFormFields key={`${publicationId}:${capabilityRevision}`} form={form} scope={publicationId}
        onSubmit={(id, fields) => formService.submit(publicationId, capability, id, fields)}
        relationOptions={(key, input) => formService.relationOptions(publicationId, capability, key, input)} />
    </div>
  </main>
}

export function PublicFormFields({ form, scope, onSubmit, relationOptions, formId, submitLayout, alignment, embedded }: {
  form: DocumentFormDefinition
  scope: string
  onSubmit: (id: string, fields: Array<{ key: string; value: unknown }>) => Promise<FormSubmissionResult>
  relationOptions: (key: string, input: { search?: string; cursor?: string; limit?: number }) =>
    Promise<{ items: RelationTarget[]; nextCursor: string | null }>
  formId?: string
  submitLayout?: FormSubmitLayout
  alignment?: FormFieldAlignment
  embedded?: boolean
}) {
  const methods = useForm<Record<string, unknown>>({ shouldUnregister: true })
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [callback, setCallback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const submitting = useRef(false)
  const requestId = useRef(crypto.randomUUID())
  const fieldsByKey = useMemo(() => new Map(form.fields.map((field) => [field.key, field])), [form.fields])
  const answers = useWatch({ control: methods.control, disabled: !form.visibilityRules?.length })
  const getVisibleKeys = (values: Record<string, unknown>) =>
    visibleFormFieldIds([...fieldsByKey.keys()], form.visibilityRules, (key) => {
      const field = fieldsByKey.get(key)
      return field && !field.readOnly ? formVisibilityAnswer(field, values[key]) : undefined
    })
  const visibleKeys = getVisibleKeys(answers)

  const submit = methods.handleSubmit(async (values) => {
    if (submitting.current || form.submitDisabled) return
    submitting.current = true
    setStatus('submitting')
    try {
      const submittingKeys = getVisibleKeys(values)
      const fields = form.fields.flatMap((field) => {
        if (field.readOnly || !submittingKeys.has(field.key)) return []
        const value = serializeFormValue(field.type, values[field.key], field.format)
        return value === undefined || value === '' || value === null
          ? []
          : [{ key: field.key, value }]
      })
      const result = await onSubmit(requestId.current, fields)
      requestId.current = crypto.randomUUID()
      setCallback(result.callback)
      setStatus('success')
    } catch (error) {
      setErrorMessage(embedded && error instanceof AppError && (error.status === 409 || error.status === 404)
        ? 'O formulário mudou ou ficou indisponível. Recarregue a página.' : 'Não foi possível enviar. Tente novamente.')
      setStatus('error')
    } finally {
      submitting.current = false
    }
  })

  const submitControls = <div data-form-controls contentEditable={embedded ? false : undefined}
    className={cn('flex flex-wrap items-center gap-3 pt-2', submitLayout ? formSubmitAlignmentClasses[submitLayout.alignment] : 'justify-between')}>
    <p role="status" className={cn('text-sm', submitLayout && 'basis-full empty:hidden', status === 'error' && 'text-p-red', status === 'success' && 'text-p-green')}>
      {form.submitDisabled ? 'O envio está indisponível.' : status === 'success' ? callback || 'Resposta enviada com sucesso.' : status === 'error' ? errorMessage : ''}
    </p>
    <Button type="submit" form={formId} className={submitLayout?.fullWidth ? 'w-full' : undefined} disabled={form.submitDisabled || status === 'submitting'}>
      {status === 'submitting'
        ? <Icon icon="lucide:loader-circle" className="size-4 animate-spin" />
        : form.submitButton.icon ? <Icon icon={form.submitButton.icon} className="size-4" /> : null}
      {form.submitButton.label}
    </Button>
  </div>

  return <FormProvider {...methods}>
    <form id={formId} onSubmit={(event) => { void submit(event) }} className={cn('grid gap-4', embedded && 'w-full py-3')}>
      <div data-form-controls contentEditable={embedded ? false : undefined}
        className={cn('grid min-w-0 gap-4', alignment && formFieldAlignmentClasses[alignment])}>
        {form.fields.filter((field) => visibleKeys.has(field.key)).map((field) => <FormFieldControl
          key={field.key}
          name={field.key}
          disabled={field.readOnly || status === 'submitting'}
          field={{
            id: field.key,
            label: field.label,
            type: field.type,
            required: field.required,
            presentation: field.presentation,
            ...(field.type === 'relation' && { relationColumn: {
              id: `${scope}:${field.key}`,
              title: field.label,
              type: 'relation' as const,
              relation: field.relation && { ...field.relation, targetDatabaseId: field.relation.targetDatabaseId ?? scope },
              loadRelationOptions: (input) => relationOptions(field.key, input),
            } }),
            ...(field.mask && { mask: field.mask }),
            ...(field.format && { format: field.format }),
            ...(field.options && {
              options: field.options.map(({ key, ...option }) => ({ ...option, value: key })),
            }),
          }}
        />)}
      </div>
      {submitLayout ? createPortal(submitControls, submitLayout.target) : !formId && submitControls}
    </form>
  </FormProvider>
}

export function PublicFormState({ icon, title, description, spinning }: { icon: string; title: string; description?: string; spinning?: boolean }) {
  return <main className="flex min-h-screen items-center justify-center bg-contrast p-6 text-foreground">
    <div className="max-w-md rounded-2xl border border-divider bg-background p-7 text-center shadow-sm">
      <Icon icon={icon} className={cn('mx-auto mb-3 size-8 text-p-purple', spinning && 'animate-spin')} />
      <h1 className="text-lg font-semibold">{title}</h1>
      {description && <p className="mt-2 text-sm opacity-60">{description}</p>}
    </div>
  </main>
}
