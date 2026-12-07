import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { afterEach, expect, it, vi } from 'vitest'

import { insertBlockFromCatalog } from './blockCatalog'
import { createEditorExtensions } from './editorExtensions'
import { EditorInlineLink } from './editorLinks'

let editor: Editor | undefined

afterEach(() => {
  editor?.destroy()
  vi.restoreAllMocks()
})

it('opens inline links through the hover icon while keeping the clipboard anchor clean', () => {
  editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit.configure({ link: { openOnClick: false } }), EditorInlineLink],
    content: '<p>Guia</p>',
  })
  editor.commands.setTextSelection({ from: 1, to: 5 })
  editor.commands.setLink({ href: 'https://example.com/guia' })
  const anchor = editor.view.dom.querySelector('a')
  const icon = anchor?.querySelector('.cubs-editor-link-icon')
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  expect(anchor?.textContent).toBe('Guia')
  expect(icon).toBeTruthy()
  anchor?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  expect(open).not.toHaveBeenCalled()
  icon?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  expect(open).toHaveBeenCalledWith('https://example.com/guia', '_blank', 'noopener,noreferrer')
  expect(editor.getHTML()).toContain('>Guia</a>')
  expect(editor.getHTML()).not.toContain('cubs-editor-link-icon')
})

it('round-trips the card through HTML and places a text block after it with Enter', () => {
  editor = new Editor({ extensions: createEditorExtensions() })
  expect(insertBlockFromCatalog(editor, 'link-card', { href: 'https://example.com/guia', title: 'Guia' })).toBe(true)
  const card = editor.state.doc.firstChild?.firstChild?.firstChild
  expect(card?.attrs.kind).toBe('linkCard')
  expect(card?.firstChild?.attrs.title).toBe('Guia')
  const html = editor.getHTML()
  editor.commands.setContent(html)
  expect(editor.state.doc.firstChild?.firstChild?.firstChild?.toJSON()).toEqual(card?.toJSON())
  editor.commands.setNodeSelection(2)
  editor.commands.keyboardShortcut('Enter')
  expect(editor.state.doc.firstChild?.firstChild?.lastChild?.attrs.kind).toBe('richText')
})
