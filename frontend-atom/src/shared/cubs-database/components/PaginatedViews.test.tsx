import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VirtualInfiniteList } from './VirtualInfiniteList'
import { GraphView } from './GraphView'
import { CalendarView } from './CalendarView'
import { GridView } from './GridView'
import { TableView } from './TableView'
import { CubsDatabase } from '../CubsDatabase'
import { createDefaultFlowDefinition } from '../flowDefinition'
import type { DatabasePagination, DatabasePageStream } from '../pagination'
import { pageViewScopeKey } from '../pageViewQueryContract'
import type { HeaderCol, RowData } from '../types'
import { emptyViewFilters } from '../viewFilters'

const rows: RowData[] = Array.from({ length: 100 }, (_, index) => ({ id: `row-${index}`, cells: { page_title: { value: `Página ${index}` } } }))
const title: HeaderCol = { id: 'page_title', key: 'title', title: 'Nome', type: 'text' }
function pagination(kind: 'table' | 'graph' | 'calendar' | 'grid' = 'table'): DatabasePagination {
  const stream: DatabasePageStream = { scope: { type: 'root' }, rows, total: 10000, hasNextPage: true, hasPreviousPage: false, isFetching: false, beforeHeight: 0, afterHeight: 0 }
  return { projection: { version: 1, kind, pageId: 'root', viewId: 'view', queryKey: 'query', orderRevision: 1, total: 10000, windows: [] },
    streams: { root: stream }, loadNext: vi.fn(), loadPrevious: vi.fn(), ensureScope: vi.fn(), setScope: vi.fn(), pinRow: vi.fn(), onInteractionChange: vi.fn(), reportWindow: vi.fn(), loading: false }
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-infinite-list') ? 320 : 80 })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('paginated renderers', () => {
  it('faz refresh em background sem acrescentar loading à altura da lista', async () => {
    const bridge = pagination()
    bridge.streams.root.isFetching = true
    bridge.streams.root.isRefreshing = true
    render(<VirtualInfiniteList items={rows} itemKey={row => row.id} renderItem={row => <span>{row.id}</span>}
      pagination={bridge} scope={{ type: 'root' }} stream={bridge.streams.root} />)
    await waitFor(() => expect(screen.getByText('row-0')).toBeTruthy())
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('mounts only a viewport, retains a pinned card, and requests the next page only after scrolling', async () => {
    const bridge = pagination()
    const { container } = render(<VirtualInfiniteList items={rows} itemKey={(row) => row.id} renderItem={(row) => <span>{row.id}</span>}
      pagination={bridge} scope={{ type: 'root' }} stream={bridge.streams.root} pinnedIds={['row-90']} estimateSize={80} />)
    await waitFor(() => expect(screen.getByText('row-0')).toBeTruthy())
    expect(screen.getByText('row-90')).toBeTruthy()
    expect(container.querySelectorAll('[data-list-row]').length).toBeLessThan(20)
    expect(bridge.reportWindow).toHaveBeenLastCalledWith('root', expect.objectContaining({ firstId: 'row-0', lastId: 'row-3', visible: true }))
    expect(bridge.loadNext).not.toHaveBeenCalled()
    fireEvent.scroll(container.querySelector('[data-infinite-list]')!, { target: { scrollTop: 7700 } })
    await waitFor(() => expect(bridge.loadNext).toHaveBeenCalledWith({ type: 'root' }))
  })

  it('does not request more pages when a row is added after scrolling', () => {
    const bridge = pagination()
    const scope = { type: 'root' } as const
    const props = { itemKey: (row: RowData) => row.id, renderItem: (row: RowData) => <span>{row.id}</span>, scope, pagination: bridge }
    const { container, rerender } = render(<VirtualInfiniteList {...props} items={rows.slice(0, 2)} stream={bridge.streams.root} />)
    const viewport = container.querySelector('[data-infinite-list]')!
    fireEvent.wheel(viewport, { deltaY: 100 })
    expect(bridge.loadNext).toHaveBeenCalledOnce()
    rerender(<VirtualInfiniteList {...props} items={rows.slice(0, 3)} stream={{ ...bridge.streams.root }} />)
    expect(bridge.loadNext).toHaveBeenCalledOnce()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('renders configured formats in paginated Grid cards, including legacy unmasked text', async () => {
    const bridge = pagination('grid')
    const columns: HeaderCol[] = [title,
      { id: 'price', title: 'Preço', type: 'numeric', format: 'currency' },
      { id: 'discount', title: 'Desconto', type: 'numeric', format: 'percentage' },
      { id: 'cpf', title: 'CPF', type: 'text', mask: 'cpf' },
    ]
    const formatted = [{ id: 'product', cells: { ...rows[0].cells,
      price: { value: 2500 }, discount: { value: 12.5 }, cpf: { value: '12345678901' },
    } }]
    bridge.streams.root.rows = formatted
    render(<GridView rows={formatted} columns={columns} pagination={bridge} tileSize="small" />)
    expect(await screen.findByText('R$ 25,00')).toBeTruthy()
    expect(screen.getByText('12.5%')).toBeTruthy()
    expect(screen.getByText('123.456.789-01')).toBeTruthy()
  })

  it('pins the focused editor and defers reconciliation until focus leaves', async () => {
    const bridge = pagination()
    render(<VirtualInfiniteList items={rows} itemKey={(row) => row.id} renderItem={(row) => <input aria-label={row.id} />}
      pagination={bridge} scope={{ type: 'root' }} stream={bridge.streams.root} />)
    const editor = await screen.findByRole('textbox', { name: 'row-0' })
    fireEvent.focus(editor)
    expect(bridge.pinRow).toHaveBeenCalledWith('row-0', true)
    expect(bridge.onInteractionChange).toHaveBeenCalledWith(true)
    fireEvent.blur(editor)
    expect(bridge.pinRow).toHaveBeenCalledWith('row-0', false)
    expect(bridge.onInteractionChange).toHaveBeenCalledWith(false)
  })

  it('retains evicted window space and fetches the previous cursor when scrolling back', () => {
    const bridge = pagination()
    bridge.streams.root.beforeHeight = 1000
    bridge.streams.root.afterHeight = 600
    bridge.streams.root.hasPreviousPage = true
    const { container } = render(<VirtualInfiniteList items={rows} itemKey={(row) => row.id} renderItem={(row) => <span>{row.id}</span>}
      pagination={bridge} scope={{ type: 'root' }} stream={bridge.streams.root} estimateSize={80} />)
    const viewport = container.querySelector('[data-infinite-list]')!
    expect((viewport.firstElementChild as HTMLElement).style.height).toBe('9600px')
    fireEvent.wheel(viewport, { deltaY: -100 })
    expect(bridge.loadPrevious).toHaveBeenCalledWith({ type: 'root' })
    expect(bridge.loadNext).not.toHaveBeenCalled()
  })

  it('keeps selected IDs when a paginated row leaves the retained cache', async () => {
    const bridge = pagination()
    const selection = vi.fn()
    const { rerender } = render(<TableView columns={[title]} rows={rows.slice(0, 2)} pagination={bridge} onSelectionChange={selection} />)
    fireEvent.click((await screen.findAllByRole('checkbox', { name: 'Selecionar linha' }))[0])
    await waitFor(() => expect(selection).toHaveBeenLastCalledWith(['row-0']))
    rerender(<TableView columns={[title]} rows={rows.slice(10, 12)} pagination={bridge} onSelectionChange={selection} />)
    expect(selection).toHaveBeenLastCalledWith(['row-0'])
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    await waitFor(() => expect(selection).toHaveBeenLastCalledWith(['row-0', 'row-10']))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }))
    await waitFor(() => expect(selection).toHaveBeenLastCalledWith(['row-0', 'row-10', 'row-11']))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }))
    await waitFor(() => expect(selection).toHaveBeenLastCalledWith(['row-0']))
  })

  it('restores selected Grid cards after window eviction and clears them after a realtime deletion', async () => {
    const bridge = pagination('grid')
    const onDeleteRows = vi.fn()
    const props = { columns: [title], tileSize: 'medium' as const, onDeleteRows }
    const firstWindow = rows.slice(0, 2)
    const { rerender } = render(<GridView {...props} rows={firstWindow} pagination={bridge} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Ações da página: Página 0' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Selecionar' }))
    expect(screen.getByRole('button', { name: 'Enviar para lixeira (1)' })).toBeTruthy()

    rerender(<GridView {...props} rows={rows.slice(10, 12)} pagination={bridge} />)
    expect(screen.getByRole('button', { name: 'Enviar para lixeira (0)' }).hasAttribute('disabled')).toBe(true)
    rerender(<GridView {...props} rows={firstWindow} pagination={bridge} />)
    expect(screen.getByRole('checkbox', { name: 'Selecionar Página 0', checked: true })).toBeTruthy()

    rerender(<GridView {...props} rows={[rows[1]]} pagination={{ ...bridge, deletedRowIds: ['row-0'] }} />)
    rerender(<GridView {...props} rows={firstWindow} pagination={bridge} />)
    expect(screen.queryByRole('checkbox', { name: 'Selecionar Página 0' })).toBeNull()
  })

  it('selects the whole filtered Grid projection and sends the all flag with exclusions', async () => {
    const bridge = pagination('grid')
    const onDeleteAllRows = vi.fn().mockResolvedValue(true)
    const onDefaultPageTemplateChange = vi.fn(async () => true)
    const filters = { ...emptyViewFilters(), clauses: [{ columnId: title.id, condition: 'contains' as const, values: ['Página'] }] }
    const onConfirmRowsTrash = vi.fn(async () => true)
    const props = { pageId: 'root', pagination: bridge, rows: rows.slice(0, 2), headerCols: [title], onDeleteAllRows, onDefaultPageTemplateChange, onConfirmRowsTrash }
    const grid = { view: 'grid' as const, name: 'Grid', filters, orderedHeaderCols: [], urlKey: { key: 'grid', aliases: [] } }
    const { rerender } = render(<CubsDatabase {...props} settings={{ grid }} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Ações da página: Página 0' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Selecionar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Definir como padrão' }))
    expect(onDefaultPageTemplateChange).toHaveBeenCalledExactlyOnceWith('grid', 'row-0')
    rerender(<CubsDatabase {...props} settings={{ grid: { ...grid, defaultPageTemplateId: 'row-0' } }} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Definir como padrão' })).toHaveProperty('disabled', true))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos' }))
    expect(screen.queryByRole('button', { name: 'Definir como padrão' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Selecionar Página 1', checked: true })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enviar para lixeira (10000)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Página 1' }))

    fireEvent.click(screen.getByRole('button', { name: 'Enviar para lixeira (9999)' }))
    expect(onConfirmRowsTrash).toHaveBeenCalledExactlyOnceWith(9999)
    await waitFor(() => expect(onDeleteAllRows).toHaveBeenCalledExactlyOnceWith('grid', { all: true, filters, excludedRowIds: ['row-1'], expectedCount: 9999 }))
    await waitFor(() => expect(screen.queryByRole('checkbox')).toBeNull())
  })

  it('não reserva uma faixa vazia mínima no corpo paginado da Table', () => {
    const bridge = pagination()
    bridge.streams.root.rows = rows.slice(0, 1)
    const { container } = render(<TableView columns={[title]} rows={rows.slice(0, 1)} pagination={bridge} />)

    const viewport = container.querySelector('[data-infinite-list]')
    expect(viewport?.classList.contains('min-h-0')).toBe(true)
    expect(viewport?.classList.contains('min-h-16')).toBe(false)
  })

  it('mostra o estado vazio quando a projeção paginada confirma zero linhas', () => {
    const bridge = pagination()
    bridge.projection = { ...bridge.projection!, total: 0 }
    bridge.streams.root = { ...bridge.streams.root, rows: [], total: 0, hasNextPage: false }

    render(<TableView columns={[title]} rows={[]} pagination={bridge} emptyLabel="Nenhuma página." />)

    expect(screen.getByText('Nenhuma página.')).toBeTruthy()
    expect(document.querySelector('[data-infinite-list]')).toBeNull()
  })

  it('não anuncia vazio enquanto existem linhas no servidor ou a projeção ainda carrega', () => {
    const bridge = pagination()
    bridge.streams.root = { ...bridge.streams.root, rows: [], total: 100 }
    const { rerender } = render(<TableView columns={[title]} rows={[]} pagination={bridge} />)

    expect(screen.queryByText('Nenhum registro.')).toBeNull()
    expect(document.querySelector('[data-infinite-list]')).not.toBeNull()

    bridge.projection = { ...bridge.projection!, total: 0 }
    bridge.loading = true
    rerender(<TableView columns={[title]} rows={[]} pagination={bridge} />)
    expect(screen.queryByText('Nenhum registro.')).toBeNull()
  })

  it('uses server membership and order even when local filters and snapshots disagree', async () => {
    const bridge = pagination()
    const supplied = [rows[9], rows[2]]
    bridge.streams.root.rows = supplied
    const { container } = render(<CubsDatabase rows={supplied} headerCols={[title]} pagination={bridge} settings={{ view: {
      view: 'table', name: 'Tabela', urlKey: { key: 'table', aliases: [] }, orderedHeaderCols: [], orderedRows: ['row-2', 'row-9'],
      filters: { ...emptyViewFilters(), clauses: [{ columnId: 'page_title', condition: 'contains', values: ['inexistente'] }] },
    } }} />)
    await waitFor(() => expect(container.querySelectorAll('[data-list-row]').length).toBe(2))
    expect([...container.querySelectorAll('[data-list-row]')].map((node) => node.getAttribute('data-list-row'))).toEqual(['row-9', 'row-2'])
  })

  it('loads graph branches on demand with automatic loading disabled and opens details before editing', () => {
    const bridge = pagination('graph')
    bridge.streams.root.rows = rows.slice(0, 2)
    const legacyLoad = vi.fn()
    const onEditRow = vi.fn()
    render(<GraphView rootId="root" rootTitle="Raiz" rows={rows.slice(0, 2)} loadSubItems={false} onLoadChildren={legacyLoad} pagination={bridge} onEditRow={onEditRow} />)
    expect(bridge.ensureScope).not.toHaveBeenCalled()
    expect(legacyLoad).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Página 0' }))
    expect(bridge.ensureScope).toHaveBeenCalledWith({ type: 'graph', parentId: 'row-0' })
    expect(screen.getByRole('complementary', { name: 'Detalhes da página' })).toBeTruthy()
    expect(onEditRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Página 0' }))
    expect(onEditRow).toHaveBeenCalledExactlyOnceWith('row-0', 'root', 'Raiz')
    fireEvent.click(screen.getByRole('button', { name: 'Mais 9998 páginas' }))
    expect(bridge.loadNext).toHaveBeenCalledWith({ type: 'root' })
    expect(onEditRow).toHaveBeenCalledOnce()
  })

  it('automatically loads one level of visible branches without refetch loops or recursive expansion', () => {
    const bridge = pagination('graph')
    bridge.streams.root.rows = rows.slice(0, 2)
    const props = { rootId: 'root', rootTitle: 'Raiz', rows: rows.slice(0, 2), pagination: bridge }
    const { rerender } = render(<GraphView {...props} loadSubItems={false} />)
    expect(bridge.ensureScope).not.toHaveBeenCalled()
    rerender(<GraphView {...props} loadSubItems />)
    expect(bridge.ensureScope).toHaveBeenCalledTimes(2)
    expect(bridge.ensureScope).toHaveBeenCalledWith({ type: 'graph', parentId: 'row-0' })
    bridge.streams = { ...bridge.streams, 'graph:row-0': { ...bridge.streams.root, scope: { type: 'graph', parentId: 'row-0' }, rows: [rows[9]] } }
    rerender(<GraphView {...props} loadSubItems />)
    expect(screen.getByRole('button', { name: 'Página 9' })).toBeTruthy()
    expect(bridge.ensureScope).toHaveBeenCalledTimes(2)
    bridge.streams = { ...bridge.streams, root: { ...bridge.streams.root, rows: rows.slice(0, 3) } }
    rerender(<GraphView {...props} loadSubItems={false} />)
    expect(bridge.ensureScope).toHaveBeenCalledTimes(2)
    rerender(<GraphView {...props} loadSubItems />)
    expect(bridge.ensureScope).toHaveBeenCalledTimes(3)
    expect(bridge.ensureScope).toHaveBeenLastCalledWith({ type: 'graph', parentId: 'row-2' })
  })
  it('keeps an evicted Graph ancestor reachable and loads continuation when keyboard focused', () => {
    const bridge = pagination('graph')
    bridge.streams = { 'graph:ancestor': { ...bridge.streams.root, scope: { type: 'graph', parentId: 'ancestor' }, rows: [rows[0]], total: 101 } }
    bridge.navigation = { ancestor: { id: 'ancestor', parentId: 'root', title: 'Ancestor' } }
    render(<GraphView rootId="root" rootTitle="Raiz" rows={[]} loadSubItems pagination={bridge} />)
    expect(screen.getByRole('button', { name: 'Ancestor' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Página 0' })).toBeTruthy()
    const more = screen.getByRole('button', { name: 'Mais 100 páginas' })
    fireEvent.focus(more)
    expect(bridge.loadNext).toHaveBeenCalledExactlyOnceWith({ type: 'graph', parentId: 'ancestor' })
    expect(bridge.pinRow).toHaveBeenCalledWith('ancestor', true)
  })
  it('suspends automatic loading after a stream error and offers explicit retry', () => {
    const bridge = pagination()
    bridge.streams.root.error = new Error('failed')
    bridge.retry = vi.fn()
    const { container } = render(<VirtualInfiniteList items={rows} itemKey={(row) => row.id} renderItem={(row) => <span>{row.id}</span>}
      pagination={bridge} scope={{ type: 'root' }} stream={bridge.streams.root} />)
    fireEvent.scroll(container.querySelector('[data-infinite-list]')!, { target: { scrollTop: 7700 } })
    expect(bridge.loadNext).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Não foi possível carregar. Tentar novamente' }))
    expect(bridge.retry).toHaveBeenCalledExactlyOnceWith({ type: 'root' })
  })

  it('shows authorized calendar totals when capped previews have no event for the day', () => {
    const bridge = pagination('calendar')
    bridge.projection!.initialDate = '2026-10-04'
    bridge.projection!.days = { '2026-10-05': 500 }
    bridge.streams.root.rows = []
    render(<CalendarView rows={[]} columns={[title, { id: 'date', title: 'Data', type: 'date' }]} pagination={bridge} />)
    expect(screen.getByRole('button', { name: '+500 itens' })).toBeTruthy()
    expect(bridge.ensureScope).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '+500 itens' }))
    expect(bridge.ensureScope).toHaveBeenCalledWith(expect.objectContaining({ type: 'calendar', day: '2026-10-05' }))
  })

  it('opens a Flow for a page loaded only in the Calendar day overflow', async () => {
    const bridge = pagination('calendar')
    bridge.projection!.initialDate = '2026-10-04'
    bridge.projection!.days = { '2026-10-05': 1 }
    bridge.streams.root.rows = []
    const scope = { type: 'calendar', from: '2026-09-27', to: '2026-10-31', day: '2026-10-05' } as const
    bridge.streams[pageViewScopeKey(scope)] = { ...bridge.streams.root, scope,
      rows: [{ id: 'overflow', cells: { page_title: { value: 'Página adicional' }, date: { value: '2026-10-05T00:00:00.000Z' } } }],
    }
    const props = {
      columns: [title, { id: 'date', title: 'Data', type: 'date' }, { id: 'flow', title: 'Aprovação', type: 'flow', flow: createDefaultFlowDefinition() }] satisfies HeaderCol[],
      rows: [],
      onFlowExecute: vi.fn(),
      onEditRow: vi.fn(),
    }
    const { rerender } = render(<CalendarView {...props} pagination={bridge} />)
    fireEvent.click(screen.getByRole('button', { name: '+1 itens' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Executar Aprovação' }))
    expect(screen.getByText('Executar para Página adicional.')).toBeTruthy()
    expect(bridge.pinRow).toHaveBeenCalledWith('overflow', true)
    expect(props.onEditRow).not.toHaveBeenCalled()

    rerender(<CalendarView {...props} pagination={{ ...bridge, deletedRowIds: ['overflow'] }} />)
    expect(screen.queryByRole('dialog', { name: 'Aprovação' })).toBeNull()
    expect(bridge.pinRow).toHaveBeenCalledWith('overflow', false)
  })

  it('adopts the server initial month after metadata arrives and preserves subsequent navigation', () => {
    const bridge = pagination('calendar')
    const projection = bridge.projection!
    bridge.projection = null
    bridge.streams.root.rows = []
    const columns: HeaderCol[] = [title, { id: 'date', title: 'Data', type: 'date' }]
    const { rerender } = render(<CalendarView rows={[]} columns={columns} pagination={bridge} />)
    expect(bridge.setScope).not.toHaveBeenCalled()
    bridge.projection = { ...projection, initialDate: '2025-05-06' }
    rerender(<CalendarView rows={[]} columns={columns} pagination={bridge} />)
    expect(screen.getByRole('heading', { name: 'maio' })).toBeTruthy()
    expect(bridge.setScope).toHaveBeenLastCalledWith({ type: 'calendar', from: '2025-04-27', to: '2025-05-31' })
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(screen.getByRole('heading', { name: 'junho' })).toBeTruthy()
    bridge.projection = { ...projection, initialDate: '2024-01-01' }
    rerender(<CalendarView rows={[]} columns={columns} pagination={bridge} />)
    expect(screen.getByRole('heading', { name: 'junho' })).toBeTruthy()
  })
})
