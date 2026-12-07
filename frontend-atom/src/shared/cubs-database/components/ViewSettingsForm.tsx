import { useCallback, useEffect, useId, useRef, useState, type FocusEvent } from 'react'
import { Checkbox, IconPicker, Switch, type IconPickerLabels } from 'cubs-components'
import { SelectInput, TextInput } from 'cubs-components/forms'

import type { BoardViewConfig, DataViewKind, DataViewType, FormViewConfig, HeatmapConfig, HeaderCol } from '../types'
import { createDefaultFormViewConfig } from '../formView'
import { mappedForm, type ViewMockSettings } from '../viewSettings'
import { heatmapRuleDescription } from '../heatmap'
import { PrioritySelect, type PrioritySelectLabels } from './PrioritySelect'

function PropertyVisibility({
  options,
  value,
  onChange,
  labels,
  disabled,
}: {
  options: Array<{ value: string; label: string }>
  value: string[]
  onChange?: (value: string[]) => void
  labels: PrioritySelectLabels
  disabled: boolean
}) {
  const [draft, setDraft] = useState(value)
  const draftRef = useRef(value)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (dirtyRef.current) return
    draftRef.current = value
    setDraft(value)
  }, [value])

  const flush = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    if (!dirtyRef.current) return
    dirtyRef.current = false
    onChangeRef.current?.([...draftRef.current])
  }, [])

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (dirtyRef.current) onChangeRef.current?.([...draftRef.current])
  }, [])

  const updateDraft = (next: string[]) => {
    draftRef.current = next
    dirtyRef.current = true
    setDraft(next)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(flush, 450)
  }

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
    flush()
  }

  return <div onBlurCapture={handleBlur}>
    <PrioritySelect
      options={options}
      value={draft}
      onValueChange={updateDraft}
      labels={labels}
      icon="lucide:list-ordered"
      inline
      disabled={disabled}
    />
  </div>
}

function FormButtonLabelField({
  value,
  label,
  disabled,
  onCommit,
}: {
  value: string
  label: string
  disabled: boolean
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => {
    const next = draft.trim()
    if (next && next !== value) onCommit(next)
    else if (!next) setDraft(value)
  }
  return (
    <TextInput
      label={label}
      value={draft}
      maxLength={80}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
    />
  )
}

const iconPickerLabels: IconPickerLabels = {
  choose: 'Escolher ícone', search: 'Buscar ícone', empty: 'Nenhum ícone encontrado',
  loading: 'Carregando ícones…', loadMore: 'Carregar mais',
}

export function ViewSettingsForm({
  type,
  settings,
  onChange,
  columns = [],
  calendar,
  onCalendarChange,
  calendarLabels,
  calendarPropertyIds,
  onCalendarPropertyIdsChange,
  gridPropertyIds,
  onGridPropertyIdsChange,
  gridShowPropertyLabels,
  onGridShowPropertyLabelsChange,
  gridShowPropertyLabelsLabel,
  calendarPropertyLabels,
  form,
  onFormChange,
  heatmap,
  onHeatmapChange,
  formLabels,
  board,
  onBoardChange,
}: {
  type: DataViewKind
  board?: BoardViewConfig
  onBoardChange?: (patch: BoardViewConfig) => void
  settings: ViewMockSettings
  onChange: (patch: Partial<ViewMockSettings>) => void
  columns?: HeaderCol[]
  calendar?: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarShowPropertyLabels'>
  onCalendarChange?: (patch: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarShowPropertyLabels'>) => void
  calendarLabels?: { dateProperty: string; colorProperty: string; defaultColor: string; showPropertyLabels: string }
  calendarPropertyIds?: string[]
  onCalendarPropertyIdsChange?: (columnIds: string[]) => void
  gridPropertyIds?: string[]
  onGridPropertyIdsChange?: (columnIds: string[]) => void
  gridShowPropertyLabels?: boolean
  onGridShowPropertyLabelsChange?: (showLabels: boolean) => void
  gridShowPropertyLabelsLabel?: string
  calendarPropertyLabels?: PrioritySelectLabels
  form?: FormViewConfig
  onFormChange?: (form: FormViewConfig) => void
  heatmap?: HeatmapConfig
  onHeatmapChange?: (heatmap: HeatmapConfig) => void
  formLabels?: {
    flow: string
    buttonLabel: string
    buttonIcon: string
    iconPicker: IconPickerLabels
  }
}) {
  const formSettingsId = useId()
  const dateColumns = columns.filter((column) => column.type === 'date')
  const colorColumns = columns.filter((column) => column.type === 'select')
  const activeDateColumnId = calendar?.dateColumnId ?? dateColumns[0]?.id
  const propertyColumns = columns.filter((column) => column.key !== 'title' && column.id !== activeDateColumnId)
  const visiblePropertyIds = calendarPropertyIds ?? propertyColumns.map((column) => column.id)
  const defaultForm = createDefaultFormViewConfig(columns)
  const activeForm = form ?? defaultForm
  const flowColumns = columns.filter((column) => column.type === 'flow')
  const checkboxColumns = columns.filter((column) => column.type === 'checkbox')
  const updateForm = (patch: Partial<FormViewConfig>) => {
    if (!activeForm || !onFormChange) return
    onFormChange({ ...activeForm, ...patch })
  }
  const updateSubmitButton = (patch: Partial<FormViewConfig['submitButton']>) => {
    if (!activeForm || !onFormChange) return
    onFormChange({
      ...activeForm,
      submitButton: { ...activeForm.submitButton, ...patch },
    })
  }
  return (
    <div className="grid gap-4 empty:hidden">
      {type === 'board' ? <>
        <SelectInput label="Propriedade do Board" aria-label="Propriedade do Board" value={board?.selectColumnId ?? colorColumns[0]?.id ?? ''}
          disabled={!onBoardChange} options={colorColumns.map((column) => ({ value: column.id, label: column.title }))}
          onValueChange={(selectColumnId) => onBoardChange?.({ selectColumnId, optionOrder: [], collapsedOptionIds: [] })} />
        <Checkbox label="Mostrar nomes das propriedades" checked={board?.showPropertyLabels !== false} disabled={!onBoardChange}
          onCheckedChange={(showPropertyLabels) => onBoardChange?.({ showPropertyLabels })} />
        <PropertyVisibility options={columns.filter((column) => column.key !== 'title').map((column) => ({ value: column.id, label: column.title }))}
          value={board?.propertyIds ?? columns.filter((column) => column.key !== 'title').map((column) => column.id)}
          onChange={onBoardChange ? (propertyIds) => onBoardChange({ propertyIds }) : undefined} disabled={!onBoardChange}
          labels={calendarPropertyLabels ?? { trigger: 'Propriedades visíveis', search: 'Buscar propriedade', empty: 'Nenhuma propriedade', drag: 'Reordenar propriedade', select: 'Mostrar propriedade', priority: 'Posição', clear: 'Ocultar todas' }} />
      </> : null}
      {type === 'timeline' ? <>
        <SelectInput label="Propriedade de data" aria-label="Propriedade de data" disabled={!onCalendarChange}
          value={calendar?.dateColumnId ?? dateColumns[0]?.id ?? ''}
          options={dateColumns.map(column => ({value: column.id, label: column.title}))}
          onValueChange={dateColumnId => onCalendarChange?.({dateColumnId})} />
        <SelectInput label="Propriedade de cor" aria-label="Propriedade de cor" disabled={!onCalendarChange}
          value={calendar?.colorColumnId ?? '__default__'}
          options={[{value: '__default__', label: 'Cor padrão'}, ...colorColumns.map(column => ({value: column.id, label: column.title}))]}
          onValueChange={value => onCalendarChange?.({colorColumnId: value === '__default__' ? null : value})} />
      </> : null}
      {type === 'calendar' ? <>
        <SelectInput label={calendarLabels?.dateProperty ?? 'Propriedade de data'} aria-label={calendarLabels?.dateProperty ?? 'Propriedade de data'}
          value={calendar?.dateColumnId ?? dateColumns[0]?.id ?? ''}
          options={dateColumns.map((column) => ({ value: column.id, label: column.title }))}
          onValueChange={(dateColumnId) => onCalendarChange?.({ dateColumnId })} />
        <SelectInput label={calendarLabels?.colorProperty ?? 'Propriedade de cor'} aria-label={calendarLabels?.colorProperty ?? 'Propriedade de cor'}
          value={calendar?.colorColumnId ?? '__default__'}
          options={[{ value: '__default__', label: calendarLabels?.defaultColor ?? 'Automática (primeira seleção)' }, ...colorColumns.map((column) => ({ value: column.id, label: column.title }))]}
          onValueChange={(value) => onCalendarChange?.({ colorColumnId: value === '__default__' ? null : value })} />
        <div className="flex items-center gap-3 rounded-lg border border-divider px-3 py-2.5">
          <Checkbox
            label={calendarLabels?.showPropertyLabels ?? 'Mostrar nomes das propriedades'}
            checked={calendar?.calendarShowPropertyLabels !== false}
            disabled={!onCalendarChange}
            onCheckedChange={(calendarShowPropertyLabels) => onCalendarChange?.({ calendarShowPropertyLabels })}
          />
        </div>
        <PropertyVisibility
          options={propertyColumns.map((column) => ({ value: column.id, label: column.title }))}
          value={visiblePropertyIds}
          onChange={onCalendarPropertyIdsChange}
          labels={calendarPropertyLabels ?? { trigger: 'Propriedades visíveis', search: 'Buscar propriedade', empty: 'Nenhuma propriedade', drag: 'Reordenar propriedade', select: 'Mostrar propriedade', priority: 'Posição', clear: 'Ocultar todas' }}
          disabled={!onCalendarPropertyIdsChange}
        />
      </> : null}
      {type === 'form' && activeForm ? (
        <section aria-labelledby={`${formSettingsId}-submit`} className="grid gap-4">
          <div>
            <h3 id={`${formSettingsId}-submit`} className="text-sm font-semibold">Envio das respostas</h3>
            <p className="mt-1 text-sm text-muted-foreground">Personalize o botão de envio e escolha o Flow que recebe as respostas.</p>
          </div>
          <div className="grid gap-3 min-[430px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <FormButtonLabelField
              label={formLabels?.buttonLabel ?? 'Texto do botão'}
              value={activeForm.submitButton.label}
              disabled={!onFormChange}
              onCommit={(label) => updateSubmitButton({ label })}
            />
            <IconPicker
              label={formLabels?.buttonIcon ?? 'Ícone do botão'}
              labels={formLabels?.iconPicker ?? iconPickerLabels}
              value={activeForm.submitButton.icon ?? undefined}
              disabled={!onFormChange}
              onValueChange={(icon) => updateSubmitButton({ icon })}
            />
          </div>
          <SelectInput
            label={formLabels?.flow ?? 'Fluxo para enviar'}
            value={activeForm.flowColumnId}
            options={flowColumns.map((column) => ({ value: column.id, label: column.title }))}
            disabled={!onFormChange}
            onValueChange={(flowColumnId) => updateForm({ flowColumnId })}
          />
        </section>
      ) : null}
      {type === 'heatmap' && heatmap ? <>
        <h3 className="text-sm font-semibold">Regra do mapa de calor</h3>
        <SelectInput label="Propriedade de data" aria-label="Propriedade de data" value={heatmap.dateColumnId}
          options={dateColumns.map((column) => ({ value: column.id, label: column.title }))}
          disabled={!onHeatmapChange}
          onValueChange={(dateColumnId) => onHeatmapChange?.({ ...heatmap, dateColumnId })} />
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm">Checkboxes consideradas (pelo menos uma)</legend>
          {checkboxColumns.map((column) => {
            const checked = heatmap.checkboxColumnIds.includes(column.id)
            return <Checkbox key={column.id} label={column.title} checked={checked}
              disabled={!onHeatmapChange || (checked && heatmap.checkboxColumnIds.length === 1)}
              onCheckedChange={(selected) => onHeatmapChange?.({ ...heatmap,
                checkboxColumnIds: selected ? [...heatmap.checkboxColumnIds, column.id] : heatmap.checkboxColumnIds.filter((id) => id !== column.id),
              })} />
          })}
        </fieldset>
        <p className="text-xs opacity-70">{heatmapRuleDescription(heatmap, columns)}. Semana: domingo a sábado.</p>
        <SelectInput label="Período" aria-label="Período" value={heatmap.period.mode === 'year' ? 'year' : String(heatmap.period.monthCount)}
          disabled={!onHeatmapChange}
          options={[...Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: `${index + 1} ${index === 0 ? 'mês' : 'meses'}` })), { value: 'year', label: 'Ano contínuo' }]}
          onValueChange={(value) => onHeatmapChange?.({ ...heatmap, period: value === 'year' ? { mode: 'year' } : { mode: 'months', monthCount: Number(value) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 } })} />
      </> : null}
      {mappedForm[type].map((field) => (
        <div key={field.key} className="grid gap-2">
          {field.control === 'select' ? (
            <SelectInput
              label={field.label}
              aria-label={field.label}
              value={String(settings[field.key])}
              options={field.options ?? []}
              onValueChange={(value) => onChange({ [field.key]: value })}
            />
          ) : (
            <Switch
              label={field.label}
              checked={Boolean(settings[field.key])}
              onCheckedChange={(checked) => onChange({ [field.key]: checked })}
            />
          )}
        </div>
      ))}
      {type === 'grid' ? <>
        <Checkbox label={gridShowPropertyLabelsLabel ?? 'Mostrar nomes das propriedades'}
          checked={gridShowPropertyLabels !== false} disabled={!onGridShowPropertyLabelsChange}
          onCheckedChange={onGridShowPropertyLabelsChange} />
        <PropertyVisibility
          options={columns.filter((column) => column.key !== 'title').map((column) => ({ value: column.id, label: column.title }))}
          value={gridPropertyIds ?? columns.filter((column) => column.key !== 'title').map((column) => column.id)}
          onChange={onGridPropertyIdsChange}
          labels={calendarPropertyLabels ?? { trigger: 'Propriedades visíveis', search: 'Buscar propriedade', empty: 'Nenhuma propriedade', drag: 'Reordenar propriedade', select: 'Mostrar propriedade', priority: 'Posição', clear: 'Ocultar todas' }}
          disabled={!onGridPropertyIdsChange}
        />
      </> : null}
    </div>
  )
}
