import { memo, useLayoutEffect, useRef, useState } from 'react'
import { DatePicker, cn } from 'cubs-components'

import type { CellEditorProps } from '../../types'
import { TEXT_APPEARANCE_TRIGGER } from './appearance'

/**
 * Editor de célula `date`. O próprio DatePicker fala o wire da API (`ISO` ou
 * `startISO@endISO`), portanto esta camada só cuida do ciclo de edição da
 * tabela e da interrupção autoritativa do realtime.
 */
export const DateCellEditor = memo(function DateCellEditor({
  column,
  value,
  onCommit,
  onExternalConflict,
  hasError,
  labels,
  onEditingChange,
  appearance = 'cell',
}: CellEditorProps) {
  const normalizedValue = typeof value === 'string' ? value : null
  const [open, setOpen] = useState(false)
  const seenValue = useRef(value)

  useLayoutEffect(() => {
    if (open) onEditingChange?.(true)
    return () => { if (open) onEditingChange?.(false) }
  }, [onEditingChange, open])

  useLayoutEffect(() => {
    const changed = !Object.is(seenValue.current, value)
    seenValue.current = value
    if (!changed || !open) return
    setOpen(false)
    onExternalConflict?.()
  }, [value, open, onExternalConflict])

  return (
    <DatePicker
      aria-label={column.title}
      value={normalizedValue}
      onValueChange={(next) => {
        if (!Object.is(next, normalizedValue)) onCommit(next)
      }}
      open={open}
      onOpenChange={setOpen}
      selectionMode="optional-range"
      surface="plain"
      size="sm"
      invalid={hasError}
      labels={labels?.datePicker}
      className="h-full w-full min-w-0 max-w-full overflow-hidden"
      triggerClassName={appearance === 'text'
        ? cn(TEXT_APPEARANCE_TRIGGER, 'max-w-full cursor-pointer overflow-hidden')
        : 'h-full min-h-8 max-w-full cursor-pointer overflow-hidden rounded-none px-2.5 py-1.5'}
    />
  )
})
