import { Editor } from '@tiptap/core'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BlockInsertPopover } from './BlockInsertPopover'
import { createEditorExtensions } from './editorExtensions'

let editor: Editor | null = null

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 100))
})

afterEach(() => {
  cleanup()
  editor?.destroy()
  editor = null
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function createEditor() {
  editor = new Editor({
    extensions: createEditorExtensions(),
    content: {
      type: 'doc',
      content: [{
        type: 'blockRow',
        attrs: { id: 'row-1' },
        content: [{
          type: 'blockColumn',
          attrs: { id: 'column-1', span: 100 },
          content: [{
            type: 'editableBlock',
            attrs: { id: 'block-1', kind: 'richText', indent: 0 },
            content: [{
              type: 'paragraph',
              content: [{ type: 'text', text: 'Bloco atual' }],
            }],
          }],
        }],
      }],
    },
  })
  editor.commands.focus('end')
  return editor
}

describe('BlockInsertPopover', () => {
  it('abre por clique e insere o bloco na seleção do editor', () => {
    vi.useFakeTimers()
    const currentEditor = createEditor()
    render(<BlockInsertPopover editor={currentEditor} />)
    const addButton = screen.getByRole('button', { name: 'Novo item' })
    fireEvent.pointerEnter(addButton)
    act(() => vi.advanceTimersByTime(3_000))
    expect(screen.queryByRole('dialog', { name: 'Adicionar bloco' })).toBeNull()

    fireEvent.click(addButton)
    expect(screen.getByRole('dialog', { name: 'Adicionar bloco' })).toBeTruthy()
    expect(currentEditor.state.doc.firstChild?.firstChild?.childCount).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Texto' }))
    expect(currentEditor.state.doc.firstChild?.firstChild?.childCount).toBe(2)
    expect(screen.queryByRole('dialog', { name: 'Adicionar bloco' })).toBeNull()
  })

  it('apresenta cards de bloco em seções, incluindo o link em Mídia', () => {
    render(<BlockInsertPopover editor={createEditor()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Novo item' }))
    const panel = screen.getByRole('dialog', { name: 'Adicionar bloco' })
    expect(within(panel).getAllByRole('button')).toHaveLength(9)
    expect(panel.querySelectorAll('button img')).toHaveLength(8)
    expect(within(panel).queryByRole('button', { name: 'Imagem' })).toBeNull()
    expect(within(within(panel).getByRole('region', { name: 'Mídia' })).getByRole('button', { name: 'Link em card' })).toBeTruthy()
    const customFields = within(panel).getByRole('region', { name: 'Campos personalizados' })
    expect(within(customFields).getByRole('button', { name: 'Tabela recursiva' })).toBeTruthy()
    expect(within(customFields).getByRole('button', { name: 'Calendário recursivo' })).toBeTruthy()
    expect(within(panel).queryByRole('button', { name: 'Formulário' })).toBeNull()
  })

  it('valida o endereço e insere o link em card com título opcional', () => {
    const currentEditor = createEditor()
    render(<BlockInsertPopover editor={currentEditor} />)
    fireEvent.click(screen.getByRole('button', { name: 'Novo item' }))
    fireEvent.click(screen.getByRole('button', { name: 'Link em card' }))
    const address = screen.getByRole('textbox', { name: 'Endereço do link' })
    fireEvent.change(address, { target: { value: 'javascript:alert(1)' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(screen.getByRole('alert').textContent).toBe('Informe um endereço de link válido.')
    fireEvent.change(address, { target: { value: 'example.com/guia' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Título do card (opcional)' }), { target: { value: 'Guia' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    const card = currentEditor.state.doc.firstChild?.firstChild?.lastChild
    expect(card?.firstChild?.toJSON()).toEqual({
      type: 'linkCard',
      attrs: { href: 'https://example.com/guia', title: 'Guia' },
    })
    expect(screen.queryByRole('dialog', { name: 'Adicionar bloco' })).toBeNull()
  })

  it('fecha no segundo clique ou com Escape', () => {
    render(<BlockInsertPopover editor={createEditor()} />)
    const trigger = screen.getByRole('button', { name: 'Novo item' })
    fireEvent.click(trigger)
    fireEvent.click(trigger)
    expect(screen.queryByRole('dialog', { name: 'Adicionar bloco' })).toBeNull()
    fireEvent.click(trigger)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Adicionar bloco' })).toBeNull()
  })
})
