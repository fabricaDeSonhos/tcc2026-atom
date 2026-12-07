import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PageRealtimeChannel } from '@/services/PageRealtimeChannel'
import type { CellEditingPresence } from '@/services/realtime-contract-v1'
import { cellPresenceKey, type CellParticipant, type DatabaseCellAddress } from '@/shared/cubs-database/cellPresence'

export function useDatabaseCellPresence(pageId: string) {
  const channel = useRef<PageRealtimeChannel | null>(null)
  const active = useRef<DatabaseCellAddress | null>(null)
  const [frames, setFrames] = useState<ReadonlyMap<string, CellEditingPresence>>(() => new Map())
  const visible = useRef(new Map<string, CellParticipant>())
  const listeners = useRef(new Map<string, Set<() => void>>())

  const onChannelChange = useCallback((next: PageRealtimeChannel | null) => {
    channel.current = next
    active.current = null
    setFrames(new Map())
  }, [])

  const onEditingChange = useCallback((cell: DatabaseCellAddress, editing: boolean) => {
    if (!editing && (!active.current || cellPresenceKey(active.current) !== cellPresenceKey(cell))) return
    active.current = editing ? cell : null
    channel.current?.setEditingCell(active.current)
  }, [])

  const onCellEditingPresence = useCallback((frame: CellEditingPresence) => {
    setFrames(current => {
      if ((current.get(frame.sessionId)?.sequence ?? -1) >= frame.sequence) return current
      return new Map(current).set(frame.sessionId, frame)
    })
  }, [])

  const onJoinedChanged = useCallback((joined: boolean) => {
    if (!joined) setFrames(new Map())
  }, [])

  useEffect(() => {
    let expiry = Infinity
    for (const frame of frames.values()) expiry = Math.min(expiry, frame.expiresAt)
    if (!Number.isFinite(expiry)) return
    const timer = setTimeout(() => setFrames(current => new Map(
      [...current].filter(([, frame]) => frame.expiresAt > Date.now()),
    )), Math.max(1, expiry - Date.now()))
    return () => clearTimeout(timer)
  }, [frames])

  useEffect(() => {
    const cells = new Map<string, CellParticipant>()
    const previous = visible.current
    for (const frame of frames.values()) {
      if (frame.cleared || !frame.cell || frame.pageId !== pageId || frame.expiresAt <= Date.now()) continue
      const key = cellPresenceKey(frame.cell)
      if (cells.has(key)) continue
      const editor = previous.get(key)
      cells.set(key, editor?.name === frame.name && editor.color === frame.color ? editor : { name: frame.name, color: frame.color })
    }
    visible.current = cells
    for (const key of new Set([...previous.keys(), ...cells.keys()])) {
      if (previous.get(key) === cells.get(key)) continue
      listeners.current.get(key)?.forEach(notify => notify())
    }
  }, [frames, pageId])

  const presence = useMemo(() => ({
    getEditor: (key: string) => visible.current.get(key),
    subscribe: (key: string, notify: () => void) => {
      const subscriptions = listeners.current.get(key) ?? new Set()
      listeners.current.set(key, subscriptions)
      subscriptions.add(notify)
      return () => {
        subscriptions.delete(notify)
        if (!subscriptions.size) listeners.current.delete(key)
      }
    },
    onEditingChange,
  }), [onEditingChange])
  return { presence, onChannelChange, onCellEditingPresence, onJoinedChanged }
}
