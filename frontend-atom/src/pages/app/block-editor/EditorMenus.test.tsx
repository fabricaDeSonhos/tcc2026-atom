import { act, render, screen } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { expect, it, vi } from 'vitest'

import { EditorMenus } from './EditorMenus'

it('uses the replacement editor selection to show the formatting menu', async () => {
  const previous = new Editor({ extensions: [StarterKit], content: '<pre><code>const x = 1</code></pre>' })
  const current = new Editor({ extensions: [StarterKit], content: '<p>Texto formatável</p><pre><code>const x = 1</code></pre>' })
  vi.spyOn(current.view, 'coordsAtPos').mockReturnValue({ top: 50, bottom: 70, left: 30, right: 100 })
  const menu = render(<EditorMenus editor={previous} />)
  try {
    menu.rerender(<EditorMenus editor={current} />)
    await act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))

    await act(async () => { current.commands.setTextSelection({ from: 1, to: 6 }) })
    expect(await screen.findByRole('button', { name: 'Ênfase' })).toBeTruthy()

    await act(async () => { current.commands.setTextSelection(1) })
    expect(screen.queryByRole('button', { name: 'Ênfase' })).toBeNull()

    const codeStart = current.state.doc.firstChild!.nodeSize + 1
    await act(async () => { current.commands.setTextSelection({ from: codeStart, to: codeStart + 5 }) })
    expect(screen.queryByRole('button', { name: 'Ênfase' })).toBeNull()
  } finally {
    menu.unmount()
    current.destroy()
    previous.destroy()
  }
})
