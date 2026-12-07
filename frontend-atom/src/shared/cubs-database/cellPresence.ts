import { createContext, useCallback, useContext, useLayoutEffect, useSyncExternalStore } from 'react'

export interface DatabaseCellAddress {
  rowId: string
  columnId: string
}

export interface DatabaseCellPresence {
  getEditor: (key: string) => CellParticipant | undefined
  subscribe: (key: string, notify: () => void) => () => void
  onEditingChange: (cell: DatabaseCellAddress, editing: boolean) => void
}

export interface CellParticipant {
  name: string
  color: string
}

export const CellPresenceContext = createContext<DatabaseCellPresence | undefined>(undefined)

export function cellPresenceKey({ rowId, columnId }: DatabaseCellAddress): string {
  return `${rowId}:${columnId}`
}

export function useCellEditingPresence(rowId: string, columnId: string | undefined, editable: boolean) {
  const announce = useContext(CellPresenceContext)?.onEditingChange
  const onEditingChange = useCallback((editing: boolean) => {
    if (columnId !== undefined) announce?.({ rowId, columnId }, editing)
  }, [announce, rowId, columnId])
  const enabled = Boolean(announce && editable && columnId !== undefined)
  useLayoutEffect(() => {
    if (enabled) return () => onEditingChange(false)
  }, [enabled, onEditingChange])
  return enabled ? onEditingChange : undefined
}

export function useCellParticipant(rowId: string, columnId: string, enabled = true) {
  const presence = useContext(CellPresenceContext)
  const key = cellPresenceKey({ rowId, columnId })
  const subscribe = useCallback((notify: () => void) => {
    if (enabled) return presence?.subscribe(key, notify) ?? (() => {})
    return () => {}
  }, [enabled, key, presence])
  const getEditor = useCallback(() => enabled ? presence?.getEditor(key) : undefined, [enabled, key, presence])
  return useSyncExternalStore(subscribe, getEditor, () => undefined)
}
