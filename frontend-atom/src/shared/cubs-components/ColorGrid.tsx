import { Icon } from '@iconify/react'
import { useId } from 'react'
import { cn } from './lib/utils'

export interface ColorGridOption<T extends string> {
  value: T
  label: string
  color: string
  checkColor?: string
}

export type ColorGridProps<T extends string> = {
  label: string
  options: readonly ColorGridOption<T>[]
  value?: T
  disabled?: boolean
  hideLabel?: boolean
  /**
   * `md` (padrão): amostras grandes de telas de configuração (ex.: Aparência).
   * `sm`: grade compacta para popovers como o ColorPicker de opções/colunas.
   */
  size?: 'sm' | 'md'
} & (
  | { onValueChange: (value: T) => void; onPick?: never }
  | { onPick: (value: T) => void; onValueChange?: never }
)

const SIZES = {
  md: { grid: 'grid-cols-[repeat(auto-fill,2.75rem)] gap-3', swatch: 'size-11 ring-offset-4', check: 'size-5' },
  sm: { grid: 'grid-cols-[repeat(4,1.5rem)] gap-1.5', swatch: 'size-6 ring-offset-2', check: 'size-3.5' },
} as const

export function ColorGrid<T extends string>({ label, options, value, onValueChange, onPick, disabled, hideLabel, size = 'md' }: ColorGridProps<T>) {
  const name = useId()
  const sizing = SIZES[size]

  return <fieldset className="min-w-0" disabled={disabled}>
    <legend className={hideLabel ? 'sr-only' : 'mb-3 text-base font-semibold'}>{label}</legend>
    <div className={cn('grid', sizing.grid)}>
      {options.map((option) => {
        const selected = option.value === value
        const swatchProps = {
          title: option.label,
          className: cn(
            'relative grid cursor-pointer place-items-center rounded border-2', sizing.swatch,
            'ring-foreground ring-offset-background focus-visible:ring-2 has-focus-visible:ring-2',
            'disabled:cursor-not-allowed disabled:opacity-60 has-disabled:cursor-not-allowed has-disabled:opacity-60',
            selected ? 'border-background outline-2' : 'border-transparent outline-0',
          ),
          style: { backgroundColor: option.color, outlineColor: option.color, color: option.checkColor ?? 'var(--color-dark-900)' },
        }
        const check = selected && <Icon icon="lucide:check" className={sizing.check} aria-hidden="true" />

        if (onPick) return <button key={option.value} type="button" {...swatchProps}
          aria-label={option.label} aria-pressed={selected} onClick={() => onPick(option.value)}>
          {check}
        </button>

        return <label key={option.value} {...swatchProps}>
          <input type="radio" name={name} value={option.value} aria-label={option.label} checked={selected}
            className="sr-only" onChange={() => onValueChange(option.value)} />
          {check}
        </label>
      })}
    </div>
  </fieldset>
}
