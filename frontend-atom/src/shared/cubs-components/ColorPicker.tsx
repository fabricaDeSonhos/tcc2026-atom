import { useState } from 'react'

import { ColorGrid } from './ColorGrid'
import { Popover } from './Popover'
import { cn } from './lib/utils'
import { OPTION_COLORS, OPTION_COLOR_SWATCH, type OptionColor } from './lib/optionColors'

export interface ColorPickerProps {
  /** Cor atual — o swatch dela ganha um anel de selecionado. */
  value?: OptionColor
  /** Escolheu uma cor (fecha o popover). */
  onPick: (color: OptionColor) => void
  /** Cores oferecidas; default = as 8 do sistema. */
  colors?: readonly OptionColor[]
  /** Nome acessível do gatilho (o campo não tem label visível). */
  label?: string
  className?: string
}

/**
 * Seletor de cor das opções de uma coluna. O gatilho abre a grade e mostra
 * a cor atual ou um gradiente. Escolher uma amostra confirma e fecha o painel.
 *
 * As cores são o vocabulário `OptionColor` do sistema (8) — o mesmo que o
 * backend aceita. É usado no editor de options do select, mas fica no pacote
 * (genérico) para servir outras telas.
 */
export function ColorPicker({
  value,
  onPick,
  colors = OPTION_COLORS,
  label = 'Escolher cor',
  className,
}: ColorPickerProps) {
  const [open, setOpen] = useState(false)

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="center"
      surface="paper"
      className="w-auto p-2"
      contentLabel={label}
      trigger={
        <button
          type="button"
          aria-label={label}
          className={cn(
            'size-5 shrink-0 rounded-sm border border-divider-contrast',
            'transition-transform hover:scale-110',
            className,
          )}
          // Arco-íris no gatilho quando NÃO há cor; com cor, mostra a cor cheia.
          style={
            value
              ? undefined
              : {
                  backgroundImage:
                    'conic-gradient(#f43f5e,#ec4899,#f59e0b,#eab308,#10b981,#3b82f6,#8b5cf6,#f43f5e)',
                }
          }
        >
          {value && <span className={cn('block size-full rounded-sm', OPTION_COLOR_SWATCH[value])} />}
        </button>
      }
    >
      <ColorGrid label={label} hideLabel size="sm" value={value} options={colors.map(color => ({
        value: color, label: color, color: `var(--color-p-${color}-500)`,
      }))} onPick={(color) => { onPick(color); setOpen(false) }} />
    </Popover>
  )
}
