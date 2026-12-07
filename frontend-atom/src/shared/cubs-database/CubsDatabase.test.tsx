import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CubsDatabase } from './CubsDatabase'
import { createDefaultFlowDefinition } from './flowDefinition'
import type { FlowExecutionResult, HeaderCol } from './types'
import { emptyViewFilters } from './viewFilters'

const VIEW_ID = '01KXVZ0000VIEW00000000001'

afterEach(() => cleanup())

describe('CubsDatabase — seletor móvel de visualizações', () => {
  it('gerencia a visualização escolhida dentro do mesmo modal', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      const onRenameView = vi.fn()
      const onDuplicateView = vi.fn()
      const onDeleteView = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      render(<CubsDatabase headerCols={[]} rows={[]} onRenameView={onRenameView}
        onDuplicateView={onDuplicateView} onDeleteView={onDeleteView}
        settings={{
          grid: { view: 'grid', name: 'Produtos', urlKey: { key: 'produtos', aliases: [] }, orderedHeaderCols: [], filters: emptyViewFilters() },
          table: { view: 'table', name: 'Estoque', urlKey: { key: 'estoque', aliases: [] }, orderedHeaderCols: [], filters: emptyViewFilters() },
        }} />)
      fireEvent.click(screen.getByRole('button', { name: 'Produtos' }))
      const dialog = screen.getByRole('dialog', { name: 'Visualizações' })
      const actions = () => fireEvent.click(within(dialog).getByRole('button', { name: 'Ações da visualização: Estoque' }))
      expect(within(dialog).getByRole('button', { name: 'Ações da visualização: Produtos' })).toBeTruthy()
      actions()
      fireEvent.click(within(dialog).getByRole('menuitem', { name: 'Renomear' }))
      expect(screen.getByRole('dialog', { name: 'Renomear visualização' })).toBe(dialog)
      const input = within(dialog).getByRole('textbox', { name: 'Nome da visualização' })
      expect((input as HTMLInputElement).value).toBe('Estoque')
      fireEvent.change(input, { target: { value: '  Novo estoque ' } })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
      await within(dialog).findByRole('list', { name: 'Visualizações disponíveis' })
      expect(onRenameView).toHaveBeenCalledExactlyOnceWith('table', 'Novo estoque')

      actions()
      fireEvent.click(within(dialog).getByRole('menuitem', { name: 'Duplicar' }))
      await waitFor(() => expect(within(dialog).queryByRole('status')).toBeNull())
      expect(onDuplicateView).toHaveBeenCalledExactlyOnceWith('table')

      actions()
      fireEvent.click(within(dialog).getByRole('menuitem', { name: 'Excluir' }))
      expect(screen.getByRole('dialog', { name: 'Excluir visualização' })).toBe(dialog)
      expect(onDeleteView).not.toHaveBeenCalled()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      expect(onDeleteView).not.toHaveBeenCalled()
      actions()
      fireEvent.click(within(dialog).getByRole('menuitem', { name: 'Excluir' }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir visualização' }))
      expect(await within(dialog).findByRole('alert')).toBeTruthy()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir visualização' }))
      await within(dialog).findByRole('list', { name: 'Visualizações disponíveis' })
      expect(onDeleteView.mock.calls).toEqual([['table'], ['table']])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('troca de visualização e cria pelo tipo em um modal de tela cheia', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      const onViewChange = vi.fn()
      const onAddView = vi.fn().mockResolvedValue(undefined)
      render(<CubsDatabase headerCols={[]} rows={[]} onViewChange={onViewChange} onAddView={onAddView}
        settings={{
          grid: { view: 'grid', name: 'Produtos', order: 1, urlKey: { key: 'produtos', aliases: [] }, orderedHeaderCols: [], filters: emptyViewFilters() },
          table: { view: 'table', name: 'Estoque', order: 0, urlKey: { key: 'estoque', aliases: [] }, orderedHeaderCols: [], filters: emptyViewFilters() },
        }} />)

      const select = screen.getByRole('button', { name: 'Produtos' })
      expect(select.parentElement).toBe(screen.getByRole('button', { name: 'Configurar visualização' }).parentElement)
      expect(screen.queryByRole('button', { name: 'Adicionar view' })).toBeNull()
      fireEvent.click(select)
      const dialog = screen.getByRole('dialog', { name: 'Visualizações' })
      expect(dialog.classList.contains('inset-0')).toBe(true)
      const options = within(dialog).getByRole('list', { name: 'Visualizações disponíveis' })
      expect(within(options).getAllByRole('button').map((option) => option.textContent)).toEqual(['Estoque', 'Produtos', 'Criar Visualização'])
      expect(within(options).getByRole('button', { name: 'Produtos' }).getAttribute('aria-current')).toBe('true')
      fireEvent.click(within(options).getByRole('button', { name: 'Estoque' }))
      expect(onViewChange).toHaveBeenCalledExactlyOnceWith('table')
      expect(screen.queryByRole('dialog')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Estoque' }))
      fireEvent.click(screen.getByRole('button', { name: 'Criar Visualização' }))
      const typeDialog = screen.getByRole('dialog', { name: 'Criar Visualização' })
      expect(typeDialog.classList.contains('inset-0')).toBe(true)
      expect(within(typeDialog).queryByRole('button', { name: 'Formulário' })).toBeNull()
      fireEvent.click(within(typeDialog).getByRole('button', { name: 'Voltar às visualizações' }))
      fireEvent.click(screen.getByRole('button', { name: 'Criar Visualização' }))
      fireEvent.click(screen.getByRole('button', { name: 'Calendário' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(onAddView).toHaveBeenCalledExactlyOnceWith('calendar')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('edita o tipo da visualização ativa pelo painel móvel', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      const onViewKindChange = vi.fn()
      render(<CubsDatabase activeViewId="table" headerCols={[]} rows={[]} onViewKindChange={onViewKindChange}
        settings={{
          grid: { view: 'grid', name: 'Produtos', urlKey: { key: 'produtos', aliases: [] }, orderedHeaderCols: [], filters: emptyViewFilters() },
          table: { view: 'table', name: 'Estoque', urlKey: { key: 'estoque', aliases: [] }, orderedHeaderCols: [], filters: emptyViewFilters() },
        }} />)
      fireEvent.click(screen.getByRole('button', { name: 'Configurar visualização' }))
      const dialog = screen.getByRole('dialog', { name: 'Configurações da view' })
      fireEvent.click(within(dialog).getByRole('combobox', { name: 'Tipo de visualização' }))
      fireEvent.click(await within(dialog).findByRole('option', { name: 'Grade' }))
      expect(onViewKindChange).toHaveBeenCalledExactlyOnceWith('table', 'grid')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('CubsDatabase — Flow nos cards', () => {
  it.each(['grid', 'calendar'] as const)('confirma o Flow da página na visualização %s', async (view) => {
    const result: FlowExecutionResult = {
      executionId: 'run-1', status: 'succeeded', startedAt: '2026-09-12T12:00:00Z', finishedAt: '2026-09-12T12:00:01Z',
      executedNodeIds: [], callback: 'Aprovação concluída', effects: { emailsQueued: 0, valuesUpdated: 0 },
    }
    const onFlowExecute = vi.fn().mockResolvedValue(result)
    const onFlowLoadMacros = vi.fn().mockResolvedValue([])
    const onRequestEditRow = vi.fn()
    const headerCols: HeaderCol[] = [
      { id: 'page_title', key: 'title', title: 'Título', type: 'text' },
      { id: 'date', title: 'Data', type: 'date' },
      { id: 'flow', title: 'Aprovação', type: 'flow', flow: createDefaultFlowDefinition(), flowButton: { label: 'Aprovar', icon: 'lucide:check' } },
    ]
    const props = {
      settings: { [VIEW_ID]: {
        view, name: 'Projetos', orderedHeaderCols: [], dateColumnId: 'date', urlKey: { key: 'projetos', aliases: [] }, filters: emptyViewFilters(),
      } },
      headerCols,
      rows: [{ id: 'child', cells: { page_title: { value: 'Entrega' }, date: { value: '2026-09-12T00:00:00.000Z' } } }],
      onFlowExecute,
      onFlowLoadMacros,
      onRequestEditRow,
    }
    const { rerender } = render(<CubsDatabase {...props} />)
    const trigger = screen.getByRole('button', { name: 'Aprovar' })
    expect(trigger.parentElement?.closest('button')).toBeNull()
    fireEvent.click(trigger)
    expect(onRequestEditRow).not.toHaveBeenCalled()
    expect(onFlowExecute).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Aprovação' })
    expect(within(dialog).getByText('Executar para Entrega.')).toBeTruthy()
    await waitFor(() => expect(onFlowLoadMacros).toHaveBeenCalledWith({ rowId: 'child', columnId: 'flow' }))
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Executar' })))
    expect(onFlowExecute).toHaveBeenCalledExactlyOnceWith({ rowId: 'child', columnId: 'flow' })
    expect(within(dialog).getByText('Aprovação concluída')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }))

    rerender(<CubsDatabase {...props} lockedColumnKeys={new Set(['flow'])} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aprovar' }).disabled).toBe(true)
    const hidden = { ...props.settings[VIEW_ID], gridPropertyIds: [], calendarPropertyIds: [] }
    rerender(<CubsDatabase {...props} settings={{ [VIEW_ID]: hidden }} />)
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
  })
})

describe('CubsDatabase — modal creation registry', () => {
  it('routes creation through the shared modal and preserves the selected calendar date', () => {
    const onAddRow = vi.fn(), onRequestCreateRow = vi.fn()
    const settings = {
      calendar: {view: 'calendar' as const, name: 'Calendário', orderedHeaderCols: [], dateColumnId: 'date', urlKey: {key: 'calendar', aliases: []}, filters: emptyViewFilters()},
      graph: {view: 'graph' as const, name: 'Grafo', orderedHeaderCols: [], urlKey: {key: 'graph', aliases: []}, filters: emptyViewFilters()},
      timeline: {view: 'timeline' as const, name: 'Cronograma', orderedHeaderCols: [], dateColumnId: 'date', urlKey: {key: 'timeline', aliases: []}, filters: emptyViewFilters()},
      table: {view: 'table' as const, name: 'Tabela', orderedHeaderCols: [], urlKey: {key: 'table', aliases: []}, filters: emptyViewFilters()},
    }
    render(<CubsDatabase settings={settings} headerCols={[{id: 'title', key: 'title', title: 'Título', type: 'text'}, {id: 'date', title: 'Data', type: 'date'}]} rows={[]} onAddRow={onAddRow} onRequestCreateRow={onRequestCreateRow} />)
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(onRequestCreateRow).toHaveBeenCalledWith({viewType: 'calendar', viewId: 'calendar', dateColumnId: 'date'})
    expect(onAddRow).not.toHaveBeenCalled()
    const dayButton = screen.getAllByRole('button', {name: /^Criar página em /})[0]
    fireEvent.click(dayButton)
    expect(onRequestCreateRow).toHaveBeenLastCalledWith(expect.objectContaining({viewType: 'calendar', viewId: 'calendar', dateColumnId: 'date', selection: expect.objectContaining({allDay: true})}))
    fireEvent.click(screen.getByText('Grafo', {exact: true}))
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(onRequestCreateRow).toHaveBeenLastCalledWith({viewType: 'graph', viewId: 'graph', dateColumnId: undefined})
    fireEvent.click(screen.getByRole('button', {name: 'Cronograma'}))
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(onRequestCreateRow).toHaveBeenLastCalledWith({viewType: 'timeline', viewId: 'timeline', dateColumnId: 'date'})
    expect(onAddRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Tabela', {exact: true}))
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(onAddRow).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', {name: 'Adicionar linha'}))
    expect(onAddRow).toHaveBeenCalledTimes(2)
    expect(onRequestCreateRow).toHaveBeenCalledTimes(4)
  })

  it('keeps the Grid creation preview and routes existing cards directly from the arrow', () => {
    const onAddRow = vi.fn(), onRequestCreateRow = vi.fn(), onOpenRow = vi.fn(), onRequestEditRow = vi.fn()
    const row = {id: 'child', cells: {page_title: {value: 'Wiki'}}}
    render(<CubsDatabase pageId="root" settings={{grid: {
      view: 'grid', name: 'Grade', orderedHeaderCols: [], urlKey: {key: 'grade', aliases: []}, filters: emptyViewFilters(),
    }}} headerCols={[{id: 'page_title', key: 'title', title: 'Título', type: 'text'}]}
      rows={[row]}
      onAddRow={onAddRow} onRequestCreateRow={onRequestCreateRow} onOpenRow={onOpenRow} onRequestEditRow={onRequestEditRow} />)
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(onRequestCreateRow).toHaveBeenCalledExactlyOnceWith({viewType: 'grid', viewId: 'grid', dateColumnId: undefined})
    expect(onAddRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'Abrir Wiki'}))
    expect(onOpenRow).toHaveBeenCalledExactlyOnceWith(row)
    expect(onRequestEditRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'Ações da página: Wiki'}))
    fireEvent.click(screen.getByRole('menuitem', {name: 'Editar'}))
    expect(onRequestEditRow).toHaveBeenCalledExactlyOnceWith({viewType: 'grid', viewId: 'grid', rowId: 'child', parentPageId: 'root'})
    expect(onOpenRow).toHaveBeenCalledOnce()
  })

  it('opens a Table row directly and creates it inline', () => {
    const onOpenRow = vi.fn(), onRequestEditRow = vi.fn(), onRequestCreateRow = vi.fn()
    const onAddRow = vi.fn()
    const row = {id: 'child', cells: {page_title: {value: 'Wiki'}}}
    render(<CubsDatabase pageId="root" settings={{table: {
      view: 'table', name: 'Tabela', orderedHeaderCols: [], urlKey: {key: 'tabela', aliases: []}, filters: emptyViewFilters(),
    }}} headerCols={[{id: 'page_title', key: 'title', title: 'Título', type: 'text'}]}
      rows={[row]} onOpenRow={onOpenRow} onRequestEditRow={onRequestEditRow} onAddRow={onAddRow} onRequestCreateRow={onRequestCreateRow} />)
    fireEvent.click(screen.getByRole('button', {name: 'Abrir'}))
    expect(onOpenRow).toHaveBeenCalledExactlyOnceWith(row)
    expect(onRequestEditRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(onAddRow).toHaveBeenCalledOnce()
    expect(onRequestCreateRow).not.toHaveBeenCalled()
  })

  it('opens the Board lane preview with its status selected before creating a card', () => {
    const onBoardCreateRow = vi.fn(), onRequestCreateRow = vi.fn()
    render(<CubsDatabase pageId="root" settings={{board: {
      view: 'board', name: 'Board', orderedHeaderCols: [], urlKey: {key: 'board', aliases: []}, filters: emptyViewFilters(),
    }}} headerCols={[{id: 'status', title: 'Status', type: 'select', options: [{id: 'doing', label: 'Em andamento', color: 'blue'}]}]}
      rows={[]} onBoardCreateRow={onBoardCreateRow} onRequestCreateRow={onRequestCreateRow} />)
    const lane = screen.getByText('Em andamento', {exact: true}).closest('[data-board-column]') as HTMLElement
    fireEvent.click(within(lane).getByRole('button', {name: 'Adicionar card'}))
    expect(onRequestCreateRow).toHaveBeenCalledExactlyOnceWith({viewType: 'board', viewId: 'board', initialValues: {status: 'doing'}})
    expect(onBoardCreateRow).not.toHaveBeenCalled()
  })

  it('opens Calendar directly and Graph through its Grid card with the correct parent and view', async () => {
    const onRequestEditRow = vi.fn(), onOpenRow = vi.fn(), onCalendarEditRow = vi.fn()
    const row = {id: 'child', cells: {page_title: {value: 'Entrega'}, date: {value: new Date().toISOString()}}}
    const onLoadGraphChildren = vi.fn().mockResolvedValue([{id: 'grandchild', cells: {page_title: {value: 'Subtarefa'}}}])
    render(<CubsDatabase pageId="root" pageTitle="Base" settings={{
      calendar: {view: 'calendar', name: 'Calendário', orderedHeaderCols: [], dateColumnId: 'date', urlKey: {key: 'calendar', aliases: []}, filters: emptyViewFilters()},
      graph: {view: 'graph', name: 'Grafo', orderedHeaderCols: [], urlKey: {key: 'graph', aliases: []}, filters: emptyViewFilters()},
    }} headerCols={[{id: 'page_title', key: 'title', title: 'Título', type: 'text'}, {id: 'date', title: 'Data', type: 'date'}]}
      rows={[row]} onRequestEditRow={onRequestEditRow} onCalendarEditRow={onCalendarEditRow} onOpenRow={onOpenRow} onLoadGraphChildren={onLoadGraphChildren} />)
    fireEvent.click(screen.getByRole('button', {name: 'Entrega'}))
    expect(onRequestEditRow).toHaveBeenLastCalledWith({viewType: 'calendar', viewId: 'calendar', rowId: 'child', parentPageId: 'root', dateColumnId: 'date'})
    expect(onCalendarEditRow).not.toHaveBeenCalled()
    expect(onOpenRow).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'Grafo'}))
    fireEvent.click(screen.getByRole('button', {name: 'Entrega'}))
    expect(onRequestEditRow).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', {name: 'Abrir Entrega'}))
    expect(onRequestEditRow).toHaveBeenLastCalledWith({viewType: 'graph', viewId: 'graph', rowId: 'child', parentPageId: 'root', destinationLabel: 'Base'})
    await waitFor(() => expect(screen.getByRole('button', {name: 'Subtarefa'})).toBeTruthy())
    await act(async () => {fireEvent.click(screen.getByRole('button', {name: 'Subtarefa'}))})
    fireEvent.click(screen.getByRole('button', {name: 'Abrir Subtarefa'}))
    expect(onRequestEditRow).toHaveBeenLastCalledWith({viewType: 'graph', viewId: undefined, rowId: 'grandchild', parentPageId: 'child', destinationLabel: 'Entrega'})
    expect(onRequestEditRow).toHaveBeenCalledTimes(3)
  })
})

describe('CubsDatabase — lixeira das linhas selecionadas', () => {
  it('encaminha somente linhas visíveis após filtros e respeita envio em andamento', async () => {
    const onDeleteRows = vi.fn()
    const onConfirmRowsTrash = vi.fn(async () => true)
    const props = {
      settings: { [VIEW_ID]: {
        view: 'table' as const, name: 'Tabela',
        urlKey: { key: 'tabela', aliases: [] },
        orderedHeaderCols: ['name'],
        filters: { ...emptyViewFilters(), clauses: [{ columnId: 'name', condition: 'contains' as const, values: ['Ana'] }] },
      } },
      headerCols: [{ id: 'name', title: 'Nome', type: 'text' as const }],
      rows: [
        { id: 'ana-1', cells: { name: { value: 'Ana Martins' } } },
        { id: 'bia', cells: { name: { value: 'Bia' } } },
        { id: 'ana-2', cells: { name: { value: 'Ana Silva' } } },
      ],
      onDeleteRows,
      onConfirmRowsTrash,
    }
    const { rerender } = render(<CubsDatabase {...props} />)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mover selecionadas para lixeira (2)' }))
    expect(onConfirmRowsTrash).toHaveBeenCalledExactlyOnceWith(2)
    await waitFor(() => expect(onDeleteRows).toHaveBeenCalledExactlyOnceWith(['ana-1', 'ana-2']))
    rerender(<CubsDatabase {...props} deletingRows />)
    expect(screen.getByRole('button', { name: 'Mover selecionadas para lixeira (2)' }).hasAttribute('disabled')).toBe(true)
  })
})

describe('CubsDatabase — modelo de criação', () => {
  it('configura e remove o modelo da Tabela pelo checkbox e usa os padrões da visualização ativa', async () => {
    const table = {view: 'table' as const, name: 'Tabela', urlKey: {key: 'tabela', aliases: []},
      orderedHeaderCols: [], filters: emptyViewFilters()}
    const grid = {...table, view: 'grid' as const, name: 'Grade', defaultPageTemplateId: 'modelo-grid'}
    const props = {
      headerCols: [{id: 'page_title', key: 'title' as const, title: 'Título', type: 'text' as const}],
      rows: [{id: 'modelo', cells: {page_title: {value: 'Modelo'}}}, {id: 'outro', cells: {page_title: {value: 'Outro'}}}],
      onAddRow: vi.fn(),
      onRequestCreateRow: vi.fn(),
      onDefaultPageTemplateChange: vi.fn(async () => true),
    }
    const {rerender} = render(<CubsDatabase {...props} settings={{table, grid}} />)
    const define = () => screen.queryByRole('button', {name: 'Definir como padrão'})
    const drawer = () => screen.getByRole('dialog', {name: 'Configurações da view'})
    expect(define()).toBeNull()
    const [first, second] = screen.getAllByRole('checkbox', {name: 'Selecionar linha'})
    fireEvent.click(first)
    expect(define()).toBeTruthy()
    fireEvent.click(second)
    expect(define()).toBeNull()
    fireEvent.click(second)
    await act(async () => { fireEvent.click(define()!) })
    expect(props.onDefaultPageTemplateChange).toHaveBeenCalledExactlyOnceWith('table', 'modelo')
    fireEvent.click(screen.getByRole('button', {name: 'Configurações da view'}))
    expect(within(drawer()).queryByText('Modelo padrão')).toBeNull()

    const configuredTable = {...table, defaultPageTemplateId: 'modelo'}
    rerender(<CubsDatabase {...props} settings={{table: configuredTable, grid}} />)
    expect(within(drawer()).getByText('Modelo')).toBeTruthy()
    await act(async () => { fireEvent.click(within(drawer()).getByRole('button', {name: 'Remover modelo padrão'})) })
    expect(props.onDefaultPageTemplateChange).toHaveBeenLastCalledWith('table', null)
    fireEvent.keyDown(drawer(), {key: 'Escape'})
    expect(define()).toHaveProperty('disabled', true)
    fireEvent.click(define()!)
    expect(props.onDefaultPageTemplateChange).toHaveBeenCalledTimes(2)
    fireEvent.click(first)
    fireEvent.click(second)
    expect(define()).toHaveProperty('disabled', false)
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    fireEvent.click(screen.getByRole('button', {name: 'Adicionar linha'}))
    expect(props.onAddRow.mock.calls).toEqual([['modelo'], ['modelo']])

    rerender(<CubsDatabase {...props} settings={{table, grid}} activeViewId="grid" />)
    expect(define()).toBeNull()
    rerender(<CubsDatabase {...props} settings={{table, grid}} activeViewId="grid" defaultPageTemplateTitle="Modelo fora da projeção" />)
    fireEvent.click(screen.getByRole('button', {name: 'Configurações da view'}))
    expect(within(drawer()).getByText('Modelo fora da projeção')).toBeTruthy()
    fireEvent.keyDown(drawer(), {key: 'Escape'})
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(props.onRequestCreateRow).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({viewId: 'grid', templatePageId: 'modelo-grid'}))
    rerender(<CubsDatabase {...props} settings={{table, grid}} activeViewId="table" />)
    expect(define()).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'Criar'}))
    expect(props.onAddRow).toHaveBeenLastCalledWith()
  })
})

describe('CubsDatabase — coluna mestra title', () => {
  it('usa o column_name da view e envia o rename para o snapshot', () => {
    const onPageTitleColumnChange = vi.fn()
    const onColumnRename = vi.fn()

    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'table',
            name: 'Tabela',
            urlKey: { key: 'tabela', aliases: [] },
            filters: emptyViewFilters(),
            title: {
              key: 'title',
              column_name: 'Gestor',
              mask: 'cpf',
              publicKey: { key: 'gestor', aliases: ['nome'] },
            },
            orderedHeaderCols: ['page_title'],
          },
        }}
        headerCols={[
          { id: 'page_title', key: 'title', title: 'Título', type: 'text' },
        ]}
        rows={[]}
        onColumnRename={onColumnRename}
        onPageTitleColumnChange={onPageTitleColumnChange}
        labels={{ renameColumn: 'Renomear coluna' }}
      />,
    )

    expect(screen.getByRole('columnheader').textContent).toContain('Gestor')
    fireEvent.contextMenu(screen.getByRole('columnheader'))

    const input = screen.getByRole('textbox', { name: 'Renomear coluna' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Consultor' } })
    fireEvent.blur(input)

    expect(onPageTitleColumnChange).toHaveBeenCalledWith(VIEW_ID, {
      key: 'title',
      column_name: 'Consultor',
      mask: 'cpf',
      publicKey: { key: 'gestor', aliases: ['nome'] },
    })
    expect(onColumnRename).not.toHaveBeenCalled()
  })
})

describe('CubsDatabase — preview de largura', () => {
  it('sobrepõe a largura persistida somente na view correspondente', () => {
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'table',
            name: 'Tabela',
            urlKey: { key: 'tabela', aliases: [] },
            filters: emptyViewFilters(),
            orderedHeaderCols: ['column-1'],
            columnWidths: { 'column-1': 180 },
          },
        }}
        headerCols={[{ id: 'column-1', title: 'Nome', type: 'text' }]}
        rows={[]}
        columnWidthPreviews={{ [VIEW_ID]: { 'column-1': 333 } }}
      />,
    )

    expect(screen.getByRole('columnheader').style.width).toBe('333px')
  })
})

describe('CubsDatabase — espaçamento das views', () => {
  it('reserva o espaço mínimo comum entre as tabs e qualquer view', () => {
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'table',
            name: 'Tabela',
            urlKey: { key: 'tabela', aliases: [] },
            filters: emptyViewFilters(),
            orderedHeaderCols: ['column-1'],
          },
        }}
        headerCols={[{ id: 'column-1', title: 'Nome', type: 'text' }]}
        rows={[]}
      />,
    )

    const viewContainer = screen.getByRole('table').closest('[data-database-view-container]')
    expect(viewContainer?.className).toContain('mt-3.5')
  })
})

describe('CubsDatabase — tipo da view atual', () => {
  it('encaminha a seleção com o id ativo e renderiza a Grid', async () => {
    const onViewKindChange = vi.fn()
    const settings = {
      [VIEW_ID]: {
        view: 'table' as const,
        name: 'Principal',
        urlKey: { key: 'principal', aliases: [] },
        filters: emptyViewFilters(),
        orderedHeaderCols: [],
      },
    }
    const { rerender } = render(
      <CubsDatabase
        settings={settings}
        headerCols={[]}
        rows={[]}
        onViewKindChange={onViewKindChange}
      />,
    )

    fireEvent.click(screen.getByRole('combobox', { name: 'Tipo de visualização' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Grade' }))
    expect(onViewKindChange).toHaveBeenCalledWith(VIEW_ID, 'grid')

    rerender(
      <CubsDatabase
        settings={{ [VIEW_ID]: { ...settings[VIEW_ID], view: 'grid' } }}
        headerCols={[]}
        rows={[]}
        onViewKindChange={onViewKindChange}
        emptyLabel="Sem registros"
      />,
    )

    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText('Sem registros')).not.toBeNull()
    expect(document.querySelector('[data-grid-container]')).toBeNull()
  })

  it('desmonta a Grid ao trocar da tab Grade para a tab Calendário', () => {
    const calendarViewId = '01KXVZ0000VIEW00000000002'
    const columns = [
      { id: 'page_title', key: 'title' as const, title: 'Título', type: 'text' as const },
      { id: 'event-date', title: 'Data', type: 'date' as const },
    ]
    const rows = [{
      id: 'page-1',
      cells: {
        page_title: { value: 'Reunião' },
        'event-date': { value: '2026-10-01' },
      },
    }]
    const base = {
      filters: emptyViewFilters(),
      orderedHeaderCols: ['page_title', 'event-date'],
    }
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            ...base,
            view: 'grid',
            name: 'Grade',
            urlKey: { key: 'grade', aliases: [] },
          },
          [calendarViewId]: {
            ...base,
            view: 'calendar',
            name: 'Calendário',
            urlKey: { key: 'calendario', aliases: [] },
            dateColumnId: 'event-date',
          },
        }}
        headerCols={columns}
        rows={rows}
      />,
    )

    expect(document.querySelector('[data-grid-container]')).not.toBeNull()
    expect(document.querySelector('[data-database-calendar]')).toBeNull()

    fireEvent.click(screen.getByText('Calendário'))

    expect(document.querySelector('[data-grid-container]')).toBeNull()
    expect(document.querySelector('[data-database-calendar]')).not.toBeNull()
  })
})

describe('CubsDatabase — view formulário', () => {
  it('projeta os modos no header e persiste campos ocultos na view ativa', () => {
    const onFormConfigChange = vi.fn()
    const fieldId = '01KXVZ00000000000000000001'
    const flowId = '01KXVZ00000000000000000002'
    const form = {
      version: 1 as const,
      flowColumnId: flowId,
      submitButton: { label: 'Enviar', icon: 'lucide:send' as const },
    }
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'form',
            name: 'Formulário',
            urlKey: { key: 'formulario', aliases: [] },
            filters: emptyViewFilters(),
            orderedHeaderCols: [fieldId, flowId],
            form,
          },
        }}
        headerCols={[
          { id: fieldId, title: 'E-mail', type: 'text' },
          { id: flowId, title: 'Enviar flow', type: 'flow' },
        ]}
        rows={[]}
        onFormConfigChange={onFormConfigChange}
      />,
    )

    const target = document.querySelector('[data-form-view-header-controls]')
    const viewContainer = document.querySelector('[data-database-view-container]')
    const preview = screen.getByRole('button', { name: 'Visualizar formulário' })
    expect(target?.contains(preview)).toBe(true)
    expect(viewContainer?.contains(preview)).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do preenchimento: E-mail' }))
    expect(onFormConfigChange).toHaveBeenCalledWith(VIEW_ID, {
      ...form,
      hiddenFieldIds: [fieldId],
    })
  })
})

describe('CubsDatabase — filtros e agrupamentos', () => {
  const columns = [
    { id: 'name', title: 'Nome', type: 'text' as const },
    { id: 'area', title: 'Área', type: 'text' as const },
  ]

  it('filtra antes de agrupar e recolhe a faixa roxa como accordion', () => {
    const filters = {
      ...emptyViewFilters(),
      groupBy: ['area'],
      clauses: [{ columnId: 'name', condition: 'contains' as const, values: ['Ana'] }],
    }
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'table',
            name: 'Tabela',
            urlKey: { key: 'tabela', aliases: [] },
            filters,
            orderedHeaderCols: ['name', 'area'],
          },
        }}
        headerCols={columns}
        rows={[
          { id: '1', cells: { name: { value: 'Ana' }, area: { value: 'Administração' } } },
          { id: '2', cells: { name: { value: 'Bruno' }, area: { value: 'Tecnologia' } } },
        ]}
      />,
    )

    const group = screen.getByRole('button', { name: /Área: Administração 1 linha/ })
    expect(group.className).toContain('bg-contrast')
    expect(group.querySelector('.bg-primary')).not.toBeNull()
    expect(within(screen.getAllByRole('row')[1]).getByText('Ana')).not.toBeNull()
    expect(screen.queryByText('Bruno')).toBeNull()

    fireEvent.click(group)
    expect(group.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getAllByRole('row')).toHaveLength(1)
  })

  it('move a linha de grupo ao receber novas células pelas props', () => {
    const settings = {
      [VIEW_ID]: {
        view: 'table' as const,
        name: 'Tabela',
        urlKey: { key: 'tabela', aliases: [] },
        filters: { ...emptyViewFilters(), groupBy: ['area'] },
        orderedHeaderCols: ['name', 'area'],
      },
    }
    const { rerender } = render(
      <CubsDatabase
        settings={settings}
        headerCols={columns}
        rows={[
          { id: '1', cells: { name: { value: 'Ana' }, area: { value: 'Administração' } } },
          { id: '2', cells: { name: { value: 'Bruno' }, area: { value: 'Tecnologia' } } },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: /Área: Administração 1 linha/ })).not.toBeNull()

    rerender(
      <CubsDatabase
        settings={settings}
        headerCols={columns}
        rows={[
          { id: '1', cells: { name: { value: 'Ana' }, area: { value: 'Tecnologia' } } },
          { id: '2', cells: { name: { value: 'Bruno' }, area: { value: 'Tecnologia' } } },
        ]}
      />,
    )

    expect(screen.queryByRole('button', { name: /Área: Administração/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Área: Tecnologia 2 linhas/ })).not.toBeNull()
  })

  it('encaminha o estado de sincronização da view ativa para a toolbar', () => {
    const onAction = vi.fn()
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'table',
            name: 'Tabela',
            urlKey: { key: 'tabela', aliases: [] },
            filters: emptyViewFilters(),
            orderedHeaderCols: [],
          },
        }}
        headerCols={[]}
        rows={[]}
        filterSyncStatus={{
          state: 'error',
          label: 'Falha ao salvar',
          actionLabel: 'Tentar novamente',
          onAction,
        }}
      />,
    )

    expect(screen.getByRole('alert').textContent).toContain('Falha ao salvar')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(onAction).toHaveBeenCalledOnce()
  })

  it('reutiliza a mesma criação no CTA Criar e no controle guiado', () => {
    const onAddRow = vi.fn()
    render(
      <CubsDatabase
        settings={{
          [VIEW_ID]: {
            view: 'table',
            name: 'Tabela',
            urlKey: { key: 'tabela', aliases: [] },
            filters: emptyViewFilters(),
            orderedHeaderCols: [],
          },
        }}
        headerCols={[]}
        rows={[]}
        onAddRow={onAddRow}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar linha' }))

    expect(onAddRow).toHaveBeenCalledTimes(2)
  })
})
