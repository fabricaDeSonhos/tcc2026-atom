import { useEffect, useState } from 'react'
import { useSocket } from '@/hooks/useSocket'
import type { DocumentCursor, DocumentParticipant } from '@/services/realtime-contract-v1'

function mergeFrames(current: Map<string, DocumentCursor>, frames: DocumentCursor[]) {
  const next = new Map(current)
  for (const frame of frames) {
    if ((next.get(frame.sessionId)?.sequence ?? -1) < frame.sequence) next.set(frame.sessionId, frame)
  }
  return next
}

export function useDocumentRealtime(pageId: string) {
  const { socket } = useSocket()
  const [participant, setParticipant] = useState<DocumentParticipant | null>(null)
  const [denied, setDenied] = useState(false)
  const [cursors, setCursors] = useState(new Map<string, DocumentCursor>())

  useEffect(() => {
    if (!socket) return
    let disposed = false
    let subscribed = false
    let subscribing = false
    let generation = 0
    const reset = () => {
      generation++
      subscribed = false
      subscribing = false
      setParticipant(null)
      setCursors(new Map())
    }
    const subscribe = () => {
      if (disposed || !socket.connected || subscribed || subscribing) return
      subscribing = true
      const attempt = ++generation
      void socket.timeout(5000).emitWithAck('document-subscribe', { pageId }).then(reply => {
        if (disposed || !socket.connected || attempt !== generation) return
        if (!reply.ok) {
          if (reply.reason === 'denied') setDenied(true)
          return
        }
        subscribed = true
        setDenied(false)
        setParticipant(reply.data.participant)
        setCursors(current => mergeFrames(current, reply.data.cursors))
      }).catch(() => {}).finally(() => { if (attempt === generation) subscribing = false })
    }
    const onCursor = (payload: { pageId: string; cursor: DocumentCursor }) => {
      if (payload.pageId === pageId) setCursors(current => mergeFrames(current, [payload.cursor]))
    }
    const onDenied = (payload: { pageId: string }) => {
      if (payload.pageId !== pageId) return
      reset()
      setDenied(true)
    }
    reset()
    setDenied(false)
    socket.on('connect', subscribe)
    socket.on('disconnect', reset)
    socket.on('document-access-denied', onDenied)
    socket.on('document-cursor', onCursor)
    subscribe()
    const retry = setInterval(subscribe, 10_000)
    const expire = (current: Map<string, DocumentCursor>) => {
      const now = Date.now()
      if (![...current.values()].some(frame => frame.expiresAt <= now)) return current
      return new Map([...current].filter(([, frame]) => frame.expiresAt > now))
    }
    const expiry = setInterval(() => setCursors(expire), 1000)
    return () => {
      disposed = true
      clearInterval(retry)
      clearInterval(expiry)
      socket.off('connect', subscribe)
      socket.off('disconnect', reset)
      socket.off('document-access-denied', onDenied)
      socket.off('document-cursor', onCursor)
      if (socket.connected) socket.emit('document-unsubscribe', { pageId })
    }
  }, [pageId, socket])

  return { socket, participant, cursors, denied }
}
