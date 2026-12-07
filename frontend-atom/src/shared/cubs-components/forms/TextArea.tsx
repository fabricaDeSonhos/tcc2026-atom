import { useId, type ComponentProps } from 'react'
import { useController, type RegisterOptions } from 'react-hook-form'

import { cn } from '../lib/utils'
import { INPUT_CLASSES } from './inputStyles'

export interface TextAreaProps extends Omit<ComponentProps<'textarea'>, 'onChange' | 'onBlur' | 'defaultValue' | 'value'> {
  name: string
  label: string
  rules?: RegisterOptions
  showCount?: boolean
}

export function TextArea({ name, label, rules, showCount = false, maxLength, disabled, rows = 4,
  id, className, 'aria-describedby': description, ...props }: TextAreaProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const countId = `${inputId}-count`
  const errorId = `${inputId}-error`
  const { field, fieldState } = useController({ name, rules, defaultValue: '' })
  const value = typeof field.value === 'string' ? field.value : ''
  const showLimit = showCount && maxLength !== undefined

  return <div className={cn('grid min-w-0 gap-1 text-sm', className)}>
    <label htmlFor={inputId} className="font-medium">{label}</label>
    <textarea {...props} {...field} id={inputId} value={value} rows={rows} disabled={disabled} maxLength={maxLength}
      aria-invalid={fieldState.invalid || undefined}
      aria-describedby={[description, showLimit && countId, fieldState.error && errorId].filter(Boolean).join(' ') || undefined}
      className={cn(INPUT_CLASSES, 'min-w-0 resize-y border-divider bg-background py-2 disabled:opacity-60',
        fieldState.invalid && 'border-p-red')} />
    {showLimit && <span id={countId} className="text-right text-xs tabular-nums text-muted-foreground">{value.length}/{maxLength}</span>}
    {fieldState.error?.message && <span id={errorId} role="alert" className="text-xs text-p-red">{fieldState.error.message}</span>}
  </div>
}
