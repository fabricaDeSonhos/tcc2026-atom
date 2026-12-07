import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { Icon } from '@iconify/react'
import { applyMask, Button, Checkbox, Popover } from 'cubs-components'
import { SelectInput, SelectTrigger, TextInput } from 'cubs-components/forms'

import type { ColumnDataType, HeaderCol } from '../types'
import { serializeFormValue } from '../formView'
import { RelationCellEditor } from './cells/RelationCellEditor'
import {
  mappedFilters,
  type FilterCondition,
  type FilterValueInput,
  type ViewFilterClause,
} from '../viewFilters'

export interface FilterPopoverLabels {
  trigger: string
  where: string
  column: string
  condition: string
  value: string
  valueFrom: string
  valueTo: string
  selectedOption?: string
  selectedOptions?: string
  add: string
  clear?: string
  true: string
  false: string
  conditions: Record<FilterCondition, string>
}

interface ValueEditorProps {
  values: string[]
  onChange: (values: string[]) => void
  column: HeaderCol
  labels: Pick<FilterPopoverLabels, 'value' | 'valueFrom' | 'valueTo' | 'selectedOption' | 'selectedOptions' | 'true' | 'false'>
  singleOption?: boolean
  useColumnNumberFormat?: boolean
}

function SingleTextValue({ values, onChange, labels }: ValueEditorProps) {
  return (
    <TextInput
      aria-label={labels.value}
      value={values[0] ?? ''}
      onChange={(event) => onChange([event.target.value])}
    />
  )
}

function NumericValue({ values, onChange, labels, column, useColumnNumberFormat }: ValueEditorProps) {
  const format = useColumnNumberFormat ? column.format : undefined
  return (
    <TextInput
      type={format ? 'text' : 'number'}
      inputMode={format ? 'numeric' : undefined}
      mask={format}
      aria-label={labels.value}
      value={format ? applyMask(format, values[0] ?? '') : values[0] ?? ''}
      onChange={(event) => {
        const value = event.target.value
        onChange([format ? String(serializeFormValue('numeric', value, format) ?? '') : value])
      }}
    />
  )
}

function toDateTimeLocal(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const twoDigits = (part: number) => String(part).padStart(2, '0')
  return [
    `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`,
    `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`,
  ].join('T')
}

function fromDateTimeLocal(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

function DateValue({ values, onChange, labels }: ValueEditorProps) {
  return (
    <TextInput
      type="datetime-local"
      aria-label={labels.value}
      value={toDateTimeLocal(values[0] ?? '')}
      onChange={(event) => onChange([fromDateTimeLocal(event.target.value)])}
    />
  )
}

function DateRangeValue({ values, onChange, labels }: ValueEditorProps) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <TextInput
        type="datetime-local"
        aria-label={labels.valueFrom}
        value={toDateTimeLocal(values[0] ?? '')}
        onChange={(event) => onChange([fromDateTimeLocal(event.target.value), values[1] ?? ''])}
      />
      <TextInput
        type="datetime-local"
        aria-label={labels.valueTo}
        value={toDateTimeLocal(values[1] ?? '')}
        onChange={(event) => onChange([values[0] ?? '', fromDateTimeLocal(event.target.value)])}
      />
    </div>
  )
}

function SelectValue({ values, onChange, column, labels, singleOption }: ValueEditorProps) {
  const [open, setOpen] = useState(false)
  const options = useMemo(() => column.options ?? [], [column.options])
  const validOptionIds = useMemo(() => new Set(options.map((option) => option.id)), [options])
  const selectedValues = values.filter((value) => validOptionIds.has(value))
  if (singleOption) {
    return <SelectInput
      aria-label={labels.value}
      value={selectedValues[0] ?? ''}
      placeholder={labels.value}
      disabled={!options.length}
      onValueChange={(value) => onChange([value])}
      options={options.map((option) => ({ value: option.id, label: option.label }))}
    />
  }
  const selectedCountLabel =
    selectedValues.length === 0
      ? labels.value
      : `${selectedValues.length} ${
          selectedValues.length === 1
            ? (labels.selectedOption ?? 'opção selecionada')
            : (labels.selectedOptions ?? 'opções selecionadas')
        }`

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      className="w-[var(--radix-popover-trigger-width)] p-1"
      trigger={
        <SelectTrigger
          role="combobox"
          aria-label={labels.value}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={options.length === 0}
        >
          <span className="min-w-0 flex-1 truncate text-left whitespace-nowrap">
            {selectedCountLabel}
          </span>
        </SelectTrigger>
      }
    >
      <div
        role="listbox"
        aria-label={labels.value}
        aria-multiselectable="true"
        className="flex max-h-56 min-h-0 w-full flex-col gap-0.5 overflow-x-hidden overflow-y-auto"
      >
        {options.map((option) => {
          const checked = selectedValues.includes(option.id)
          return (
            <div
              key={option.id}
              role="option"
              aria-selected={checked}
              className="w-full min-w-0 rounded px-2 py-1.5 transition-colors hover:bg-active"
            >
              <Checkbox
                label={option.label}
                checked={checked}
                onCheckedChange={(next) =>
                  onChange(
                    next
                      ? [...selectedValues, option.id]
                      : selectedValues.filter((candidate) => candidate !== option.id),
                  )
                }
                className="w-full min-w-0"
              />
            </div>
          )
        })}
      </div>
    </Popover>
  )
}

function CheckboxValue({ values, onChange, labels }: ValueEditorProps) {
  return (
    <SelectInput
      aria-label={labels.value}
      value={values[0] ?? ''}
      onValueChange={(value) => onChange([value])}
      options={[
        { value: 'true', label: labels.true },
        { value: 'false', label: labels.false },
      ]}
    />
  )
}

function RelationValue({ values, onChange, column }: ValueEditorProps) {
  return <RelationCellEditor
    column={column} rowId="" value={values} multiple inline
    onCommit={value => onChange(Array.isArray(value) ? value : [])} />
}

const VALUE_EDITORS = {
  text: SingleTextValue,
  number: NumericValue,
  select: SelectValue,
  relation: RelationValue,
  date: DateValue,
  dateRange: DateRangeValue,
  checkbox: CheckboxValue,
  // Condição sem valor ("Não vazio"): só coluna + condição.
  none: () => null,
} satisfies Record<FilterValueInput, ComponentType<ValueEditorProps>>

export function FilterValueEditor({ input, ...props }: ValueEditorProps & { input: FilterValueInput }) {
  const Editor = VALUE_EDITORS[input]
  return <Editor {...props} />
}

export interface FilterPopoverProps {
  columns: HeaderCol[]
  columnTypes: Record<string, ColumnDataType>
  labels: FilterPopoverLabels
  filterCount: number
  disabled?: boolean
  onAdd: (clause: ViewFilterClause) => void
  onClear?: () => void
}

/** Editor declarativo “Onde coluna condição valor”, dirigido por mappedFilters. */
export function FilterPopover({
  columns,
  columnTypes,
  labels,
  filterCount,
  disabled,
  onAdd,
  onClear,
}: FilterPopoverProps) {
  const [open, setOpen] = useState(false)
  const filterableColumns = useMemo(
    () => columns.filter(column => mappedFilters[columnTypes[column.id]]?.conditions.length),
    [columns, columnTypes],
  )
  const [columnId, setColumnId] = useState(() => filterableColumns[0]?.id ?? '')
  const selectedColumn = filterableColumns.find((column) => column.id === columnId) ?? filterableColumns[0]
  const selectedType = selectedColumn ? columnTypes[selectedColumn.id] : undefined
  const defaultCondition = selectedType ? mappedFilters[selectedType].defaultCondition : 'equals'
  const [condition, setCondition] = useState<FilterCondition>(defaultCondition)
  const [values, setValues] = useState<string[]>([])

  useEffect(() => {
    const firstColumn = filterableColumns[0]
    if (!firstColumn || filterableColumns.some((column) => column.id === columnId)) return
    const firstType = columnTypes[firstColumn.id] ?? 'text'
    setColumnId(firstColumn.id)
    setCondition(mappedFilters[firstType].defaultCondition)
    setValues([])
  }, [columnId, filterableColumns, columnTypes])

  useEffect(() => {
    if (
      !selectedType ||
      mappedFilters[selectedType].conditions.some((candidate) => candidate.id === condition)
    ) {
      return
    }
    const nextDefinition = mappedFilters[selectedType].conditions[0]
    setCondition(mappedFilters[selectedType].defaultCondition)
    setValues(nextDefinition?.arity === 2 ? ['', ''] : [])
  }, [condition, selectedType])

  const definition = selectedType
    ? mappedFilters[selectedType].conditions.find((candidate) => candidate.id === condition) ??
      mappedFilters[selectedType].conditions[0]
    : undefined
  const canAdd = Boolean(selectedColumn && definition?.accepts(values))

  const columnOptions = useMemo(
    () => filterableColumns.map((column) => ({ value: column.id, label: column.title })),
    [filterableColumns],
  )
  const conditionOptions = (selectedType ? mappedFilters[selectedType].conditions : []).map(
    (candidate) => ({
      value: candidate.id,
      label: labels.conditions[candidate.id],
    }),
  )

  const resetForColumn = (nextColumnId: string) => {
    const nextType = columnTypes[nextColumnId] ?? 'text'
    const nextDefinition = mappedFilters[nextType].conditions[0]
    setColumnId(nextColumnId)
    setCondition(mappedFilters[nextType].defaultCondition)
    setValues(nextDefinition?.arity === 2 ? ['', ''] : [])
  }

  const resetForCondition = (nextCondition: string) => {
    const typedCondition = nextCondition as FilterCondition
    const nextDefinition = selectedType
      ? mappedFilters[selectedType].conditions.find((candidate) => candidate.id === typedCondition)
      : undefined
    setCondition(typedCondition)
    setValues(nextDefinition?.arity === 2 ? ['', ''] : [])
  }

  const handleAdd = () => {
    if (!selectedColumn || !definition || !definition.accepts(values)) return
    onAdd({ columnId: selectedColumn.id, condition: definition.id, values })
    setValues(definition.arity === 2 ? ['', ''] : [])
    setOpen(false)
  }

  const handleClear = () => {
    onClear?.()
    setValues(definition?.arity === 2 ? ['', ''] : [])
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      className="w-[min(36rem,calc(100vw-2rem))] p-3"
      trigger={
        <SelectTrigger
          disabled={disabled || filterableColumns.length === 0}
          aria-expanded={open}
          className="w-auto"
        >
          <Icon icon="cuida:filter-outline" aria-hidden="true" fontSize={16} className="shrink-0" />
          <span>{labels.trigger}</span>
          {filterCount > 0 ? (
            <span className="rounded-full bg-primary-500/15 px-1.5 text-xs font-semibold text-primary-ink">
              {filterCount}
            </span>
          ) : null}
        </SelectTrigger>
      }
    >
      <p className="mb-2 text-sm font-semibold">{labels.where}</p>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <div className="min-w-0">
          <SelectInput
            aria-label={labels.column}
            value={selectedColumn?.id ?? ''}
            onValueChange={resetForColumn}
            options={columnOptions}
            className="min-w-0"
          />
        </div>
        <div className="min-w-0">
          <SelectInput
            aria-label={labels.condition}
            value={definition?.id ?? ''}
            onValueChange={resetForCondition}
            options={conditionOptions}
            className="min-w-0"
          />
        </div>
        {selectedColumn && definition && definition.input !== 'none' ? (
          <div className="col-span-2 min-w-0">
            <FilterValueEditor
              key={selectedColumn.id}
              input={definition.input}
              values={values}
              onChange={setValues}
              column={selectedColumn}
              labels={labels}
            />
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <Button
          variant="text"
          color="from-theme"
          disabled={!onClear || filterCount === 0}
          onClick={handleClear}
        >
          {labels.clear ?? 'Limpar filtros'}
        </Button>
        <Button variant="filled" color="primary" disabled={!canAdd} onClick={handleAdd}>
          {labels.add}
        </Button>
      </div>
    </Popover>
  )
}
