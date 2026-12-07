import { useController, type RegisterOptions } from 'react-hook-form'
import type { ReactNode } from 'react'

import { Checkbox } from './Checkbox'
import { cn } from './lib/utils'

interface CheckboxGroupViewProps {
  label: string
  options: readonly { value: string; label: ReactNode }[]
  value: readonly string[]
  onValueChange: (value: string[]) => void
  onBlur?: () => void
  disabled?: boolean
  className?: string
  optionsClassName?: string
  emptyLabel?: string
  hideLabel?: boolean
  errorMessage?: string
}

interface CheckboxGroupFormProps extends Omit<CheckboxGroupViewProps, 'value' | 'onValueChange' | 'onBlur' | 'errorMessage'> {
  name: string
  rules?: RegisterOptions
}

export type CheckboxGroupProps = CheckboxGroupViewProps | CheckboxGroupFormProps

function CheckboxGroupView({
  label, options, value, onValueChange, onBlur, disabled, className, optionsClassName, emptyLabel, hideLabel, errorMessage,
}: CheckboxGroupViewProps) {
  return <fieldset disabled={disabled} aria-invalid={errorMessage ? true : undefined} className={cn('min-w-0', className)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.() }}>
    <legend className={hideLabel ? 'sr-only' : 'mb-2 text-sm font-medium'}>{label}</legend>
    <div className={cn('grid grid-cols-[minmax(0,max-content)] gap-2', optionsClassName)}>
      {options.map((option) => <Checkbox key={option.value} label={option.label} disabled={disabled}
        checked={value.includes(option.value)}
        onCheckedChange={(checked) => onValueChange(checked
          ? [...value, option.value]
          : value.filter((entry) => entry !== option.value))} />)}
      {!options.length && emptyLabel && <p className="text-sm opacity-60">{emptyLabel}</p>}
    </div>
    {errorMessage && <p role="alert" className="mt-2 text-xs text-p-red">{errorMessage}</p>}
  </fieldset>
}

function FormCheckboxGroup({ name, rules, ...props }: CheckboxGroupFormProps) {
  const { field, fieldState } = useController({ name, rules, defaultValue: [] })
  return <CheckboxGroupView {...props} value={Array.isArray(field.value) ? field.value : []}
    onValueChange={field.onChange} onBlur={field.onBlur} errorMessage={fieldState.error?.message} />
}

export function CheckboxGroup(props: CheckboxGroupProps) {
  return 'name' in props ? <FormCheckboxGroup {...props} /> : <CheckboxGroupView {...props} />
}
