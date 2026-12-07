import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate } from 'y-protocols/awareness'
import { createEncoder, toUint8Array, writeVarString, writeVarUint } from 'lib0/encoding'
import { toBase64 as encode, fromBase64 as decode } from 'lib0/buffer'
import { yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'
import type { CubsSocket } from '@/services/SocketService'
import type { DocumentCursor, DocumentDelta, DocumentOperation, DocumentParticipant } from '@/services/realtime-contract-v1'

export const BODY_FRAGMENT = 'body'
export const tableFragment = (blockId: string) => `table:${blockId}`
const DOCUMENT_SAVE_IDLE_MS = 600
const remoteOrigin = Symbol('document-server')
const cursorOrigin = Symbol('document-cursor')

type Cursor = DocumentCursor['cursor']
type Pending = Omit<DocumentOperation, 'update'> & { updates: Uint8Array[]; sent: boolean }
type LocalDraft = { state: Uint8Array; queue: Pending[]; draft: string; draftBeforeRemote: string }
const pendingDocuments = new Map<string, LocalDraft>()
export type CollaborationStatus = 'loading' | 'saved' | 'pending' | 'offline' | 'conflict' | 'denied' | 'paused'
export type CollaborationView = { status: CollaborationStatus; ready: boolean; generation: number; draft: string }

export class PageCollaboration {
  doc = new Y.Doc()
  private awareness = new Map<string, Awareness>()
  private view: CollaborationView = { status: 'loading', ready: false, generation: 0, draft: '' }
  private participant: DocumentParticipant | null = null
  private draftKey: string | null = null
  private remoteCursors = new Map<string, DocumentCursor>()
  private remoteIds = new Map<string, number>()
  private published = new Map<string, Map<string, number>>()
  private nextCursorId = 1
  private cursorClock = 0
  private queuedCursor: { fragment: string; cursor: Cursor } | null = null
  private currentCursor: { fragment: string; cursor: Cursor } | null = null
  private cursorTimer: ReturnType<typeof setTimeout> | undefined
  private lastCursorAt = 0
  private revision = 0
  private queue: Pending[] = []
  private draftBeforeRemote = ''
  private saveTask: Promise<void> | null = null
  private syncTask: Promise<void> | null = null
  private resyncRequested = false
  private flushTimer: ReturnType<typeof setTimeout> | undefined
  private readonly poll: ReturnType<typeof setInterval>
  private readonly refreshCursor: ReturnType<typeof setInterval>
  private structure: { fragment: string; expectedRevision: number } | null = null
  private structuralTask = false
  private disposed = false
  private blocked = false
  writable = true
  private readonly socket: CubsSocket
  private readonly pageId: string
  private readonly changed: (view: CollaborationView) => void

  constructor(socket: CubsSocket, pageId: string, changed: (view: CollaborationView) => void) {
    this.socket = socket
    this.pageId = pageId
    this.changed = changed
    this.doc.on('update', this.onLocalUpdate)
    this.socket.on('document-delta', this.onDelta)
    this.socket.on('disconnect', this.onDisconnect)
    this.poll = setInterval(() => { void this.resume() }, 15_000)
    this.refreshCursor = setInterval(() => {
      if (this.currentCursor?.cursor) this.enqueueCursor(this.currentCursor.fragment, this.currentCursor.cursor)
    }, 10_000)
    window.addEventListener('beforeunload', this.onBeforeUnload)
  }

  setParticipant(participant: DocumentParticipant | null, denied: boolean) {
    const wasOnline = this.online
    this.participant = participant
    if (denied) {
      this.stop('denied')
      return
    }
    if (participant && this.online && !wasOnline) {
      this.draftKey = `${participant.userId}:${this.pageId}`
      const cached = pendingDocuments.get(this.draftKey)
      if (cached) {
        pendingDocuments.delete(this.draftKey)
        Y.applyUpdate(this.doc, cached.state, remoteOrigin)
        this.queue = [...cached.queue, ...this.queue]
        this.draftBeforeRemote = cached.draftBeforeRemote
        this.updateView({ draft: cached.draft })
      }
      this.blocked = false
      for (const awareness of this.awareness.values()) awareness.setLocalStateField('user', participant)
      void this.resume()
    }
  }

  getAwareness(fragment: string) {
    const existing = this.awareness.get(fragment)
    if (existing) return existing
    const awareness = new Awareness(this.doc)
    awareness.setLocalStateField('user', this.participant)
    awareness.on('change', (_changes: unknown, origin: unknown) => {
      if (origin === cursorOrigin) return
      const cursor = awareness.getLocalState()?.cursor as Cursor | undefined
      if (cursor || this.currentCursor?.fragment === fragment || this.queuedCursor?.fragment === fragment) this.enqueueCursor(fragment, cursor ?? null)
    })
    this.awareness.set(fragment, awareness)
    this.renderCursors()
    return awareness
  }

  setCursors(cursors: Map<string, DocumentCursor>) {
    this.remoteCursors = cursors
    for (const id of this.remoteIds.keys()) {
      if (!cursors.has(id) && ![...this.published.values()].some(entries => entries.has(id))) this.remoteIds.delete(id)
    }
    this.renderCursors()
  }

  private renderCursors() {
    for (const [fragment, awareness] of this.awareness) {
      const seen = this.published.get(fragment) ?? new Map<string, number>()
      this.published.set(fragment, seen)
      for (const sessionId of seen.keys()) {
        const frame = this.remoteCursors.get(sessionId)
        if (frame?.cursor && frame.fragment === fragment && frame.expiresAt > Date.now()) continue
        const id = this.remoteIds.get(sessionId)
        if (id !== undefined) this.writeCursor(awareness, id, null)
        seen.delete(sessionId)
      }
      for (const [sessionId, frame] of this.remoteCursors) {
        if (!frame.cursor || frame.fragment !== fragment || frame.expiresAt <= Date.now() || seen.get(sessionId) === frame.sequence) continue
        let id = this.remoteIds.get(sessionId)
        if (id === undefined) {
          if (this.nextCursorId === this.doc.clientID) this.nextCursorId++
          id = this.nextCursorId++
          this.remoteIds.set(sessionId, id)
        }
        this.writeCursor(awareness, id, { cursor: frame.cursor, user: { name: frame.name, color: frame.color } })
        seen.set(sessionId, frame.sequence)
      }
    }
  }

  private writeCursor(awareness: Awareness, id: number, state: unknown) {
    const packet = createEncoder()
    writeVarUint(packet, 1)
    writeVarUint(packet, id)
    writeVarUint(packet, ++this.cursorClock)
    writeVarString(packet, JSON.stringify(state))
    applyAwarenessUpdate(awareness, toUint8Array(packet), cursorOrigin)
  }

  private enqueueCursor(fragment: string, cursor: Cursor) {
    if (!this.online || this.blocked || !this.writable || (!cursor && this.queuedCursor && this.queuedCursor.fragment !== fragment)) return
    this.queuedCursor = { fragment, cursor }
    if (this.cursorTimer) return
    this.cursorTimer = setTimeout(() => {
      this.cursorTimer = undefined
      if (!this.online || this.blocked || !this.writable || !this.queuedCursor) return
      this.lastCursorAt = Date.now()
      this.currentCursor = this.queuedCursor
      this.queuedCursor = null
      this.socket.volatile.emit('document-awareness', { pageId: this.pageId, ...this.currentCursor })
    }, Math.max(0, 200 - (Date.now() - this.lastCursorAt)))
  }

  private get online() { return !this.disposed && this.socket.connected && Boolean(this.participant) }

  private updateView(view: Partial<CollaborationView>) {
    if (this.disposed) return
    this.view = { ...this.view, ...view }
    this.changed(this.view)
  }

  private onLocalUpdate = (bytes: Uint8Array, origin: unknown, doc: Y.Doc, transaction: Y.Transaction) => {
    if (origin === remoteOrigin || this.disposed || this.blocked || !this.writable) return
    const fragment = this.structure?.fragment ?? [...doc.share].find(([key, type]) =>
      key.startsWith('table:') && transaction.changedParentTypes.has(type))?.[0] ?? BODY_FRAGMENT
    const tableVersion = fragment === BODY_FRAGMENT ? undefined : doc.getMap<number>('table-versions').get(fragment) ?? 0
    const last = this.queue.at(-1)
    if (!this.structure && last && !last.sent && !last.structure && last.fragment === fragment && last.tableVersion === tableVersion) {
      last.updates.push(bytes)
    } else {
      this.queue.push({ pageId: this.pageId, operationId: crypto.randomUUID(), fragment, updates: [bytes], sent: false,
        ...(tableVersion !== undefined && { tableVersion }),
        ...(this.structure && { structure: { expectedRevision: this.structure.expectedRevision } }),
      })
    }
    const status = this.online ? 'pending' : 'offline'
    if (this.view.status !== status) this.updateView({ status })
    this.scheduleFlush(DOCUMENT_SAVE_IDLE_MS)
  }

  private onDelta = (delta: DocumentDelta) => {
    if (delta.pageId !== this.pageId || !this.view.ready || !this.online) return
    try {
      if (delta.revision <= this.revision) return
      this.applyRemote(delta.update)
      if (delta.revision > this.revision + 1) this.requestResync()
      else this.revision = Math.max(this.revision, delta.revision)
    } catch { this.requestResync() }
  }

  private onDisconnect = () => {
    this.currentCursor = null
    this.queuedCursor = null
    if (!this.blocked) this.updateView({ status: 'offline' })
  }

  private onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (this.queue.length || this.view.draft) event.preventDefault()
  }

  private async resume() {
    if (!this.online || this.blocked) return
    try {
      await this.sync()
      if (this.flushTimer === undefined) await this.saveQueued()
    } catch { /* pending edits are retried */ }
  }

  private sync() {
    if (this.syncTask) return this.syncTask
    this.syncTask = this.syncFromServer().finally(() => {
      this.syncTask = null
      if (this.resyncRequested) {
        this.resyncRequested = false
        if (this.online && !this.blocked) void this.sync().catch(() => {})
      }
    })
    return this.syncTask
  }

  private requestResync() {
    if (this.syncTask) this.resyncRequested = true
    else void this.sync().catch(() => {})
  }

  private async syncFromServer() {
    if (!this.online) throw new Error('Conexão indisponível')
    const doc = this.doc
    try {
      const reply = await this.socket.timeout(7000).emitWithAck('document-sync', { pageId: this.pageId, vector: encode(Y.encodeStateVector(this.doc)) })
      if (this.disposed || this.doc !== doc || !this.online || this.blocked) return
      if (!reply.ok) {
        if (reply.reason === 'denied' || reply.reason === 'paused') this.stop(reply.reason)
        throw new Error(reply.reason)
      }
      this.applyRemote(reply.data.update)
      this.revision = Math.max(this.revision, reply.data.revision)
      this.updateView({ ready: true, status: this.queue.length ? 'pending' : this.view.draft ? 'conflict' : 'saved' })
    } catch (error) {
      if (!this.blocked && this.doc === doc) this.updateView({ status: 'offline' })
      throw error
    }
  }

  private scheduleFlush(delay: number) {
    if (this.disposed) return
    clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined
      void this.saveQueued().catch(() => {})
    }, delay)
  }

  async flush(): Promise<void> {
    do {
      clearTimeout(this.flushTimer)
      this.flushTimer = undefined
      await this.saveQueued()
    } while (this.queue.length && !this.disposed)
  }

  private async saveQueued(): Promise<void> {
    if (this.saveTask) return this.saveTask
    if (!this.queue.length) return
    this.saveTask = this.save().finally(() => { this.saveTask = null })
    return this.saveTask
  }

  dismissDraft() {
    this.updateView({ draft: '', ...(this.view.status === 'conflict' && { status: 'saved' as const }) })
  }

  private async save() {
    while (this.queue.length && this.flushTimer === undefined && this.online && this.view.ready && !this.blocked) {
      const pending = this.queue[0]!
      if (pending.updates.length > 1) pending.updates = [Y.mergeUpdates(pending.updates)]
      pending.sent = true
      const { updates, sent: _sent, ...request } = pending
      const reply = await this.socket.timeout(7000).emitWithAck('document-update', { ...request, update: encode(updates[0]!) }).catch(() => null)
      if (this.disposed) return
      if (this.blocked) throw new Error('Gravação pendente')
      if (!reply || (!reply.ok && reply.reason === 'unavailable')) {
        this.updateView({ status: 'offline' })
        this.scheduleFlush(1800)
        throw new Error('Gravação pendente')
      }
      if (!reply.ok) {
        if (reply.reason === 'denied' || reply.reason === 'paused') this.stop(reply.reason)
        else this.recover()
        throw new Error(reply.reason)
      }
      if (reply.data.update) this.applyRemote(reply.data.update)
      this.queue.shift()
      if (!this.queue.length) this.draftBeforeRemote = ''
      if (reply.data.revision > this.revision + 1 || (pending.structure && !reply.data.update)) this.requestResync()
      else this.revision = Math.max(this.revision, reply.data.revision)
      this.updateView({ status: this.queue.length ? 'pending' : this.view.draft ? 'conflict' : 'saved' })
    }
    if (this.queue.length && this.flushTimer === undefined) throw new Error('Gravação pendente')
  }

  async changeStructure(fragment: string, change: () => void) {
    if (!this.online || !this.view.ready || this.blocked || !this.writable || this.structuralTask) return
    this.structuralTask = true
    try {
      await this.flush()
      if (!this.online || !this.view.ready || this.blocked || !this.writable) return
      this.structure = { fragment, expectedRevision: this.revision }
      try { this.doc.transact(change) } finally { this.structure = null }
      await this.flush()
    } finally {
      this.structuralTask = false
    }
  }

  private draft() {
    const text = (node: { text?: string; type?: string; attrs?: Record<string, unknown>; content?: unknown[] }): string => {
      if (node.type === 'mention') return `@{${String(node.attrs?.id ?? '')}}`
      if (node.type === 'hardBreak') return '\n'
      return node.text ?? (node.content ?? []).flat().map(child => text(child as Parameters<typeof text>[0])).join(node.type === 'tableCell' ? '\n' : '')
    }
    return [...new Set(this.queue.map(item => item.fragment))].map(fragment => {
      const content = (yXmlFragmentToProsemirrorJSON(this.doc.getXmlFragment(fragment)).content ?? []).flat()
      return content.flatMap(node => node.type === 'table'
        ? (node.content ?? []).flat().map(row => (row.content ?? []).flat().map(text).join('\t'))
        : [text(node)]).join('\n')
    }).filter(Boolean).join('\n\n')
  }

  private applyRemote(update: string) {
    const tableVersions = this.doc.getMap<number>('table-versions')
    const pending = this.queue.filter(item => item.fragment !== BODY_FRAGMENT)
    const before = pending.length ? this.draft() : ''
    Y.applyUpdate(this.doc, decode(update), remoteOrigin)
    if (before && pending.some(item => (tableVersions.get(item.fragment) ?? 0) !== item.tableVersion || !this.hasTable(item.fragment))) {
      this.draftBeforeRemote ||= before
    }
  }

  private hasTable(fragment: string) {
    const blockId = fragment.slice('table:'.length)
    const body = this.doc.getXmlFragment(BODY_FRAGMENT)
    const tables = body.createTreeWalker(node => node instanceof Y.XmlElement && node.nodeName === 'editableBlock'
      && node.getAttribute('id') === blockId && node.getAttribute('kind') === 'tableRecursive')
    return !tables.next().done
  }

  private stop(status: 'paused' | 'denied') {
    this.blocked = true
    this.updateView({ ready: false, status, draft: this.draftBeforeRemote || this.draft() || this.view.draft })
  }

  private recover() {
    const draft = this.draftBeforeRemote || this.draft() || this.view.draft
    const oldDoc = this.doc
    this.queue = []
    this.draftBeforeRemote = ''
    this.doc = new Y.Doc()
    this.doc.on('update', this.onLocalUpdate)
    for (const awareness of this.awareness.values()) awareness.destroy()
    this.awareness.clear()
    this.remoteIds.clear()
    this.published.clear()
    this.revision = 0
    this.updateView({ ready: false, status: 'conflict', draft, generation: this.view.generation + 1 })
    oldDoc.destroy()
    this.requestResync()
  }

  dispose() {
    if (this.draftKey && (this.queue.length || this.view.draft)) {
      pendingDocuments.set(this.draftKey, { state: Y.encodeStateAsUpdate(this.doc), queue: this.queue, draft: this.view.draft, draftBeforeRemote: this.draftBeforeRemote })
    }
    this.disposed = true
    clearTimeout(this.flushTimer)
    clearTimeout(this.cursorTimer)
    clearInterval(this.poll)
    clearInterval(this.refreshCursor)
    this.socket.off('document-delta', this.onDelta)
    this.socket.off('disconnect', this.onDisconnect)
    window.removeEventListener('beforeunload', this.onBeforeUnload)
    this.doc.destroy()
  }
}
