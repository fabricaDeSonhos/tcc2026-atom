import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HeaderCol } from '../types'
import { GridView } from './GridView'

afterEach(() => cleanup())

const titleColumn = { id: 'page_title', key: 'title' as const, title: 'Título', type: 'text' as const }
const statusColumn = { id: 'status', title: 'Status', type: 'text' as const }
const row = (value: string | null | undefined) => ({
  id: 'page-1',
  cells: { page_title: { value }, status: { value: 'Ativa' } },
})

describe('GridView — título discreto', () => {
  it.each(['', null, undefined])('mostra Sem Título para %s sem usar outra propriedade como título', (value) => {
    render(<GridView columns={[statusColumn, titleColumn]} rows={[row(value)]} tileSize="medium" onOpenRow={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Sem Título' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Abrir Sem Título' })).not.toBeNull()
    expect(screen.getByText('Ativa')).not.toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('salva apenas no blur, usa a coluna sintética e deixa o placeholder fora do valor', () => {
    const onCellChange = vi.fn()
    const initial = row('')
    render(<GridView columns={[statusColumn, titleColumn]} rows={[initial]} tileSize="medium" onCellChange={onCellChange} />)
    const input = screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement
    expect(input.value).toBe('')
    expect(input.placeholder).toBe('Sem Título')
    act(() => input.focus())
    fireEvent.change(input, { target: { value: '  Meu projeto  ' } })
    expect(onCellChange).not.toHaveBeenCalled()
    fireEvent.blur(input)
    expect(onCellChange).toHaveBeenCalledExactlyOnceWith({ rowId: 'page-1', columnId: 'page_title', value: 'Meu projeto', previousValue: '' })
  })

  it('Enter confirma, limpar salva null e Escape descarta sem escrever', () => {
    const onCellChange = vi.fn()
    render(<GridView columns={[titleColumn]} rows={[row('Projeto')]} tileSize="large" onCellChange={onCellChange} />)
    const input = screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement
    act(() => input.focus())
    fireEvent.change(input, { target: { value: 'Rascunho' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onCellChange).not.toHaveBeenCalled()
    expect(input.value).toBe('Projeto')
    act(() => input.focus())
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCellChange).toHaveBeenCalledExactlyOnceWith({ rowId: 'page-1', columnId: 'page_title', value: null, previousValue: 'Projeto' })
  })

  it('mantém o fluxo de abrir separado da edição e respeita o bloqueio do título', () => {
    const onCellChange = vi.fn()
    const onOpenRow = vi.fn()
    const current = row('Projeto')
    const { rerender } = render(<GridView columns={[titleColumn]} rows={[current]} tileSize="small" onCellChange={onCellChange} onOpenRow={onOpenRow} />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Projeto' }))
    expect(onOpenRow).toHaveBeenCalledExactlyOnceWith(current)
    expect(onCellChange).not.toHaveBeenCalled()
    rerender(<GridView columns={[titleColumn]} rows={[current]} tileSize="small" onCellChange={onCellChange} lockedColumnKeys={new Set(['title'])} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Projeto' })).not.toBeNull()
  })

  it('formata datetime e confina o conteúdo ao card', () => {
    const dateColumn = { id: 'starts_at', title: 'Início com um nome muito longo', type: 'date' as const }
    const current = {
      id: 'page-1',
      cells: {
        page_title: { value: 'Projeto' },
        starts_at: { value: '2026-09-04T14:30:00.000Z' },
      },
    }
    const { container } = render(<GridView columns={[titleColumn, dateColumn]} rows={[current]} tileSize="small" />)

    expect(screen.getByText('04/09/2026 14:30')).not.toBeNull()
    expect(screen.queryByText('2026-09-04T14:30:00.000Z')).toBeNull()
    expect(container.querySelector('[data-list-row="page-1"]')?.className).toContain('overflow-hidden')
    expect(screen.getByText('04/09/2026 14:30').closest('dd')?.className).toContain('truncate')
  })

  it('exibe somente as propriedades selecionadas, na ordem configurada', () => {
    const ownerColumn = { id: 'owner', title: 'Responsável', type: 'text' as const }
    const current = {
      id: 'page-1',
      cells: {
        page_title: { value: 'Projeto' },
        status: { value: 'Ativa' },
        owner: { value: 'Marina' },
      },
    }
    const { rerender } = render(<GridView columns={[titleColumn, statusColumn, ownerColumn]} rows={[current]} tileSize="medium" propertyIds={['owner']} />)

    expect(screen.getByText('Marina')).not.toBeNull()
    expect(screen.queryByText('Ativa')).toBeNull()

    rerender(<GridView columns={[titleColumn, statusColumn, ownerColumn]} rows={[current]} tileSize="medium" propertyIds={[]} />)
    expect(screen.queryByText('Marina')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Projeto' })).not.toBeNull()
  })

  it('exibe as opções da seleção múltipla no card sem mostrar IDs nem opções apagadas', () => {
    const tagsColumn: HeaderCol = {
      id: 'tags', title: 'Tags', type: 'multi-select', options: [
        { id: 'tag-urgent', label: 'Urgente', color: 'red' },
        { id: 'tag-review', label: 'Revisão', color: 'blue' },
      ],
    }
    render(<GridView columns={[titleColumn, tagsColumn]} rows={[
      { id: 'page-1', cells: { page_title: { value: 'Projeto' }, tags: { value: ['tag-urgent', 'tag-review', 'tag-deleted'] } } },
      { id: 'page-2', cells: { page_title: { value: 'Outro projeto' }, tags: { value: [] } } },
    ]} tileSize="small" />)

    const [taggedCard, emptyCard] = screen.getAllByRole('article')
    expect(within(taggedCard).getByText('Urgente')).toBeTruthy()
    expect(within(taggedCard).getByText('Revisão')).toBeTruthy()
    expect(taggedCard.textContent).not.toContain('tag-')
    expect(within(emptyCard).queryByText('Tags')).toBeNull()
  })

  it('adota o título remoto, cancela o rascunho e não grava por cima no blur', () => {
    const onCellChange = vi.fn()
    const onCellEditConflict = vi.fn()
    const { rerender } = render(<GridView columns={[titleColumn]} rows={[row('Projeto')]} tileSize="medium" onCellChange={onCellChange} onCellEditConflict={onCellEditConflict} />)
    const input = screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement
    act(() => input.focus())
    fireEvent.change(input, { target: { value: 'Meu rascunho' } })
    rerender(<GridView columns={[titleColumn]} rows={[row('Título remoto')]} tileSize="medium" onCellChange={onCellChange} onCellEditConflict={onCellEditConflict} />)
    expect(input.value).toBe('Título remoto')
    fireEvent.blur(input)
    expect(onCellChange).not.toHaveBeenCalled()
    expect(onCellEditConflict).toHaveBeenCalledExactlyOnceWith({ rowId: 'page-1', columnId: 'page_title', columnTitle: 'Título', value: 'Título remoto', displayValue: 'Título remoto' })
  })
})

describe('GridView — ações dos cards', () => {
  it('oferece as mesmas ações com clique direito e exige confirmação para mover um card à lixeira', () => {
    const current = row('Projeto')
    const onEditRow = vi.fn()
    const onDeleteRow = vi.fn()
    render(<GridView columns={[titleColumn]} rows={[current]} tileSize="medium" onEditRow={onEditRow} onDeleteRow={onDeleteRow} />)

    const card = screen.getByRole('article')
    expect(fireEvent.contextMenu(card, { clientX: 80, clientY: 120 })).toBe(false)
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Editar', 'Selecionar', 'Mover para lixeira'])
    expect(screen.getByRole('separator').nextElementSibling).toBe(screen.getByRole('menuitem', { name: 'Mover para lixeira' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Editar' }))
    expect(onEditRow).toHaveBeenCalledExactlyOnceWith(current)

    fireEvent.contextMenu(card)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Mover para lixeira' }))
    expect(onDeleteRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Confirmar mover para lixeira' }))
    expect(onDeleteRow).toHaveBeenCalledExactlyOnceWith(current.id)
  })

  it('sincroniza a seleção do menu com os checkboxes e envia os cards selecionados em lote', async () => {
    const first = row('Projeto')
    const second = { ...row('Planejamento'), id: 'page-2' }
    const onSelectionChange = vi.fn()
    const onDeleteRows = vi.fn()
    const onConfirmRowsTrash = vi.fn(async () => true)
    const props = { columns: [titleColumn], tileSize: 'medium' as const, onDeleteRows, onConfirmRowsTrash, onSelectionChange, onOpenRow: vi.fn() }
    const { rerender } = render(<GridView {...props} rows={[first, second]} />)

    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Abrir Projeto' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ações da página: Projeto' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Selecionar' }))
    expect(screen.queryByRole('button', { name: 'Ações da página: Projeto' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir Projeto' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Selecionar todos' }).getAttribute('aria-checked')).toBe('mixed')
    expect(screen.getByRole('checkbox', { name: 'Selecionar Projeto', checked: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Planejamento' }))
    expect(onSelectionChange).toHaveBeenLastCalledWith(['page-1', 'page-2'])

    expect(screen.getByRole('button', { name: 'Enviar para lixeira (2)' }).textContent).toBe('Enviar para lixeira (2)')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para lixeira (2)' }))
    expect(onConfirmRowsTrash).toHaveBeenCalledExactlyOnceWith(2)
    await waitFor(() => expect(onDeleteRows).toHaveBeenCalledExactlyOnceWith(['page-1', 'page-2']))

    rerender(<GridView {...props} rows={[second]} />)
    expect(onSelectionChange).toHaveBeenLastCalledWith(['page-2'])
    fireEvent.contextMenu(screen.getByRole('article'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Desmarcar' }))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Abrir Planejamento' })).toBeTruthy()
    expect(onSelectionChange).toHaveBeenLastCalledWith([])
  })

describe('GridView — agrupamento', () => {
  const columns: HeaderCol[] = [titleColumn, statusColumn]
  const rows = [
    { id: 'a', cells: { page_title: { value: 'Alfa' }, status: { value: 'Ativa' } } },
    { id: 'b', cells: { page_title: { value: 'Beta' }, status: { value: 'Pausada' } } },
    { id: 'c', cells: { page_title: { value: 'Gama' }, status: { value: 'Ativa' } } },
  ]

  it('agrupa os cards pela coluna escolhida, com faixas recolhíveis e contagem', () => {
    render(<GridView columns={columns} rows={rows} groupBy={['status']} tileSize="medium" />)
    const groups = screen.getAllByRole('group')
    expect(groups).toHaveLength(2)
    const active = groups.find((group) => within(group).queryByText('Ativa', { selector: 'button *' }))!
    expect(within(active).getByText('2 linhas')).not.toBeNull()
    expect(within(active).getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Alfa', 'Gama'])
    expect(within(active).getAllByRole('article').length).toBe(2)
    expect(active.querySelector('[data-grid-container]')).not.toBeNull()
    fireEvent.click(within(active).getByRole('button', { expanded: true }))
    expect(within(active).queryAllByRole('article')).toHaveLength(0)
  })

  it('mantém a seleção pelos ids mesmo com os cards reordenados nos grupos', () => {
    const onSelectionChange = vi.fn()
    render(<GridView columns={columns} rows={rows} groupBy={['status']} tileSize="medium" onSelectionChange={onSelectionChange} onDeleteRows={vi.fn()} />)
    fireEvent.contextMenu(screen.getByRole('heading', { name: 'Gama' }).closest('article')!)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Selecionar' }))
    expect(onSelectionChange).toHaveBeenLastCalledWith(['c'])
  })

  it('ignora colunas de agrupamento inexistentes', () => {
    render(<GridView columns={columns} rows={rows} groupBy={['removida']} tileSize="medium" />)
    expect(screen.queryAllByRole('group')).toHaveLength(0)
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })
})
})
