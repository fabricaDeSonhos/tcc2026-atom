import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { Editor as TiptapEditor } from '@tiptap/core'
import { fromBase64, toBase64 } from 'lib0/buffer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { ModalProvider } from '@/contexts/ModalContext'
import { PageCollaboration, type CollaborationView } from '@/services/PageCollaboration'
import type { CubsSocket } from '@/services/SocketService'
import type { DocumentOperation } from '@/services/realtime-contract-v1'
import { Editor } from './Editor'

const user = { userId: 'ana', name: 'Ana', color: '#1D4ED8' }
const peer = { userId: 'bruno', name: 'Bruno', color: '#7E22CE' }

function element(name: string, attributes: Record<string, string> = {}, children: (Y.XmlElement | Y.XmlText)[] = []) {
  const node = new Y.XmlElement(name)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  node.insert(0, children)
  return node
}

function paragraph(value: string) {
  const text = new Y.XmlText()
  text.insert(0, value)
  return element('paragraph', {}, [text])
}

function documentState() {
  const doc = new Y.Doc()
  const text = element('editableBlock', { id: 'block', kind: 'richText' }, [paragraph('Texto')])
  const table = element('editableBlock', { id: 'recursive', kind: 'tableRecursive' }, [paragraph('')])
  doc.getXmlFragment('body').insert(0, [element('blockRow', { id: 'row' }, [element('blockColumn', { id: 'column' }, [text, table])])])
  doc.getXmlFragment('table:recursive').insert(0, [element('table', {}, [element('tableRow', { id: 'row-one', mode: 'static' }, [
    element('tableCell', { id: 'cell-one' }, [paragraph('Célula')]),
  ])])])
  return doc
}

function createSession(doc: Y.Doc) {
  const events = new Map<string, (...args: never[]) => void>()
  let revision = 1
  const queued: DocumentOperation[] = []
  let result = 'saved'
  const emitWithAck = vi.fn(async (event: string, payload: DocumentOperation) => {
    if (event === 'document-sync') return { ok: true, data: { pageId: 'page', revision, update: toBase64(Y.encodeStateAsUpdate(doc)) } }
    queued.push(payload)
    if (result !== 'saved') return { ok: false, reason: result }
    return { ok: true, data: { revision: ++revision } }
  })
  const socket = {
    connected: true,
    on: (event: string, listener: (...args: never[]) => void) => events.set(event, listener),
    off: (event: string) => events.delete(event),
    timeout: () => ({ emitWithAck }),
    volatile: { emit: vi.fn() },
  }
  const changes = vi.fn<(view: CollaborationView) => void>()
  const collaboration = new PageCollaboration(socket as unknown as CubsSocket, 'page', changes)
  collaboration.setParticipant(user, false)
  return { collaboration, changes, queued, result: (value: string) => { result = value }, socket, events }
}

afterEach(cleanup)

describe('collaborative Tiptap editor', () => {
  it('applies typing immediately and sends one update after the last edit without blurring', async () => {
    const source = documentState()
    const { collaboration, changes, queued } = createSession(source)
    try {
      await waitFor(() => expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true, status: 'saved' })))
      const view = render(<ModalProvider><Editor collaboration={collaboration} /></ModalProvider>)
      const element = await screen.findByRole('textbox', { name: 'Editor modular de conteúdo' })
      const { editor } = element as HTMLElement & { editor: TiptapEditor }
      vi.useFakeTimers()

      await act(async () => {
        element.focus()
        editor.commands.setTextSelection(9)
        editor.commands.insertContent(' A')
        await vi.advanceTimersByTimeAsync(400)
        editor.commands.insertContent('B')
        await vi.advanceTimersByTimeAsync(599)
      })
      expect(view.container.textContent).toContain('Texto AB')
      expect(document.activeElement).toBe(element)
      expect(queued).toHaveLength(0)

      await act(async () => vi.advanceTimersByTimeAsync(1))
      expect(queued).toHaveLength(1)
      Y.applyUpdate(source, fromBase64(queued[0]!.update))
      expect(source.getXmlFragment('body').toString()).toContain('Texto AB')
      view.unmount()
      // Flush Yjs awareness callbacks queued by unmount before restoring real timers.
      await vi.advanceTimersByTimeAsync(0)
    } finally {
      vi.useRealTimers()
      collaboration.dispose()
      source.destroy()
    }
  })

  it('mounts both synced fragments, saves a table edit and displays a named cursor', async () => {
    const source = documentState()
    const { collaboration, changes, queued } = createSession(source)
    try {
      await waitFor(() => expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true, status: 'saved' })))
      const view = render(<ModalProvider><Editor collaboration={collaboration} /></ModalProvider>)
      const table = await screen.findByRole('table', { name: 'Tabela recursiva' })
      expect(table.textContent).toContain('Célula')
      const nested = (table.closest('.ProseMirror') as HTMLElement & { editor: TiptapEditor }).editor
      await act(async () => { nested.commands.setTextSelection(5); nested.commands.insertContent(' edição'); await collaboration.flush() })
      expect(queued).toHaveLength(1)
      expect(queued[0]).toMatchObject({ fragment: 'table:recursive', tableVersion: 0 })

      const body = collaboration.doc.getXmlFragment('body')
      const block = ((body.get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlElement
      const text = (block.get(0) as Y.XmlElement).get(0) as Y.XmlText
      const position = Y.createRelativePositionFromTypeIndex(text, 2)
      await act(async () => collaboration.setCursors(new Map([['remote-tab', {
        ...peer, sessionId: 'remote-tab', sequence: 1, fragment: 'body', cursor: { anchor: position, head: position }, expiresAt: Date.now() + 30_000,
      }]])))
      await waitFor(() => expect(view.container.querySelector('.collaboration-carets__label')?.textContent).toBe('Bruno'))
      view.unmount()
    } finally { collaboration.dispose(); source.destroy() }
  })

  it('reuses the operation after a transient error and preserves a rejected table draft', async () => {
    const source = documentState()
    const fixture = createSession(source)
    const { collaboration, changes, queued } = fixture
    try {
      await waitFor(() => expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true })))
      const doc = collaboration.doc
      const table = doc.getXmlFragment('table:recursive').get(0) as Y.XmlElement
      const cell = (table.get(0) as Y.XmlElement).get(0) as Y.XmlElement
      const text = (cell.get(0) as Y.XmlElement).get(0) as Y.XmlText
      text.insert(0, 'Edição pendente ')
      fixture.result('unavailable')
      await expect(collaboration.flush()).rejects.toThrow('pendente')
      const tableSource = source.getXmlFragment('table:recursive').get(0) as Y.XmlElement
      const vector = Y.encodeStateVector(source)
      source.transact(() => {
        tableSource.delete(0, 1)
        tableSource.insert(0, [element('tableRow', { id: 'replacement', mode: 'static' }, [element('tableCell', { id: 'new-cell' }, [paragraph('Versão remota')])])])
        source.getMap('table-versions').set('table:recursive', 1)
      })
      fixture.events.get('document-delta')?.({ pageId: 'page', revision: 2, update: toBase64(Y.encodeStateAsUpdate(source, vector)) } as never)
      fixture.result('conflict')
      await expect(collaboration.flush()).rejects.toThrow('conflict')
      expect(queued[0]?.operationId).toBe(queued[1]?.operationId)
      await waitFor(() => expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ draft: expect.stringContaining('Edição pendente') })))
      expect(collaboration.doc).not.toBe(doc)
    } finally { collaboration.dispose(); source.destroy() }
  })
})
