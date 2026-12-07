import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ConfirmationModalContent } from './ConfirmationModalContent'

afterEach(cleanup)

const renderConfirmation = () => {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(<ConfirmationModalContent question="Deseja mover para lixeira os 3 itens selecionados?"
    confirmLabel="Sim" cancelLabel="Não" onConfirm={onConfirm} onCancel={onCancel} />)
  return { onConfirm, onCancel }
}

describe('ConfirmationModalContent', () => {
  it('alinha à direita com "Sim" (vermelho, filled) e "Não" (text) na ponta, focado por padrão', () => {
    renderConfirmation()
    expect(screen.getByText('Deseja mover para lixeira os 3 itens selecionados?')).toBeTruthy()
    const yes = screen.getByRole('button', { name: 'Sim' })
    const no = screen.getByRole('button', { name: 'Não' })
    expect(yes.parentElement?.className).toContain('justify-end')
    expect([...yes.parentElement!.children]).toEqual([yes, no])
    expect(document.activeElement).toBe(no)
  })

  it('"Sim" confirma e "Não" cancela', () => {
    const { onConfirm, onCancel } = renderConfirmation()
    fireEvent.click(screen.getByRole('button', { name: 'Não' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sim' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
