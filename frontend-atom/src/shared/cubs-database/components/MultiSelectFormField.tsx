import { Icon } from '@iconify/react'
import { CheckboxGroup, Popover } from 'cubs-components'
import { useId, useState } from 'react'
import { useController, type RegisterOptions } from 'react-hook-form'
import type { FormInputField } from '../formView'
import { OptionChip } from './cells/OptionChip'

const chipClassName = 'inline-block min-w-0 max-w-full truncate align-middle'

export function MultiSelectFormField({ name, label, options, disabled, rules, inline }: {
  name: string
  label: string
  options: NonNullable<FormInputField['options']>
  disabled: boolean
  rules?: RegisterOptions
  inline?: boolean
}) {
  const { field, fieldState } = useController({ name, rules, defaultValue: [] })
  const labelId = useId()
  const [open, setOpen] = useState(false)
  const selected = Array.isArray(field.value) ? field.value as string[] : []

  const selectedOptions = options.filter((option) => selected.includes(option.value))
  const choices = options.map(({ value, label, color }) => ({
    value, label: <OptionChip option={{ id: value, label, color }} className={chipClassName} />,
  }))
  const group = { label, options: choices, disabled, emptyLabel: 'Nenhuma opção cadastrada' }
  if (inline) return <CheckboxGroup {...group} value={selected} onValueChange={field.onChange} onBlur={field.onBlur}
    optionsClassName="form-field-options" errorMessage={fieldState.error?.message} />

  return <div className="grid min-w-0 gap-1 text-sm">
    <span id={labelId} className="font-medium">{label}</span>
    <Popover open={open && !disabled} onOpenChange={(next) => { setOpen(next); if (!next) field.onBlur() }}
      align="start" className="max-h-[min(16rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)]"
      contentLabel={label} trigger={<button ref={field.ref} type="button" aria-labelledby={labelId} disabled={disabled} aria-invalid={fieldState.invalid || undefined}
        className="flex min-h-9 min-w-0 items-center gap-2 rounded-lg border border-divider bg-background px-2.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-primary-ring disabled:opacity-50">
        <span className="form-field-options flex min-w-0 flex-1 flex-wrap gap-1">
          {selectedOptions.length ? selectedOptions.map(({ value, label, color }) => (
            <OptionChip key={value} option={{ id: value, label, color }} className={chipClassName} />
          )) : <span className="form-field-value w-full opacity-60">Selecione opções</span>}
        </span>
        <Icon icon="lucide:chevron-down" aria-hidden="true" className="size-4 shrink-0 opacity-60" />
      </button>}>
      <CheckboxGroup {...group} value={selected} onValueChange={field.onChange} hideLabel className="py-1" />
    </Popover>
    {fieldState.error?.message && <p role="alert" className="text-xs text-p-red">{fieldState.error.message}</p>}
  </div>
}
