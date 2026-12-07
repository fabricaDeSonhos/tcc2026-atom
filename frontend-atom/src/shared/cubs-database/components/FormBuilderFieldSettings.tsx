import { Icon } from '@iconify/react'
import { useState } from 'react'
import { Button, NestedMenu, Popover } from 'cubs-components'

import { COLUMN_TYPE_SECTIONS } from '../columnTypeSections'
import type { ColumnConfigPatch, ColumnDataType, ColumnOption, FormFieldPresentation, HeaderCol } from '../types'
import { ColumnHeaderMenu } from './ColumnHeaderMenu'
import { buildColumnTypeMenuNodes, type ColumnHeaderMenuLabels } from './columnHeaderMenu.shared'
import { TYPE_ICON } from './columnTypeIcons'
import { FormFieldPresentationSettings } from './FormFieldPresentationSettings'

const FORM_COLUMN_TYPES = [...COLUMN_TYPE_SECTIONS.base, 'relation'] as const
const DEFAULT_TYPE_LABELS: Partial<Record<ColumnDataType, string>> = {
  text: 'Texto', numeric: 'Número', select: 'Seleção', 'multi-select': 'Seleção múltipla',
  date: 'Data', checkbox: 'Checkbox', relation: 'Relação',
}

export interface FormBuilderFieldActions {
  onColumnTypeChange?: (id: string, type: ColumnDataType) => void
  onColumnOptionsChange?: (id: string, options: ColumnOption[]) => void
  onColumnConfigChange?: (id: string, patch: ColumnConfigPatch) => void
  labels?: ColumnHeaderMenuLabels
}

export function FormBuilderFieldSettings({ column, actions, presentation, required, onRequiredChange, onPresentationChange }: {
  column: HeaderCol
  actions?: FormBuilderFieldActions
  presentation?: FormFieldPresentation
  required?: boolean
  onRequiredChange?: (required: boolean) => void
  onPresentationChange?: (presentation?: FormFieldPresentation) => void
}) {
  const [typeOpen, setTypeOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const type = column.type ?? 'text'
  const labels = {
    ...actions?.labels,
    columnTypes: { ...DEFAULT_TYPE_LABELS, ...actions?.labels?.columnTypes },
    columnTypeSections: { base: 'Básicos', advanced: 'Avançados', ...actions?.labels?.columnTypeSections },
  }
  const typeLabel = labels.columnTypes[type] ?? type
  const changeType = actions?.onColumnTypeChange
  const changeOptions = actions?.onColumnOptionsChange
  const changeTextMask = type === 'text' && presentation?.control !== 'textarea' ? actions?.onColumnConfigChange : undefined
  const choice = type === 'select' || type === 'multi-select'
  const customizePresentation = (choice || type === 'numeric' || type === 'text') && onPresentationChange
  const customizeForm = customizePresentation || onRequiredChange
  const customizeColumn = (choice && changeOptions) || changeTextMask
    || (type === 'relation' && changeType)

  return <>
    {changeType && column.key !== 'title' ? <Popover open={typeOpen} onOpenChange={setTypeOpen} align="end"
      contentLabel="Alterar tipo do campo" className="min-w-[min(11rem,var(--radix-popover-content-available-width))] p-1"
      trigger={<Button variant="outlined" color="from-theme" className="px-2 py-1 text-xs font-medium"
        aria-label={`Alterar tipo do campo ${column.title}: ${typeLabel}`}>
        <Icon icon={TYPE_ICON[type]} className="size-3.5 shrink-0" aria-hidden="true" />
        {typeLabel}
        <Icon icon="lucide:chevron-down" className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
      </Button>}>
      <p className="px-2 py-1.5 text-xs font-semibold">Alterar tipo do campo</p>
      <NestedMenu nodes={buildColumnTypeMenuNodes(type, (next) => {
        setTypeOpen(false)
        if (next !== type) changeType(column.id, next)
      }, labels, FORM_COLUMN_TYPES)} />
    </Popover> : <span className="inline-flex cursor-not-allowed items-center gap-1.5 rounded border border-divider px-2 py-1 text-xs font-medium text-muted-foreground opacity-60"
      aria-disabled="true" title={column.key === 'title' ? 'O tipo do título da página é sempre Texto' : undefined}>
      <Icon icon={TYPE_ICON[type]} className="size-3.5 shrink-0" aria-hidden="true" />{typeLabel}
    </span>}
    {(customizeForm || customizeColumn) && <Popover open={settingsOpen} onOpenChange={setSettingsOpen}
      align="end" contentLabel={`Personalizar ${column.title}`} className="w-72 p-3"
      trigger={<Button variant="text" color="from-theme" className="px-1.5 py-1 text-xs font-medium"
        aria-label={`Personalizar ${column.title}`}>
        <Icon icon="lucide:sliders-horizontal" className="size-3.5" aria-hidden="true" />Personalizar
      </Button>}>
      {customizeForm && <FormFieldPresentationSettings column={column} presentation={presentation}
        required={required} onRequiredChange={onRequiredChange} onChange={onPresentationChange} />}
      {type === 'relation' && changeType ? <Button variant="text" color="from-theme" className={customizeForm ? 'mt-2' : undefined} onClick={() => {
        setSettingsOpen(false)
        changeType(column.id, type)
      }}>Configurar relação</Button> : customizeColumn && <ColumnHeaderMenu inPopover className={customizeForm ? 'mt-2' : undefined}
        column={column} columnType={type} labels={labels} onClose={() => setSettingsOpen(false)}
        onColumnOptionsChange={changeOptions ? (options) => changeOptions(column.id, options) : undefined}
        onColumnConfigChange={changeTextMask ? (patch) => changeTextMask(column.id, patch) : undefined} />}
    </Popover>}
  </>
}
