import { useId } from 'react'
import { useController, useFormContext, type RegisterOptions } from 'react-hook-form'

import { cn } from './lib/utils'

export interface RadioOption {
  value: string
  label: string
}

interface RadioGroupBaseProps {
  label?: string
  'aria-label'?: string
  options: readonly RadioOption[]
  disabled?: boolean
  inline?: boolean
  className?: string
}

interface RadioGroupViewProps extends RadioGroupBaseProps {
  value?: string
  onValueChange?: (value: string) => void
  onBlur?: () => void
  inputRef?: (input: HTMLInputElement | null) => void
  errorMessage?: string
}

function RadioGroupView({
  label,
  options,
  value,
  onValueChange,
  onBlur,
  inputRef,
  disabled,
  inline = false,
  className,
  errorMessage,
  'aria-label': ariaLabel,
}: RadioGroupViewProps) {
  const groupName = useId()

  return (
    <fieldset
      aria-label={ariaLabel}
      aria-invalid={errorMessage ? true : undefined}
      className={cn('min-w-0', className)}
    >
      {label && <legend className="mb-1 text-sm font-medium">{label}</legend>}
      <div className={cn('form-field-options flex gap-3', inline ? 'flex-row flex-wrap items-center' : 'flex-col')}>
        {options.map((option, index) => (
          <label
            key={option.value}
            className={cn(
              'relative inline-flex cursor-pointer items-center gap-2 text-sm',
              disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            <input
              ref={index === 0 ? inputRef : undefined}
              type="radio"
              name={groupName}
              value={option.value}
              checked={value === option.value}
              disabled={disabled}
              onChange={() => onValueChange?.(option.value)}
              onBlur={onBlur}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={cn(
                'grid size-[18px] shrink-0 place-items-center rounded-full border border-divider-contrast',
                'peer-checked:border-primary-ring peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-ring',
                'after:size-2.5 after:scale-0 after:rounded-full after:bg-primary after:content-[\'\'] peer-checked:after:scale-100',
                'motion-safe:after:transition-transform',
                'forced-colors:forced-color-adjust-none forced-colors:[border-color:CanvasText] forced-colors:peer-checked:[border-color:Highlight]',
                'forced-colors:after:bg-[Highlight] forced-colors:peer-focus-visible:[outline-color:CanvasText]',
              )}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {errorMessage && <span role="alert" className="mt-1 block text-xs text-p-red">{errorMessage}</span>}
    </fieldset>
  )
}

export interface RadioGroupProps extends RadioGroupBaseProps {
  /** Presente = modo react-hook-form; ausente = modo state. */
  name?: string
  defaultValue?: string
  rules?: RegisterOptions
  value?: string
  onValueChange?: (value: string) => void
  errorMessage?: string
}

export function RadioGroup({
  name,
  rules,
  defaultValue,
  value,
  onValueChange,
  errorMessage,
  ...rest
}: RadioGroupProps) {
  if (name == null) {
    return (
      <RadioGroupView
        {...rest}
        value={value}
        onValueChange={onValueChange}
        errorMessage={errorMessage}
      />
    )
  }

  return <FormRadioGroup name={name} rules={rules} defaultValue={defaultValue} {...rest} />
}

function FormRadioGroup({
  name,
  rules,
  defaultValue,
  ...rest
}: RadioGroupBaseProps & { name: string; defaultValue?: string; rules?: RegisterOptions }) {
  const { control } = useFormContext()
  const { field, fieldState } = useController({
    name,
    control,
    ...(defaultValue !== undefined && { defaultValue }),
    ...(rules ? { rules } : {}),
  })

  return (
    <RadioGroupView
      {...rest}
      value={typeof field.value === 'string' ? field.value : undefined}
      onValueChange={field.onChange}
      onBlur={field.onBlur}
      inputRef={field.ref}
      errorMessage={fieldState.error?.message}
    />
  )
}
