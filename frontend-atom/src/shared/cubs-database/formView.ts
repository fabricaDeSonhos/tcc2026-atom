import { unmask, unmaskCurrencyCents } from 'cubs-components'

import type { CatalogIcon, ColumnMask, FormFieldPresentation, FormViewConfig, HeaderCol, NumberFormat, OptionColor } from './types'

export interface FormInputField {
  id: string
  label: string
  type: 'text' | 'numeric' | 'select' | 'multi-select' | 'date' | 'checkbox' | 'relation'
  required?: boolean
  relationColumn?: HeaderCol
  mask?: ColumnMask
  format?: NumberFormat
  options?: Array<{ value: string; label: string; color?: OptionColor }>
  presentation?: FormFieldPresentation
}

export const YES_NO_OPTIONS = [{ value: 'yes', label: 'Sim' }, { value: 'no', label: 'Não' }]
export const DEFAULT_FORM_RATING = { control: 'rating', min: 1, max: 5, icon: 'lucide:star' } as const
export const DEFAULT_LONG_TEXT_LIMIT = 1000
export const MAX_LONG_TEXT_LIMIT = 10_000

export function parseFormFieldPresentation(raw: unknown): FormFieldPresentation | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const { control, min, max, icon, maxLength } = raw as Record<string, unknown>
  if (control === 'textarea' && typeof maxLength === 'number' && Number.isInteger(maxLength)
    && maxLength >= 1 && maxLength <= MAX_LONG_TEXT_LIMIT) return { control, maxLength }
  if (control === 'radio' || control === 'checkboxes') return { control }
  if (control === 'rating' && typeof min === 'number' && typeof max === 'number'
    && Number.isSafeInteger(min) && Number.isSafeInteger(max) && max >= min && max - min < 20
    && typeof icon === 'string' && /^(?:cuida|lucide):[a-z0-9][a-z0-9-]*$/i.test(icon)) {
    return { control, min, max, icon: icon as CatalogIcon }
  }
  return undefined
}

export function serializeFormValue(type: FormInputField['type'], value: unknown, format?: NumberFormat): unknown {
  if (type === 'checkbox') return value === true || value === 'yes'
  if (type === 'multi-select' && Array.isArray(value) && value.length === 0) return undefined
  if (value == null || value === '') return undefined
  if (type === 'numeric' && typeof value === 'string' && format) {
    if (format === 'currency') return unmaskCurrencyCents(value)
    const digits = unmask(value)
    return digits === '' ? undefined : Number(digits)
  }
  return type === 'numeric' ? Number(value) : value
}

export function formVisibilityAnswer(
  field: Pick<FormInputField, 'type' | 'required' | 'format'>,
  value: unknown,
): unknown {
  if (field.type === 'checkbox' && (value == null || value === '')) {
    return field.required ? undefined : false
  }
  return serializeFormValue(field.type, value, field.format)
}

export const DEFAULT_FORM_SUBMIT_LABEL = 'Enviar'
export const DEFAULT_FORM_SUBMIT_ICON = 'lucide:send' as const

export function flowColumns(columns: readonly HeaderCol[]): HeaderCol[] {
  return columns.filter((column) => column.type === 'flow')
}

export function createDefaultFormViewConfig(
  columns: readonly HeaderCol[],
): FormViewConfig | null {
  const flowColumn = flowColumns(columns)[0]
  return flowColumn
    ? {
        version: 1,
        flowColumnId: flowColumn.id,
        submitButton: {
          label: DEFAULT_FORM_SUBMIT_LABEL,
          icon: DEFAULT_FORM_SUBMIT_ICON,
        },
      }
    : null
}

export function formFieldColumns(columns: readonly HeaderCol[]): HeaderCol[] {
  return columns.filter((column) => column.type !== 'flow' && column.type !== 'extract_as' && column.type !== 'formula')
}

export function formInputFieldFromColumn(column: HeaderCol, presentation?: FormFieldPresentation): FormInputField {
  const type = column.type === 'numeric'
    || column.type === 'select'
    || column.type === 'multi-select'
    || column.type === 'date'
    || column.type === 'checkbox'
    || column.type === 'relation'
    ? column.type
    : 'text'
  return {
    id: column.id,
    label: column.title,
    type,
    ...((type === 'select' && presentation?.control === 'radio'
      || type === 'text' && presentation?.control === 'textarea'
      || type === 'multi-select' && presentation?.control === 'checkboxes'
      || type === 'numeric' && presentation?.control === 'rating') && { presentation }),
    ...(type === 'relation' && { relationColumn: column }),
    ...(type === 'text' && column.mask && { mask: column.mask }),
    ...(type === 'numeric' && column.format && { format: column.format }),
    ...((type === 'select' || type === 'multi-select') && {
      options: (column.options ?? []).map((option) => ({
        value: option.publicKey?.key ?? option.id,
        label: option.label,
        color: option.color,
      })),
    }),
  }
}
