import { useEffect, useState } from 'react'
import { PageCollaboration, type CollaborationView } from '@/services/PageCollaboration'
import type { CubsSocket } from '@/services/SocketService'
import type { DocumentCursor, DocumentParticipant } from '@/services/realtime-contract-v1'

const initialView: CollaborationView = { status: 'loading', ready: false, draft: '', generation: 0 }

export function usePageCollaboration(options: {
  socket: CubsSocket | null
  pageId: string
  enabled: boolean
  participant: DocumentParticipant | null
  cursors: Map<string, DocumentCursor>
  denied: boolean
  writable: boolean
}) {
  const { socket, pageId, enabled, participant, cursors, denied, writable } = options
  const [session, setSession] = useState<PageCollaboration | null>(null)
  const [view, setView] = useState(initialView)
  useEffect(() => {
    setView(initialView)
    if (!socket || !enabled) { setSession(null); return }
    const next = new PageCollaboration(socket, pageId, setView)
    setSession(next)
    return () => next.dispose()
  }, [enabled, pageId, socket])
  useEffect(() => {
    if (!session) return
    session.writable = writable
    session.setParticipant(participant, denied)
  }, [denied, participant, session, writable])
  useEffect(() => { session?.setCursors(cursors) }, [cursors, session])
  return { session, view }
}
