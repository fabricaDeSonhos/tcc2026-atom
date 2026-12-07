import { DatePicker, RadioGroup, type DatePickerLabels } from 'cubs-components'
import { SelectInput, TextArea, TextInput } from 'cubs-components/forms'

import { useId } from 'react'
import { Controller, useFormContext, type RegisterOptions } from 'react-hook-form'

import { YES_NO_OPTIONS, type FormInputField } from '../formView'
import { RatingField } from './RatingField'
import { MultiSelectFormField } from './MultiSelectFormField'
import { RelationCellEditor } from './cells/RelationCellEditor'

function RelationFormField({ field, name, disabled, rules }: {
  field: FormInputField; name: string; disabled: boolean; rules?: RegisterOptions
}) {
  const { control } = useFormContext()
  const inputId = useId()
  const column = field.relationColumn ? { ...field.relationColumn, title: field.label }
    : { id: field.id, title: field.label, type: 'relation' as const }
  return <Controller name={name} control={control} rules={rules} defaultValue={null} render={({ field: input, fieldState }) => (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium">{field.label}</label>
      <div className="min-h-9 rounded border border-divider bg-background text-sm">
        <RelationCellEditor column={column} rowId={name} value={input.value} onCommit={input.onChange} inputId={inputId} disabled={disabled} triggerClassName="form-field-options" />
      </div>
      {fieldState.error?.message && <p role="alert" className="text-xs text-p-red">{fieldState.error.message}</p>}
    </div>
  )} />
}

/**
 * Controle único usado pelo builder, preview autenticado e formulário público.
 * Todos os componentes entram pelo modo `name` do react-hook-form; o DatePicker
 * é exatamente a mesma primitiva usada pela célula de data.
 */
export function FormFieldControl({
  field,
  name,
  disabled = false,
  datePickerLabels,
  builder = false,
}: {
  field: FormInputField
  name: string
  disabled?: boolean
  datePickerLabels?: DatePickerLabels
  builder?: boolean
}) {
  const required = field.required === true && !disabled
  const label = field.required ? `${field.label} (obrigatório)` : field.label
  const maxLength = field.type === 'text' && field.presentation?.control === 'textarea' ? field.presentation.maxLength : undefined
  const rules: RegisterOptions = {
    validate: (value: unknown) => {
      if (disabled) return true
      if (required && (value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length))) {
        return `Preencha o campo ${field.label}.`
      }
      if (maxLength !== undefined && typeof value === 'string' && value.length > maxLength) {
        return `Use até ${maxLength} caracteres.`
      }
      return true
    },
  }
  const control = { name, label, disabled, rules }
  const numberMask = field.type === 'numeric' ? field.format : undefined
  if (field.type === 'relation') return <RelationFormField field={{ ...field, label }} name={name} disabled={disabled} rules={rules} />
  if (field.type === 'checkbox') {
    return <RadioGroup {...control} defaultValue={field.required ? '' : 'no'} options={YES_NO_OPTIONS} inline />
  }
  if (field.type === 'select' || field.type === 'multi-select') {
    const choice = { ...control, 'aria-label': label, options: field.options ?? [] }
    if (field.type === 'multi-select') return <MultiSelectFormField {...choice} inline={field.presentation?.control === 'checkboxes'} />
    if (field.presentation?.control === 'radio') return <RadioGroup {...choice} inline />
    return <SelectInput
      {...choice}
      valueClassName="form-field-value"
    />
  }
  if (field.type === 'numeric' && field.presentation?.control === 'rating') {
    return <RatingField {...control} {...field.presentation} />
  }
  if (maxLength !== undefined) {
    return <TextArea {...control} maxLength={maxLength} showCount={!builder} aria-required={required || undefined} />
  }
  if (field.type === 'date') {
    return <DatePicker
      {...control}
      aria-label={label}
      selectionMode="optional-range"
      labels={datePickerLabels}
      className="w-full"
      valueClassName="form-field-value"
      triggerClassName="cursor-pointer disabled:cursor-not-allowed"
    />
  }
  return <TextInput
    {...control}
    aria-required={required || undefined}
    type={field.type === 'numeric' && !numberMask ? 'number' : field.mask === 'email' ? 'email' : 'text'}
    inputMode={numberMask ? 'numeric' : undefined}
    mask={field.type === 'text' ? field.mask : numberMask}
  />
}
