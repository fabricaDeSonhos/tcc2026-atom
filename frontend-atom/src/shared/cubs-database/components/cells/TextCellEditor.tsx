import { memo } from 'react'
import { MentionTextField, cn } from 'cubs-components'
import { useDatabaseMentions } from '../../mentions'

import type { CellEditorProps } from '../../types'
import { formatTextValue } from '../../utils'
import { TEXT_APPEARANCE_FIELD } from './appearance'
import { useExternalDraft } from './useExternalDraft'

/**
 * Editor de célula `text`: um TextField `plain` (sem borda/ring/fundo — a
 * célula continua parecendo texto) com o ciclo de commit padrão dos editores:
 *
 *   blur   → confirma (se o valor mudou)
 *   Enter  → blur (que confirma)
 *   Escape → reverte para o valor externo e faz blur SEM confirmar
 *
 * O rascunho acompanha o valor externo por `useExternalDraft` em modo
 * interruptivo: se o receiver atualizar esta célula durante o foco, o valor
 * remoto vence, o draft é descartado e o campo desfoca sem commit stale.
 */
export const TextCellEditor = memo(function TextCellEditor({
  column,
  value,
  onCommit,
  onExternalConflict,
  hasError,
  className,
  inputClassName,
  autoFocus,
  onEditingEnd,
  onEditingChange,
  multiline = false,
  appearance = 'cell',
}: CellEditorProps & { className?: string; inputClassName?: string; autoFocus?: boolean; onEditingEnd?: () => void; multiline?: boolean }) {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value)
  const mentions = useDatabaseMentions(column)
  const field = useExternalDraft(text, {
    interruptOnExternalChange: true,
    onConflict: onExternalConflict,
  })

  const commit = () => {
    // `settle()` false = o usuário não editou (e o rascunho já se realinhou ao
    // valor externo). Commitar aqui reverteria a edição de outra pessoa.
    if (!field.settle()) return
    const next = field.draft.trim()
    if (next === text) return
    onCommit(next === '' ? null : next)
  }

  return (
    <MentionTextField
      mentions={mentions}
      multiline={multiline}
      autoFocus={autoFocus}
      aria-label={column.title}
      aria-invalid={hasError || undefined}
      surface="plain"
      size="sm"
      type={column.mask === 'email' && !mentions ? 'email' : 'text'}
      inputMode={column.mask === 'email' ? 'email' : undefined}
      className={cn('w-full', className)}
      inputClassName={cn(appearance === 'text' && TEXT_APPEARANCE_FIELD, inputClassName)}
      placeholder={column.key === 'title' ? 'Sem Título' : undefined}
      mask={column.mask}
      value={field.draft === text ? formatTextValue(text, column.mask) : field.draft}
      onFocus={event => { field.focus(event); onEditingChange?.(true) }}
      onValueChange={field.change}
      onBlur={() => { onEditingChange?.(false); commit(); onEditingEnd?.() }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (!multiline || !event.shiftKey)) {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
          // `revert` limpa o "editado", então o blur seguinte não commita.
          field.revert()
          event.currentTarget.blur()
        }
      }}
    />
  )
})
