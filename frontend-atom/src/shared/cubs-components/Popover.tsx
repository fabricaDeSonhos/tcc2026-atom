import * as RadixPopover from '@radix-ui/react-popover'
import type { ComponentProps, ReactElement, ReactNode } from 'react'

import { FLOATING_SURFACE_CLASSES } from './menuStyles'
import { cn } from './lib/utils'
import { useFloatingPortal } from './lib/floatingPortal'

export function PopoverContent({
  sideOffset = 4,
  collisionPadding = 12,
  sticky = 'always',
  className,
  ...props
}: ComponentProps<typeof RadixPopover.Content>) {
  return (
    <RadixPopover.Content
      {...props}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      sticky={sticky}
      className={cn(
        'max-h-[var(--radix-popover-content-available-height)] max-w-[var(--radix-popover-content-available-width)] overflow-auto overscroll-contain',
        className,
      )}
    />
  )
}

export interface PopoverProps {
  /** Elemento que abre o popover — recebe os handlers via `asChild`. */
  trigger: ReactNode
  /** Área de conteúdo LIVRE — o popover não impõe layout interno. */
  children: ReactNode
  /** Modo controlado; sem `open`, o Radix controla sozinho. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Elemento de posicionamento quando o painel abre fora do trigger. */
  anchor?: ReactElement
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  /** Respiro mínimo do painel contra as bordas do viewport. */
  collisionPadding?: number
  /** `always` desloca o painel inteiro para dentro do viewport. */
  sticky?: 'partial' | 'always'
  /** Mantém o portal dentro da área de foco de uma modal/drawer, quando necessário. */
  portalContainer?: HTMLElement | null
  /** Classe da ÁREA DE CONTEÚDO (o painel flutuante). */
  className?: string
  surface?: 'glass' | 'paper'
  contentLabel?: string
  onCloseAutoFocus?: (event: Event) => void
}

/**
 * Popover primitivo — superfície flutuante ancorada num trigger, com conteúdo
 * livre. É o mesmo "glass" do Select/ContextMenu: as superfícies flutuantes do
 * projeto compartilham um único tratamento.
 *
 * Diferença para os irmãos: `Select` tem semântica de escolha (roving focus,
 * typeahead) e `ContextMenu` é menu de ações; o Popover não assume NADA sobre o
 * conteúdo — é a base para painéis compostos (o editor de célula select da
 * `cubs-database`, um filtro, um date picker futuro).
 *
 * Do Radix vêm portal, posicionamento, fechar com Escape/clique-fora e a
 * devolução de focus ao trigger — a mecânica que não vale reimplementar.
 */
export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  anchor,
  side = 'bottom',
  align = 'start',
  sideOffset,
  collisionPadding,
  sticky,
  portalContainer,
  className,
  surface = 'glass',
  contentLabel,
  onCloseAutoFocus,
}: PopoverProps) {
  const modalContainer = useFloatingPortal()
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      {anchor && <RadixPopover.Anchor asChild>{anchor}</RadixPopover.Anchor>}
      <RadixPopover.Portal container={portalContainer ?? modalContainer}>
        <PopoverContent
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={collisionPadding}
          sticky={sticky}
          aria-label={contentLabel}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            'pointer-events-auto z-[90]',
            surface === 'paper'
              ? 'rounded-2xl border border-divider bg-background text-foreground shadow-xl'
              : FLOATING_SURFACE_CLASSES,
            className,
          )}
        >
          {children}
        </PopoverContent>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  )
}
