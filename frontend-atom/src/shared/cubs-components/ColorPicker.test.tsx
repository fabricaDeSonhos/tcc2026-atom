import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ColorGrid } from './ColorGrid'
import { ColorPicker } from './ColorPicker'

afterEach(cleanup)

describe('ColorPicker', () => {
  it('abre uma grade compacta (opções do select / colunas do kanban) e confirma a cor', async () => {
    const onPick = vi.fn()
    render(<ColorPicker label="Cor da opção" value="blue" onPick={onPick} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cor da opção' }))
    const swatch = await screen.findByRole('button', { name: 'orange' })
    expect(swatch.className).toContain('size-6')
    expect(swatch.className).not.toContain('size-11')
    expect(swatch.parentElement?.className).toContain('grid-cols-[repeat(4,1.5rem)]')

    fireEvent.click(swatch)
    expect(onPick).toHaveBeenCalledWith('orange')
  })
})

describe('ColorGrid', () => {
  it('mantém as amostras grandes por padrão (telas de configuração)', () => {
    render(<ColorGrid label="Cor do tema" options={[{ value: 'blue', label: 'Azul', color: '#00f' }]} value="blue" onPick={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Azul' }).className).toContain('size-11')
  })
})
