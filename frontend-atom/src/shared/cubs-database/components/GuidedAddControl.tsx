import { forwardRef, useCallback, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { Icon } from '@iconify/react'
import { cn } from 'cubs-components'

export interface GuidedAddControlProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  axis: 'horizontal' | 'vertical'
  label: string
  busy?: boolean
}

const INDICATOR_RADIUS = 14

/**
 * Trilho de adição que ocupa um eixo inteiro da tabela. O alvo clicável é o
 * trilho todo; o círculo é apenas o indicador visual e acompanha o ponteiro
 * no eixo útil, sem escapar pelas extremidades. Em repouso, ambos os eixos
 * começam no `start`, independentemente do tamanho atual da base.
 */
export const GuidedAddControl = forwardRef<HTMLButtonElement, GuidedAddControlProps>(function GuidedAddControl({ axis, label, onClick, busy, className, ...buttonProps }, ref) {
  const [position, setPosition] = useState(INDICATOR_RADIUS)

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const rect = event.currentTarget.getBoundingClientRect()
      const pointerPosition =
        axis === 'horizontal' ? event.clientX - rect.left : event.clientY - rect.top
      const trackLength = axis === 'horizontal' ? rect.width : rect.height
      if (!Number.isFinite(pointerPosition) || !Number.isFinite(trackLength)) return
      const max = Math.max(INDICATOR_RADIUS, trackLength - INDICATOR_RADIUS)

      setPosition(Math.min(Math.max(pointerPosition, INDICATOR_RADIUS), max))
    },
    [axis],
  )

  const indicatorStyle: CSSProperties =
    axis === 'horizontal'
      ? { left: position, top: '50%', transform: 'translate(-50%, -50%)' }
      : { left: '50%', top: position, transform: 'translate(-50%, -50%)' }

  return (
    <button
      {...buttonProps}
      ref={ref}
      type="button"
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setPosition(INDICATOR_RADIUS)}
      className={cn(
        'group/guided-add relative block cursor-pointer overflow-hidden bg-background text-primary-ink transition-colors hover:bg-primary/5 dark:hover:bg-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-ring/30',
        axis === 'horizontal' ? 'h-9 w-full border-t border-divider' : 'h-full w-9 border-l border-divider',
        className,
        busy && 'cursor-default',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute bg-divider transition-colors group-hover/guided-add:bg-primary-200',
          axis === 'horizontal'
            ? 'inset-x-3 top-1/2 h-px -translate-y-1/2'
            : 'inset-y-3 left-1/2 w-px -translate-x-1/2',
        )}
      />
      <span
        data-guided-add-indicator
        aria-hidden
        style={indicatorStyle}
        className="pointer-events-none absolute z-10 grid size-7 place-items-center rounded-full border border-primary-ring/40 bg-contrast text-primary-ink shadow-sm transition-[background-color,box-shadow] group-hover/guided-add:bg-primary group-hover/guided-add:text-on-primary group-hover/guided-add:shadow-md group-hover/guided-add:shadow-primary/30"
      >
        <Icon icon="lucide:plus" fontSize={16} />
      </span>
    </button>
  )
})
