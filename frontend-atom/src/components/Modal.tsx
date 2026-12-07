import {useState, type ReactNode} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Icon } from '@iconify/react'
import { Button, cn, FloatingPortalProvider } from 'cubs-components'

import { i18n } from '@/lib/i18n'

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl'

/**
 * Larguras a partir de md. No celular, todos os tamanhos usam a tela inteira.
 */
const SIZES: Record<ModalSize, string> = {
  sm: 'md:max-w-md',
  md: 'md:max-w-2xl',
  lg: 'md:max-w-5xl',
  xl: 'md:max-w-6xl',
}

export interface ModalProps {
  /** Estado controlado pelo `ModalProvider`; consumidores usam `useModal()`. */
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Largura máxima. Padrão: `md`. */
  size?: ModalSize
  /** Controla fechamento por Escape, clique fora e botão X. Padrão: `true`. */
  dismissible?: boolean
  /** Classes do corpo (a área rolável), não do container. */
  className?: string
  children: ReactNode
}

/**
 * Modal do Cub's — Radix Dialog (padrão shadcn: a primitiva dá comportamento,
 * o estilo é nosso e mora aqui) com os tokens do tema.
 *
 * Vem de fábrica: backdrop com blur, foco preso dentro, ESC/clique fora
 * fechando, scroll do body travado e o botão de fechar FIXO no header — o
 * corpo rola por baixo dele quando o conteúdo passa da altura da tela.
 *
 * O conteúdo é livre (`children: ReactNode`): esta casca não impõe título,
 * rodapé nem botões. Quem abre monta a interface que quiser dentro.
 *
 * Esta primitiva é interna à infraestrutura global. Para abrir uma modal em
 * qualquer área da aplicação, use `openModal({ content, ... })`.
 */
export function Modal({
  open,
  onOpenChange,
  size = 'md',
  dismissible = true,
  className,
  children,
}: ModalProps) {
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null)
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* Scrim: dark-900 cru de propósito — não existe token de backdrop no tema
            (mesma exceção do THEME.textMuted), e ele precisa escurecer nos DOIS
            temas, então não acompanha background/contrast. */}
        <Dialog.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-dark-900/50 backdrop-blur-sm',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />

        <Dialog.Content
          ref={setPortalContainer}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => { if (!dismissible) event.preventDefault() }}
          onPointerDownOutside={(event) => { if (!dismissible) event.preventDefault() }}
          onInteractOutside={(event) => { if (!dismissible) event.preventDefault() }}
          className={cn(
            'fixed z-50 flex flex-col bg-background outline-none',
            'max-md:inset-0 max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)]',
            'md:left-1/2 md:top-1/2 md:w-[calc(100%-2rem)] md:max-h-[calc(100dvh-4rem)] md:-translate-x-1/2 md:-translate-y-1/2',
            'md:rounded-2xl md:border md:border-divider md:shadow-dark-900 md:shadow-2xl',
            SIZES[size],
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 md:data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 md:data-[state=closed]:zoom-out-95',
          )}
        >
          <header className="flex shrink-0 items-center justify-end px-4 py-2">
            {/* Exigência interna do Radix. Não faz parte da API nem é exibida. */}
            <Dialog.Title className="sr-only">{i18n('common.modal')}</Dialog.Title>
            <Dialog.Close asChild>
              <Button
                variant="text"
                color="red"
                className="px-1.5 py-1"
                aria-label={i18n('common.fechar')}
                disabled={!dismissible}
              >
                <Icon icon="lucide:x" fontSize={18} />
              </Button>
            </Dialog.Close>
          </header>

          <FloatingPortalProvider container={portalContainer}>
            <div data-modal-scroll className={cn('min-h-0 flex-1 overflow-auto p-3.5', className)}>{children}</div>
          </FloatingPortalProvider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
