import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDocumentRealtime } from './useDocumentRealtime'
import type { DocumentCursor } from '@/services/realtime-contract-v1'

const connection = vi.hoisted(() => ({ socket: null as unknown }))
vi.mock('@/hooks/useSocket', () => ({ useSocket: () => connection }))

describe('document presence', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('receives cursors for the current page and expires them', async () => {
    const listeners = new Map<string, (payload: unknown) => void>()
    const me = { userId: 'ana', name: 'Ana', color: '#1D4ED8' }
    const cursor: DocumentCursor = { userId: 'bruno', name: 'Bruno', color: '#7E22CE', sessionId: 'tab-1', fragment: 'body',
      cursor: { anchor: { tname: 'body' }, head: { tname: 'body' } }, sequence: 1, expiresAt: Date.now() + 30_000 }
    const emit = vi.fn()
    connection.socket = {
      connected: true, emit,
      on: (event: string, callback: (payload: unknown) => void) => listeners.set(event, callback),
      off: (event: string) => listeners.delete(event),
      timeout: () => ({ emitWithAck: async () => ({ ok: true, data: {
        participant: me, presence: [], cursors: [cursor],
      } }) }),
    }
    const { result, unmount } = renderHook(() => useDocumentRealtime('page'))
    await act(async () => {})
    expect(result.current.cursors.get(cursor.sessionId)).toEqual(cursor)
    const update = { ...cursor, sequence: 2, cursor: null }
    act(() => listeners.get('document-cursor')?.({ pageId: 'other', cursor: update }))
    expect(result.current.cursors.get(cursor.sessionId)).toEqual(cursor)
    act(() => listeners.get('document-cursor')?.({ pageId: 'page', cursor: update }))
    expect(result.current.cursors.get(cursor.sessionId)).toEqual(update)
    await act(async () => vi.advanceTimersByTimeAsync(30_000))
    expect(result.current.cursors.size).toBe(0)
    unmount()
    expect(emit).toHaveBeenLastCalledWith('document-unsubscribe', { pageId: 'page' })
  })
})
