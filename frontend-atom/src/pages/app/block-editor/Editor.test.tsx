import { act, cleanup, fireEvent, render as testingRender, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Editor } from './Editor'
import { BLOCK_DRAG_ACTIVATION_CONSTRAINT } from './editorDndConfig'
import { ModalProvider } from '@/contexts/ModalContext'
import { BlockCommentsContext } from '../chat/BlockCommentsContext'

const render = (ui: ReactElement) => testingRender(ui, { wrapper: ModalProvider })

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('block editor interactions', () => {
  it.each([false, true])('marks only blocks with comments and opens their thread (readOnly=%s)', async (readOnly) => {
    const open = vi.fn()
    const content = {
      type: 'doc',
      content: ['with-comment', 'empty-thread'].map(id => ({
        type: 'blockRow', attrs: { id: 'row-' + id }, content: [{
          type: 'blockColumn', attrs: { id: 'column-' + id, span: 100 }, content: [{
            type: 'editableBlock', attrs: { id, kind: 'richText' }, content: [{ type: 'paragraph' }],
          }],
        }],
      })),
    }
    const editor = (commentedBlocks: Set<string>) => <BlockCommentsContext.Provider value={{ open, commentedBlocks }}>
      <Editor content={content} readOnly={readOnly} />
    </BlockCommentsContext.Provider>
    const { rerender } = render(editor(new Set()))
    expect(screen.queryByRole('button', { name: 'Abrir comentários' })).toBeNull()
    rerender(editor(new Set(['with-comment'])))

    const marker = await screen.findByRole('button', { name: 'Abrir comentários' })
    expect(marker.closest('[data-block-id]')?.getAttribute('data-block-id')).toBe('with-comment')
    fireEvent.click(marker)
    expect(open).toHaveBeenCalledExactlyOnceWith('with-comment')
  })

  it('returns focus and the empty-line hint after inserting from the block library', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 360, 100))
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const { container } = render(<Editor />)
    fireEvent.click(await screen.findByRole('button', { name: 'Novo item' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Texto' }))
    await waitFor(() => {
      expect(document.activeElement).toBe(container.querySelector('.ProseMirror'))
      expect(container.querySelectorAll('p[data-placeholder]')).toHaveLength(1)
    })
  })

  it('vincula os campos ao botão Flow e remove o conjunto pela alça do botão', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 360, 100))
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const submit = vi.fn().mockResolvedValue(undefined)
    const formSource = {
      columns: [
        { id: 'title', key: 'title' as const, type: 'text' as const, title: 'Nome' },
        { id: 'flow', type: 'flow' as const, title: 'Flow' },
      ],
      views: {
        formId: {
          name: 'Cadastro',
          view: 'form' as const,
          urlKey: { key: 'cadastro', aliases: [] },
          filters: { version: 2 as const, updatedAt: null, clauses: [], groupBy: [], passthrough: [] },
          form: { version: 1 as const, flowColumnId: 'flow', submitButton: { label: 'Enviar cadastro', icon: 'lucide:clipboard-check' as const } },
          orderedHeaderCols: ['title', 'flow'],
        },
      },
      lockedColumnKeys: new Set<string>(),
      labels: {},
      loadRelationOptions: vi.fn(),
      submit,
    }
    const { container } = render(<Editor formSource={formSource} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Novo item' }))
    fireEvent.click(screen.getByRole('button', { name: 'Formulário' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cadastro' })))

    const input = await screen.findByRole('textbox', { name: 'Nome' })
    const block = input.closest('[data-block-kind="form"]')
    const submitButton = screen.getByRole('button', { name: 'Enviar cadastro' })
    const submitBlock = submitButton.closest('[data-block-kind="formSubmit"]')
    expect(submitBlock).not.toBeNull()
    expect((submitButton as HTMLButtonElement).form).toBe(block?.querySelector('form'))
    expect(block?.closest('.node-editableBlock')?.nextElementSibling?.querySelector('[data-block-kind="formSubmit"]')).toBe(submitBlock)
    fireEvent.change(input, { target: { value: 'Ana' } })
    fireEvent.click(submitButton)
    await waitFor(() => expect(submit).toHaveBeenCalledExactlyOnceWith('formId', {
      clientRequestId: expect.any(String),
      fields: [{ key: 'title', value: 'Ana' }],
    }))

    fireEvent.click(screen.getByRole('button', { name: 'Arrastar botão do Flow' }))
    expect(screen.queryByRole('menuitem', { name: 'Editar texto antes do envio' })).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Largura completa' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar cadastro' }).classList.contains('w-full')).toBe(true))
    fireEvent.click(screen.getByRole('switch', { name: 'Largura completa' }))
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Centralizar' })))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar cadastro' }).parentElement?.classList.contains('justify-center')).toBe(true))

    fireEvent.click(screen.getByRole('button', { name: 'Arrastar botão do Flow' }))
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Excluir bloco de formulário' })))
    await waitFor(() => {
      expect(container.querySelector('[data-block-kind="form"]')).toBeNull()
      expect(container.querySelector('[data-block-kind="formSubmit"]')).toBeNull()
      expect(screen.queryByRole('textbox', { name: 'Nome' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Enviar cadastro' })).toBeNull()
      expect(container.querySelector('[data-block-kind="richText"]')).not.toBeNull()
    })
  })

  it('converte a anotação antiga em bloco de Texto editável e preserva a formatação', async () => {
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const originalRangeRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects')
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true, value: () => [new DOMRect(0, 0, 350, 20)],
    })
    try {
      const { container } = render(<Editor content={{ type: 'doc', content: [{ type: 'blockRow', attrs: { id: 'row' }, content: [{
        type: 'blockColumn', attrs: { id: 'column' }, content: [{ type: 'editableBlock', attrs: { id: 'body', kind: 'form', formViewId: 'view' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Revise a resposta', marks: [{ type: 'bold' }] }] }],
        }],
      }] }] }} />)

      const text = await screen.findByText('Revise a resposta')
      expect(text.tagName).toBe('STRONG')
      const blocks = () => [...container.querySelectorAll('[data-editor-block]')].map((block) => block.getAttribute('data-block-kind'))
      await waitFor(() => expect(blocks()).toEqual(['form', 'richText', 'formSubmit']))
      const body = container.querySelector('[data-block-kind="form"]')!
      fireEvent.click(body.querySelector('.cubs-editor-drag-handle')!)
      fireEvent.click(screen.getByRole('menuitem', { name: 'Excluir bloco de formulário' }))
      await waitFor(() => expect(blocks()).toEqual(['richText']))
      expect(screen.getByText('Revise a resposta')).toBeTruthy()
    } finally {
      if (originalRangeRects) Object.defineProperty(Range.prototype, 'getClientRects', originalRangeRects)
      else Reflect.deleteProperty(Range.prototype, 'getClientRects')
    }
  })
  it('uses the PageShell width and opens the block menu with a simple click', async () => {
    const { container } = render(<Editor />)
    const dragHandle = await screen.findByRole('button', { name: 'Arrastar bloco' })
    const editorShell = container.querySelector('.cubs-editor')

    expect(editorShell?.className).toContain('w-full')
    expect(editorShell?.className).not.toContain('px-5')
    expect(container.querySelector('p[data-placeholder]')).not.toBeNull()
    fireEvent.focus(container.querySelector('.ProseMirror')!)
    expect(
      container.querySelector('p[data-placeholder]')?.getAttribute('data-placeholder'),
    ).toBe('Digite ou use @ para mencionar uma página ou membro')
    fireEvent.blur(container.querySelector('.ProseMirror')!)
    expect(container.querySelector('p[data-placeholder]')).not.toBeNull()

    fireEvent.click(dragHandle)

    expect(screen.getByRole('menu')).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: /Distribuir igualmente/ })).toBeTruthy()
  })

  it('does not show the mention hint for a non-empty rich-text paragraph', async () => {
    const { container } = render(<Editor content={{
      type: 'doc',
      content: [{
        type: 'blockRow', attrs: { id: 'row-1' }, content: [{
          type: 'blockColumn', attrs: { id: 'column-1', span: 100 }, content: [{
            type: 'editableBlock', attrs: { id: 'block-1', kind: 'richText', indent: 0 },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Conteúdo' }] }],
          }],
        }],
      }],
    }} />)

    await waitFor(() => {
      expect(container.querySelector('p')?.textContent).toBe('Conteúdo')
      expect(container.querySelector('p[data-placeholder]')).toBeNull()
    })
  })

  it('requires a short hold before starting block drag-and-drop', () => {
    expect(BLOCK_DRAG_ACTIVATION_CONSTRAINT).toEqual({
      delay: 350,
      tolerance: 6,
    })
  })

  it('keeps the original block in its layout without a card placeholder and cancels without changes', async () => {
    const onChange = vi.fn()
    const { container } = render(<Editor onChange={onChange} />)
    const handle = await screen.findByRole('button', { name: 'Arrastar bloco' })
    const block = handle.closest<HTMLElement>('[data-editor-block]')!
    vi.spyOn(block, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 60))
    const pointerDown = new MouseEvent('pointerdown', {
      bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 10, clientY: 10,
    })
    Object.defineProperties(pointerDown, { isPrimary: { value: true }, pointerId: { value: 1 } })
    fireEvent(handle, pointerDown)
    await waitFor(() => expect(container.querySelector('.cubs-editor-drag-preview')).not.toBeNull())
    expect(block.classList.contains('is-dragging')).toBe(true)
    expect(block.querySelector('[data-drag-placeholder]')).toBeNull()
    expect(block.querySelector('.cubs-editor-block-content')).not.toBeNull()
    expect(block.style.width).toBe('')
    expect(block.style.height).toBe('')
    expect(block.style.transform).toBe('')
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
    await waitFor(() => expect(container.querySelector('.cubs-editor-drag-preview')).toBeNull())
    expect(block.querySelector('[data-drag-placeholder]')).toBeNull()
    expect(block.style.width).toBe('')
    expect(block.style.height).toBe('')
    expect(onChange).not.toHaveBeenCalled()
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 60))
  })

  it.each([
    { target: 'row-drop-indicator.is-after', x: 160, y: 178, layout: [[['b'], ['c']], [['a']]] },
    { target: 'column-drop-indicator.is-left', x: 0, y: 150, layout: [[['a'], ['b'], ['c']]] },
    { target: 'column-drop-indicator.is-between', x: 144, y: 150, layout: [[['b'], ['a'], ['c']]] },
    { target: 'column-drop-indicator.is-right:not(.is-between)', x: 320, y: 150, layout: [[['b'], ['c'], ['a']]] },
    { target: 'item-drop-indicator.is-after', x: 70, y: 164, layout: [[['b', 'a'], ['c']]] },
  ])('highlights and commits one drop on $target', async ({ target, x, y, layout }) => {
    const onChange = vi.fn()
    const { container } = render(<Editor onChange={onChange} content={{
      type: 'doc',
      content: [['a'], ['b', 'c']].map((ids) => ({
        type: 'blockRow', attrs: { id: `row-${ids[0]}` },
        content: ids.map((id) => ({
          type: 'blockColumn', attrs: { id: `col-${id}`, span: 100 / ids.length },
          content: [{
            type: 'editableBlock', attrs: { id, kind: 'richText', indent: 0 },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: id }] }],
          }],
        })),
      })),
    }} />)
    const handles = await screen.findAllByRole('button', { name: 'Arrastar bloco' })
    const targetRow = container.querySelector('[data-row-id="row-b"]')!
    expect(targetRow.querySelectorAll('.cubs-editor-column-drop-indicator')).toHaveLength(3)
    expect(targetRow.querySelector('.is-between > [role="separator"]')).not.toBeNull()
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const row = this.closest('[data-row-id]')
      const top = row === targetRow ? 120 : 0
      const rightColumn = this.closest('[data-column-id="col-c"]')
      const left = rightColumn ? 176 : 0
      const width = top ? 144 : 320
      if (this.matches('.cubs-editor-row-drop-indicator.is-before')) return new DOMRect(0, top - 5, 320, 10)
      if (this.matches('.cubs-editor-row-drop-indicator.is-after')) return new DOMRect(0, top + 55, 320, 10)
      if (this.matches('.cubs-editor-item-drop-indicator.is-before')) return new DOMRect(left, top, width, 25)
      if (this.matches('.cubs-editor-item-drop-indicator.is-after')) return new DOMRect(left, top + 35, width, 25)
      if (this.matches('.cubs-editor-column-drop-indicator.is-left')) return new DOMRect(-8, top, 16, 60)
      if (this.matches('.cubs-editor-column-drop-indicator.is-between')) return new DOMRect(136, top, 16, 60)
      if (this.matches('.cubs-editor-column-drop-indicator.is-right')) return new DOMRect(312, top, 16, 60)
      if (this.matches('[data-editor-block]')) return new DOMRect(left, top, width, 60)
      return originalRect.call(this)
    })
    const pointerDown = new MouseEvent('pointerdown', {
      bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 10, clientY: 10,
    })
    Object.defineProperties(pointerDown, { isPrimary: { value: true }, pointerId: { value: 1 } })
    fireEvent(handles[0], pointerDown)
    await waitFor(() => expect(container.querySelector('.cubs-editor-drag-preview')).not.toBeNull())
    fireEvent(document, new MouseEvent('pointermove', {
      bubbles: true, cancelable: true, buttons: 1, clientX: x, clientY: y,
    }))
    await waitFor(() => expect(targetRow.querySelector(`.cubs-editor-${target}[data-editor-drop-active]`)).not.toBeNull())
    expect(container.querySelectorAll('[data-editor-drop-active]')).toHaveLength(1)
    const indicator = container.querySelector<HTMLElement>('[data-editor-drop-active]')!
    expect(indicator.style.width).toBe('')
    expect(indicator.style.height).toBe('')
    fireEvent(document, new MouseEvent('pointerup', {
      bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y,
    }))
    const readLayout = () => Array.from(container.querySelectorAll('[data-row-id]'), (row) =>
      Array.from(row.querySelectorAll('[data-column-id]'), (column) =>
        Array.from(column.querySelectorAll('[data-block-id]'), (block) => block.getAttribute('data-block-id')),
      ),
    )
    await waitFor(() => expect(readLayout()).toEqual(layout))
    await waitFor(() => expect(onChange).toHaveBeenCalledOnce())
    expect(container.querySelector('[data-editor-drop-active]')).toBeNull()
    expect(container.querySelector('[data-drag-placeholder]')).toBeNull()
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 60))
  })
})
