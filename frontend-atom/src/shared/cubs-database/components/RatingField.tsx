import { getIcon, Icon, type IconifyIcon } from '@iconify/react'
import { cn, loadIconCatalog } from 'cubs-components'
import { useEffect, useId, useState } from 'react'
import { useController, type RegisterOptions } from 'react-hook-form'
import type { FormFieldPresentation } from '../types'

export function RatingField({ name, label, disabled, min, max, icon, rules }: {
  name: string
  label: string
  disabled: boolean
  rules?: RegisterOptions
} & Extract<FormFieldPresentation, { control: 'rating' }>) {
  const { field, fieldState } = useController({ name, rules, defaultValue: null })
  const group = useId()
  const [hover, setHover] = useState<number | null>(null)
  const [loaded, setLoaded] = useState<{ name: string; data: IconifyIcon }>()
  useEffect(() => {
    let mounted = true
    void loadIconCatalog().then(() => {
      const data = getIcon(icon) ?? getIcon('lucide:star')
      if (mounted && data) setLoaded({ name: icon, data })
    }).catch(() => undefined)
    return () => { mounted = false }
  }, [icon])
  const value = typeof field.value === 'number' ? field.value : null
  const preview = hover ?? value

  return <fieldset disabled={disabled} aria-invalid={fieldState.invalid || undefined} className="min-w-0">
    <legend className="mb-1 text-sm font-medium">{label}</legend>
    <div className="form-field-options flex flex-wrap gap-1" onPointerLeave={() => setHover(null)}>
      {Array.from({ length: max - min + 1 }, (_, index) => {
        const score = min + index
        return <label key={score} className={cn('relative grid size-8 cursor-pointer place-items-center rounded has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-ring',
          disabled && 'cursor-not-allowed opacity-60')}
          onPointerEnter={(event) => { if (!disabled && event.pointerType === 'mouse') setHover(score) }}>
          <input ref={index === 0 ? field.ref : undefined} type="radio" name={group} value={score} checked={score === value} onBlur={field.onBlur}
            onChange={() => field.onChange(score)} aria-label={String(score)} className="sr-only" />
          <span aria-hidden="true" className={cn('grid place-items-center', preview !== null && score <= preview ? 'text-p-yellow' : 'text-muted-foreground/60')}>
            {loaded?.name === icon ? <Icon icon={loaded.data} className="size-6 fill-current" /> : <span className="text-xl">★</span>}
          </span>
        </label>
      })}
    </div>
    {fieldState.error?.message && <p role="alert" className="mt-1 text-xs text-p-red">{fieldState.error.message}</p>}
  </fieldset>
}
