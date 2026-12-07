import { useCallback, useEffect, useState } from 'react'
import type { DatabasePagination } from '../pagination'
import type { HeaderCol, RowData } from '../types'
import { FlowEditorDialog, type FlowEditorDialogProps } from './FlowEditorDialog'

export interface ViewFlowProps {
  onFlowExecute?: FlowEditorDialogProps['onExecute']
  onFlowLoadMacros?: FlowEditorDialogProps['loadMacros']
  buildFlowMacroSections?: FlowEditorDialogProps['buildMacroSections']
  lockedColumnKeys?: ReadonlySet<string>
}

export type OpenViewFlow = (rowId: string, columnId: string) => void

export function useViewFlow({ columns, rows, pagination, lockedColumnKeys, onFlowExecute, onFlowLoadMacros, buildFlowMacroSections }: ViewFlowProps & {
  columns: HeaderCol[]
  rows: RowData[]
  pagination?: DatabasePagination
}) {
  const [target, setTarget] = useState<{ rowId: string; columnId: string } | null>(null)
  const open = useCallback<OpenViewFlow>((rowId, columnId) => setTarget({ rowId, columnId }), [])
  const rowId = target?.rowId
  const column = target && columns.find((entry) => entry.id === target.columnId && entry.type === 'flow')
  const invalid = pagination?.revoked || (rowId && pagination?.deletedRowIds?.includes(rowId)) || !column?.flow
  const activeRowId = invalid ? undefined : rowId
  const row = activeRowId ? rows.find((entry) => entry.id === activeRowId) ??
    Object.values(pagination?.streams ?? {}).flatMap((stream) => stream.rows).find((entry) => entry.id === activeRowId) : undefined
  const pinRow = pagination?.pinRow
  const onInteractionChange = pagination?.onInteractionChange

  useEffect(() => {
    if (target && invalid) setTarget(null)
  }, [invalid, target])
  useEffect(() => {
    if (!activeRowId) return
    pinRow?.(activeRowId, true)
    onInteractionChange?.(true)
    return () => {
      pinRow?.(activeRowId, false)
      onInteractionChange?.(false)
    }
  }, [activeRowId, onInteractionChange, pinRow])

  return {
    openFlow: onFlowExecute && !pagination?.revoked ? open : undefined,
    flowDialog: activeRowId && column ? <FlowEditorDialog open mode="execute" column={column} row={row} columns={columns}
      onOpenChange={(open) => { if (!open) setTarget(null) }}
      onExecute={lockedColumnKeys?.has(column.id) ? undefined : onFlowExecute}
      loadMacros={onFlowLoadMacros} buildMacroSections={buildFlowMacroSections} /> : null,
  }
}
