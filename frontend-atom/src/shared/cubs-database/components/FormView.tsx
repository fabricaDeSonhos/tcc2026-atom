import { Icon } from '@iconify/react'
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { Button, cn, type DatePickerLabels } from 'cubs-components'

import { formFieldColumns, formInputFieldFromColumn, formVisibilityAnswer, serializeFormValue } from '../formView'
import { projectFormVisibilityRules, visibleFormFieldIds } from '../formVisibility'
import type { FormFieldPresentation, FormSubmissionInput, FormViewConfig, HeaderCol } from '../types'
import { useSortableSensors } from './dndSensors'
import { ColumnLockControl, type ColumnLockControlProps } from './ColumnLockSettings'
import { FormBuilderFieldSettings, type FormBuilderFieldActions } from './FormBuilderFieldSettings'
import { FormFieldControl } from './FormFieldControl'
import { FormVisibilityEditor } from './FormVisibilityEditor'

export type FormViewMode = 'builder' | 'preview'
export type FormFieldAlignment = 'left' | 'center' | 'right'

export interface FormSubmitLayout {
  target: HTMLElement
  alignment: FormFieldAlignment
  fullWidth: boolean
}

export const formSubmitAlignmentClasses: Record<FormFieldAlignment, string> = {
  left: 'justify-start', center: 'justify-center', right: 'justify-end',
}

export const formFieldAlignmentClasses: Record<FormFieldAlignment, string> = {
  left: 'text-left [&_input]:text-left',
  center: 'text-center [&_input]:text-center [&_textarea]:text-center [&_.form-field-value]:text-center [&_.form-field-options]:justify-center',
  right: 'text-right [&_input]:text-right [&_textarea]:text-right [&_.form-field-value]:text-right [&_.form-field-options]:justify-end',
}

export interface FormViewLabels {
  builder: string
  preview: string
  fields: string
  noFields: string
  noFlow: string
  hideField: string
  showField: string
  hiddenField: string
  submitUnavailable: string
  submitError: string
  submitSuccess: string
  datePicker?: DatePickerLabels
}

export interface FormViewProps {
  lockedColumnKeys?: ReadonlySet<string>
  columns: HeaderCol[]
  config?: FormViewConfig
  onConfigChange?: (config: FormViewConfig) => void
  onSubmit?: (input: FormSubmissionInput) => Promise<unknown>
  onFieldOrderChange?: (orderedHeaderCols: string[]) => void
  fieldActions?: FormBuilderFieldActions
  fieldLocks?: Omit<ColumnLockControlProps, 'column' | 'inline'>
  labels?: Partial<FormViewLabels>
  className?: string
  initialMode?: FormViewMode
  onModeChange?: (mode: FormViewMode) => void
  defaultValues?: Record<string, unknown>
  showModeSwitch?: boolean
  fieldAlignment?: FormFieldAlignment
  embedded?: boolean
  formId?: string
  submitLayout?: FormSubmitLayout
  /** Target no header da view. `undefined` mantém o fallback inline standalone. */
  headerPortalTarget?: HTMLElement | null
}

const DEFAULT_LABELS: FormViewLabels = {
  builder: 'Criar formulário',
  preview: 'Visualizar formulário',
  fields: 'Campos do formulário',
  noFields: 'Não há campos visíveis para preenchimento.',
  noFlow: 'O Flow vinculado não está disponível.',
  hideField: 'Ocultar do preenchimento',
  showField: 'Mostrar no preenchimento',
  hiddenField: 'Oculto no preenchimento',
  submitUnavailable: 'O envio não está disponível.',
  submitError: 'Não foi possível enviar o formulário.',
  submitSuccess: 'Resposta enviada com sucesso.',
}

function answerKey(column: HeaderCol): string {
  return column.publicKey?.key ?? (column.key === 'title' ? 'title' : column.id)
}

function SortableFormField({
  column,
  sortable,
  hidden,
  labels,
  presentation,
  required,
  onRequiredChange,
  onPresentationChange,
  onToggleHidden,
  fieldActions,
  fieldLocks,
  locked,
  visibilityEditor,
}: {
  column: HeaderCol
  sortable: boolean
  hidden: boolean
  labels: FormViewLabels
  presentation?: FormFieldPresentation
  required: boolean
  onRequiredChange?: (required: boolean) => void
  onPresentationChange?: (presentation?: FormFieldPresentation) => void
  onToggleHidden?: () => void
  fieldActions?: FormBuilderFieldActions
  fieldLocks?: FormViewProps['fieldLocks']
  locked: boolean
  visibilityEditor?: ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id,
    disabled: !sortable,
  })
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  }
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border border-divider bg-background p-3',
        isDragging && 'opacity-60 shadow-lg',
        hidden && 'bg-contrast/35',
      )}
    >
      <button
        type="button"
        aria-label={`Reordenar ${column.title}`}
        disabled={!sortable}
        className="cursor-grab touch-none rounded p-1 opacity-35 hover:opacity-80 disabled:cursor-default"
        {...attributes}
        {...listeners}
      >
        <Icon icon="lucide:grip-vertical" className="size-4" aria-hidden="true" />
      </button>
      <div className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <FormBuilderFieldSettings column={column}
            actions={locked ? { labels: fieldActions?.labels } : fieldActions}
            presentation={presentation} onPresentationChange={onPresentationChange}
            required={required} onRequiredChange={onRequiredChange} />
          {fieldLocks && <ColumnLockControl {...fieldLocks} column={column} inline />}
          <div className="ml-auto flex items-center gap-1">
            {visibilityEditor}
            <Button variant="text" color="from-theme" className="p-1.5"
              aria-label={`${hidden ? labels.showField : labels.hideField}: ${column.title}`}
              title={hidden ? labels.showField : labels.hideField} disabled={!onToggleHidden} onClick={onToggleHidden}>
              <Icon icon={hidden ? 'lucide:eye-off' : 'lucide:eye'} className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <FormFieldControl
          key={`${column.id}:${column.type}:${presentation?.control}:${required}`}
          field={{ ...formInputFieldFromColumn(column, presentation), required }}
          name={`builder.${column.id}`}
          disabled={locked}
          builder
          datePickerLabels={labels.datePicker}
        />
        {hidden && <p className="text-xs text-muted-foreground">{labels.hiddenField}</p>}
      </div>
    </div>
  )
}

export function FormView({
  lockedColumnKeys,
  columns,
  config,
  onConfigChange,
  onSubmit,
  onFieldOrderChange,
  fieldActions,
  fieldLocks,
  labels,
  className,
  initialMode = 'builder',
  onModeChange,
  defaultValues,
  showModeSwitch = true,
  fieldAlignment = 'left',
  embedded = false,
  formId,
  submitLayout,
  headerPortalTarget,
}: FormViewProps) {
  const text: FormViewLabels = { ...DEFAULT_LABELS, ...labels }
  const sensors = useSortableSensors()
  const methods = useForm<Record<string, unknown>>({ shouldUnregister: true, defaultValues })
  const [mode, setMode] = useState<FormViewMode>(initialMode)
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const requestIdRef = useRef(crypto.randomUUID())
  const sourceFields = useMemo(() => formFieldColumns(columns), [columns])
  const [orderedFieldIds, setOrderedFieldIds] = useState(() => sourceFields.map((column) => column.id))
  useEffect(() => setOrderedFieldIds(sourceFields.map((column) => column.id)), [sourceFields])
  const fields = useMemo(() => {
    const byId = new Map(sourceFields.map((column) => [column.id, column]))
    return [
      ...orderedFieldIds.flatMap((id) => byId.get(id) ?? []),
      ...sourceFields.filter((column) => !orderedFieldIds.includes(column.id)),
    ]
  }, [orderedFieldIds, sourceFields])
  const hiddenFieldIds = useMemo(() => new Set(config?.hiddenFieldIds ?? []), [config?.hiddenFieldIds])
  const requiredFieldIds = useMemo(
    () => new Set(config?.requiredFieldIds?.filter((id) => !hiddenFieldIds.has(id))),
    [config?.requiredFieldIds, hiddenFieldIds],
  )
  const fillFields = useMemo(
    () => fields.filter((column) => !hiddenFieldIds.has(column.id)),
    [fields, hiddenFieldIds],
  )
  const inputs = useMemo(() => new Map(fillFields.map((column) => {
    const field = formInputFieldFromColumn(column, config?.fieldPresentation?.[column.id])
    return [column.id, {
      ...field,
      required: requiredFieldIds.has(column.id),
      disabled: lockedColumnKeys?.has(column.key === 'title' ? 'title' : column.id),
    }]
  })), [fillFields, config?.fieldPresentation, requiredFieldIds, lockedColumnKeys])
  const visibilityRules = useMemo(() => projectFormVisibilityRules(config?.visibilityRules, fillFields.map((column) => ({
    id: column.id,
    key: column.id,
    type: inputs.get(column.id)!.type,
    options: new Map(column.options?.map((option) => [option.id, option.publicKey?.key ?? option.id])),
  }))), [config?.visibilityRules, fillFields, inputs])
  const watchedAnswers = useWatch({ control: methods.control, disabled: mode !== 'preview' || !visibilityRules.length })
  const getVisibleIds = (values: Record<string, unknown>) =>
    visibleFormFieldIds([...inputs.keys()], visibilityRules, (id) => {
      const field = inputs.get(id)
      return field && !field.disabled ? formVisibilityAnswer(field, values[id]) : undefined
    })
  const previewVisibleIds = getVisibleIds(watchedAnswers)
  const visibleFields = fillFields.filter((column) => previewVisibleIds.has(column.id))
  const flowColumn = config && columns.find((column) => column.id === config.flowColumnId && column.type === 'flow')
  const flowAvailable = Boolean(flowColumn)
  const flowLocked = Boolean(config && lockedColumnKeys?.has(config.flowColumnId))
  const submitControls = config && <div contentEditable={embedded ? false : undefined} data-form-controls
    className={cn('flex flex-wrap items-center gap-3 pt-2', submitLayout
      ? formSubmitAlignmentClasses[submitLayout.alignment] : 'justify-between')}>
    <p role="status" className={cn('text-sm', submitLayout && 'basis-full empty:hidden', status === 'error' && 'text-p-red', status === 'success' && 'text-p-green')}>
      {status === 'success' ? text.submitSuccess : status === 'error' ? text.submitError : !onSubmit ? text.submitUnavailable : ''}
    </p>
    <Button type="submit" form={formId} className={submitLayout?.fullWidth ? 'w-full' : undefined}
      disabled={!onSubmit || flowLocked || status === 'submitting'} title={flowLocked ? 'Coluna Flow bloqueada' : undefined}>
      {config.submitButton.icon ? <Icon icon={config.submitButton.icon} className="size-4" /> : null}
      {config.submitButton.label}
    </Button>
  </div>

  const submit = methods.handleSubmit(async (values) => {
    if (!config || !flowAvailable || flowLocked || !onSubmit || status === 'submitting') return
    const visibleIds = getVisibleIds(values)
    const answers = fillFields.flatMap((column) => {
      const field = inputs.get(column.id)!
      if (field.disabled || !visibleIds.has(column.id)) return []
      const value = serializeFormValue(field.type, values[column.id], field.format)
      return value === undefined || value === '' || value === null ? [] : [{ key: answerKey(column), value }]
    })
    setStatus('submitting')
    try {
      await onSubmit({ clientRequestId: requestIdRef.current, fields: answers })
      setStatus('success')
      requestIdRef.current = crypto.randomUUID()
    } catch {
      setStatus('error')
    }
  })

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || !onFieldOrderChange) return
    const from = orderedFieldIds.indexOf(String(active.id))
    const to = orderedFieldIds.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    const next = arrayMove(orderedFieldIds, from, to)
    setOrderedFieldIds(next)
    onFieldOrderChange([
      ...next,
      ...columns.filter((column) => column.type === 'flow').map((column) => column.id),
    ])
  }

  const toggleHidden = (columnId: string) => {
    if (!config || !onConfigChange) return
    const next = new Set(config.hiddenFieldIds ?? [])
    if (next.has(columnId)) next.delete(columnId)
    else next.add(columnId)
    onConfigChange({
      ...config,
      hiddenFieldIds: fields.map((field) => field.id).filter((id) => next.has(id)),
      ...(config.requiredFieldIds && { requiredFieldIds: [...requiredFieldIds].filter((id) => !next.has(id)) }),
    })
  }

  const changePresentation = (columnId: string, presentation?: FormFieldPresentation) => {
    if (!config || !onConfigChange) return
    const fieldPresentation = { ...config.fieldPresentation }
    if (presentation) fieldPresentation[columnId] = presentation
    else delete fieldPresentation[columnId]
    onConfigChange({ ...config, fieldPresentation })
  }

  const changeRequired = (columnId: string, required: boolean) => {
    if (!config || !onConfigChange) return
    const next = new Set(requiredFieldIds)
    if (required) next.add(columnId)
    else next.delete(columnId)
    onConfigChange({ ...config, requiredFieldIds: [...next] })
  }

  const modeControls = <div className="flex h-9 w-fit rounded border border-divider bg-contrast p-0.5">
    {(['builder', 'preview'] as const).map((item) => (
      <button
        key={item}
        type="button"
        aria-pressed={mode === item}
        onClick={() => { setMode(item); setStatus('idle'); onModeChange?.(item) }}
        className={cn(
          'inline-flex items-center justify-center rounded-sm px-2.5 text-sm font-medium transition-colors',
          mode === item ? 'bg-background text-foreground shadow-sm' : 'opacity-60 hover:opacity-100',
        )}
      >
        {item === 'builder' ? text.builder : text.preview}
      </button>
    ))}
  </div>

  return <FormProvider {...methods}>
    {showModeSwitch && headerPortalTarget
      ? createPortal(modeControls, headerPortalTarget)
      : showModeSwitch && headerPortalTarget === undefined
        ? modeControls
        : null}
    <section className={cn('grid w-full gap-5 py-3', !embedded && 'mx-auto max-w-3xl px-4', className)}>
      {!config || !flowAvailable ? (
        <div role="alert" className={cn('text-sm opacity-70', !embedded && 'rounded-xl border border-dashed border-divider-contrast p-5')}>
          {text.noFlow}
        </div>
      ) : mode === 'builder' ? (
        <div className="grid gap-3">
          <div>
            <h2 className="font-semibold">{text.fields}</h2>
            <p className="text-sm opacity-60">{fields.length} {fields.length === 1 ? 'campo' : 'campos'}</p>
          </div>
          {fields.length === 0 ? (
            <p className="py-5 text-sm opacity-60">{text.noFields}</p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={orderedFieldIds} strategy={verticalListSortingStrategy}>
                <div className="grid gap-3">
                  {fields.map((column) => (
                    <SortableFormField
                      key={column.id}
                      column={column}
                      sortable={Boolean(onFieldOrderChange)}
                      hidden={hiddenFieldIds.has(column.id)}
                      labels={text}
                      presentation={config.fieldPresentation?.[column.id]}
                      required={requiredFieldIds.has(column.id)}
                      onRequiredChange={onConfigChange && !hiddenFieldIds.has(column.id) ? (value) => changeRequired(column.id, value) : undefined}
                      onPresentationChange={onConfigChange ? (value) => changePresentation(column.id, value) : undefined}
                      onToggleHidden={onConfigChange ? () => toggleHidden(column.id) : undefined}
                      fieldActions={fieldActions}
                      fieldLocks={fieldLocks}
                      locked={lockedColumnKeys?.has(column.key === 'title' ? 'title' : column.id) ?? false}
                      visibilityEditor={onConfigChange && !hiddenFieldIds.has(column.id) && <FormVisibilityEditor
                        column={column} fields={fillFields} rules={config.visibilityRules ?? []}
                        onChange={(visibilityRules) => onConfigChange({ ...config, visibilityRules })}
                      />}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 py-3">
            {fieldLocks && flowColumn && <ColumnLockControl {...fieldLocks} column={flowColumn} inline />}
            <Button disabled>
              {config.submitButton.icon ? <Icon icon={config.submitButton.icon} className="size-4" /> : null}
              {config.submitButton.label}
            </Button>
          </div>
        </div>
      ) : (
        <form id={formId} className="grid gap-4" onSubmit={(event) => { void submit(event) }}>
          <div contentEditable={embedded ? false : undefined} data-form-controls className={cn('grid min-w-0 gap-4', formFieldAlignmentClasses[fieldAlignment])}>
            {visibleFields.length === 0
              ? <p className="py-5 text-sm opacity-60">{text.noFields}</p>
              : visibleFields.map((column) => <FormFieldControl
                  key={column.id}
                  field={inputs.get(column.id)!}
                  name={column.id}
                  disabled={inputs.get(column.id)?.disabled}
                  datePickerLabels={text.datePicker}
                />)}
          </div>
          {submitLayout ? createPortal(submitControls, submitLayout.target) : !formId && submitControls}
        </form>
      )}
    </section>
  </FormProvider>
}
