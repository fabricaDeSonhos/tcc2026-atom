import { memo } from 'react'
import { Checkbox, cn } from 'cubs-components'

import type { CellEditorProps } from '../../types'
import { TEXT_APPEARANCE_LINE } from './appearance'

/**
 * Editor de célula `checkbox`: toggle = commit imediato — não existe rascunho
 * nem blur aqui, o clique JÁ é a confirmação. Célula vazia (`undefined`) exibe
 * desmarcado, e o primeiro clique grava `true` (a partir daí a célula passa a
 * ter valor de verdade).
 */
export const CheckboxCellEditor = memo(function CheckboxCellEditor({
  column,
  value,
  onCommit,
  appearance = 'cell',
}: CellEditorProps) {
  const checked = value === true
  const checkbox = (
    <Checkbox
      aria-label={column.title}
      checked={checked}
      onCheckedChange={(next) => {
        if (next !== checked) onCommit(next)
      }}
      className="cursor-pointer"
    />
  )

  // Mesmo desenho da leitura (marcador + "Sim"/"Não"), só que clicável.
  if (appearance === 'text') {
    return (
      <span className={cn('inline-flex items-center gap-1', TEXT_APPEARANCE_LINE)}>
        {checkbox}
        <span aria-hidden="true">{checked ? 'Sim' : 'Não'}</span>
      </span>
    )
  }

  return (
    <span className="flex h-full w-full flex-1 items-center justify-center px-2.5 py-1.5">
      {checkbox}
    </span>
  )
})
