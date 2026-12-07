import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDatabasePagination } from './useDatabasePagination'
import { pageViewScopeKey, type PageViewQueryProjection, type PageViewQueryScope } from '@/shared/cubs-database/pageViewQueryContract'
import type { DataViewType, HeaderCol, ViewFiltersV2 } from 'cubs-database'
import { HeatmapView } from '@/shared/cubs-database/components/HeatmapView'
import { TimelineView } from '@/shared/cubs-database/components/TimelineView'
const queryView = vi.hoisted(() => vi.fn())
const listRelationOptions = vi.hoisted(() => vi.fn())
vi.mock('@/services/DatabaseService', () => ({ databaseService: { queryView, listRelationOptions } }))
vi.mock('@/hooks/useSocket', () => ({ useSocket: () => ({ socket: null }) }))
const filters: ViewFiltersV2 = { version: 2, updatedAt: null, clauses: [], groupBy: [], passthrough: [] }
const projection = (start = 0): PageViewQueryProjection => ({ version: 1, kind: 'table', pageId: 'page', viewId: 'view', queryKey: 'query', orderRevision: 1, total: 10000, windows: [{ key: 'root', scope: { type: 'root' }, rows: Array.from({ length: 50 }, (_, index) => ({ page_id: `row-${start + index}`, page_title: `Title ${start + index}`, page_columns: {} })), total: 10000, nextCursor: `cursor-${start + 50}`, previousCursor: start ? `cursor-${start}` : null }] })
function setup(enabled = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const onRows = vi.fn()
  const hook = renderHook(() => useDatabasePagination({ pageId: 'page', viewId: 'view', view: { view: 'table', name: 'Tabela' } as DataViewType, filters: { version: 2, updatedAt: null, clauses: [], groupBy: [], passthrough: [] }, enabled, onRows }), { wrapper })
  return { ...hook, onRows }
}
function dynamicSetup(kind: DataViewType['view'] = 'table', initialFilters = filters, initialView?: DataViewType, columns?: HeaderCol[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const onRows = vi.fn()
  const initialProps = { viewId: 'view', view: initialView ?? { view: kind, name: kind } as DataViewType, filters: initialFilters, columns }
  const hook = renderHook((props: typeof initialProps) => useDatabasePagination({ pageId: 'page', enabled: true, onRows, ...props }), { wrapper, initialProps })
  return { ...hook, onRows, initialProps }
}
function scopedProjection(scope: PageViewQueryScope, start = 0, kind: DataViewType['view'] = 'table') {
  const result = projection(start)
  result.kind = kind
  result.windows[0] = { ...result.windows[0], key: pageViewScopeKey(scope), scope }
  if (kind === 'board') result.selectColumnId = 'status'
  return result
}

const timelineColumns: HeaderCol[] = [
  { id: 'page_title', key: 'title', title: 'Nome', type: 'text' },
  { id: 'date', title: 'Entrega', type: 'date' },
]
const october = { type: 'calendar', from: '2026-10-01', to: '2026-10-31' } as const
const november = { type: 'calendar', from: '2026-11-01', to: '2026-11-30' } as const

function timelineProjection(period: Extract<PageViewQueryScope, { type: 'calendar' }>, title?: string): PageViewQueryProjection {
  const response = scopedProjection(period, 0, 'timeline')
  const rows = title ? [{
    page_id: 'delivery',
    page_title: title,
    page_columns: { date: {
      row_id: 'delivery-date', row_data: JSON.stringify({ value: `${period.from.slice(0, 7)}-05T00:00:00.000Z` }),
      column_type: 'date' as const, column_name: null, column_data: null,
    } },
  }] : []
  return { ...response, dateColumnId: 'date', total: rows.length, windows: [
    { ...response.windows[0], rows, total: rows.length, nextCursor: null },
  ] }
}

describe('SQL projection pagination transport', () => {
  beforeEach(() => { queryView.mockReset(); queryView.mockResolvedValue(projection()); listRelationOptions.mockReset() })
  it('renders dated pages from the Timeline projection across scales and periods', async () => {
    const octoberWeek = { type: 'calendar', from: '2026-10-05', to: '2026-10-11' } as const
    queryView.mockResolvedValueOnce({ ...timelineProjection(october, 'Entrega de outubro'), initialDate: '2026-10-05' })
      .mockResolvedValueOnce(timelineProjection(octoberWeek, 'Entrega de outubro'))
      .mockResolvedValueOnce(timelineProjection(october, 'Entrega de outubro'))
      .mockResolvedValueOnce(timelineProjection(november, 'Entrega de novembro'))

    const client = new QueryClient()
    const view = { view: 'timeline', name: 'Cronograma' } as DataViewType
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320)
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800)
    function Harness() {
      const { pagination } = useDatabasePagination({ pageId: 'page', viewId: 'view', view, columns: timelineColumns, enabled: true, filters, onRows: () => undefined })
      return <TimelineView pagination={pagination} columns={timelineColumns} rows={[]} />
    }
    const mounted = render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>)
    try {
      await screen.findByRole('button', { name: 'Editar Entrega de outubro' })
      expect(queryView).toHaveBeenCalledTimes(1)
      expect(queryView.mock.calls[0][2]).toMatchObject({ view: 'timeline', scope: { type: 'root' } })

      fireEvent.click(screen.getByRole('button', { name: 'Semana' }))
      await screen.findByRole('button', { name: 'Editar Entrega de outubro' })
      fireEvent.click(screen.getByRole('button', { name: 'Mês' }))
      await screen.findByRole('button', { name: 'Editar Entrega de outubro' })
      fireEvent.click(screen.getByRole('button', { name: 'Próximo período' }))
      await screen.findByRole('button', { name: 'Editar Entrega de novembro' })
      expect(queryView.mock.calls.slice(1).map(call => call[2].scope)).toEqual([octoberWeek, october, november])
      expect(screen.queryByRole('button', { name: 'Editar Entrega de outubro' })).toBeNull()
    } finally {
      mounted.unmount()
      client.clear()
      height.mockRestore()
      width.mockRestore()
    }
  })
  it('finds the first dated Timeline page even when its date is outside the initial empty month', async () => {
    queryView.mockResolvedValueOnce({ ...projection(), kind: 'timeline', windows: [] })
      .mockResolvedValueOnce({ ...timelineProjection(october), initialDate: '2026-10-01' })
      .mockResolvedValueOnce({ ...timelineProjection(november, 'Primeira entrega'), initialDate: '2026-11-05' })
    const hook = dynamicSetup('timeline', filters, undefined, timelineColumns.slice(0, 1))
    await waitFor(() => expect(hook.result.current.pagination.projection?.kind).toBe('timeline'))

    hook.rerender({ ...hook.initialProps, columns: timelineColumns })
    await waitFor(() => expect(hook.result.current.pagination.streams[pageViewScopeKey(october)]?.total).toBe(0))
    act(() => hook.result.current.bridge.onEvent({
      type: 'cell-updated',
      payload: { pageId: 'page', rowId: 'delivery', columnId: 'date', columnType: 'date', value: '2026-11-05T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', originUserId: 'user' },
    }))

    await waitFor(() => expect(hook.result.current.pagination.projection?.initialDate).toBe('2026-11-05'))
    expect(hook.result.current.pagination.streams[pageViewScopeKey(november)]?.rows.map(row => row.id)).toEqual(['delivery'])
    expect(hook.result.current.pagination.streams[pageViewScopeKey(october)]).toBeUndefined()
    expect(queryView.mock.calls.map(call => call[2].scope)).toEqual([{ type: 'root' }, { type: 'root' }, { type: 'root' }])
  })
  it('loads heatmap day details through the real hook, preserving aggregates and isolating delayed day responses', async () => {
    const days = { '2026-10-01': { total: 70, checked: 13 }, '2026-10-02': { total: 0, checked: 0 } }
    const period = { type: 'heatmap', from: '2026-10-01', to: '2026-10-02' } as const
    let finishDay!: (response: PageViewQueryProjection) => void
    queryView.mockImplementation(async (_page, _view, input) => {
      if (!input.scope?.day) return { ...projection(), kind: 'heatmap', windows: [], heatmapDays: days }
      if (input.scope.day === '2026-10-01' && !input.cursor) return new Promise<PageViewQueryProjection>((resolve) => { finishDay = resolve })
      if (input.scope.day === '2026-10-02') return { ...scopedProjection(input.scope, 0, 'heatmap'), windows: [{ ...scopedProjection(input.scope).windows[0], rows: [], total: 0, nextCursor: null }], heatmapDays: days }
      return { ...scopedProjection(input.scope, 50, 'heatmap'), heatmapDays: days }
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const config = { version: 2 as const, dateColumnId: 'date', checkboxColumnIds: ['done', 'review'], period: { mode: 'year' as const } }
    const view = { view: 'heatmap', name: 'Mapa', heatmap: config } as DataViewType
    function Harness() {
      const { pagination } = useDatabasePagination({ pageId: 'page', viewId: 'view', view, enabled: true, filters, onRows: () => undefined })
      return <HeatmapView config={config} pagination={pagination} columns={[]} />
    }
    const mounted = render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>)
    fireEvent.click(await screen.findByRole('button', { name: /^1 de outubro/i }))
    await waitFor(() => expect(finishDay).toBeTypeOf('function'))
    expect(screen.getByText('Carregando páginas…')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^2 de outubro/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^2 de outubro/i }))
    await act(async () => finishDay({ ...scopedProjection({ ...period, day: '2026-10-01' }, 0, 'heatmap'), heatmapDays: days }))
    await screen.findByText('Nenhuma página neste dia.')
    expect(screen.queryByRole('button', { name: 'Title 0' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^1 de outubro/i }))
    await screen.findByRole('button', { name: 'Title 0' })
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    await screen.findByRole('button', { name: 'Title 99' })
    expect(screen.getAllByRole('button', { name: /^Title / })).toHaveLength(100)
    mounted.unmount()
    client.clear()
  })
  it.each(['done', 'review', 'date'])('refreshes heatmap aggregates after a realtime change to %s outside loaded rows', async (columnId) => {
    const days = { '2026-10-01': { total: 70, checked: 13 } }
    queryView.mockResolvedValue({ ...projection(), kind: 'heatmap', windows: [], heatmapDays: days })
    const heatmap = { version: 2 as const, dateColumnId: 'date', checkboxColumnIds: ['done', 'review'], period: { mode: 'year' as const } }
    const hook = dynamicSetup('heatmap', filters, { view: 'heatmap', name: 'Mapa', heatmap } as DataViewType)
    await waitFor(() => expect(hook.result.current.pagination.projection?.heatmapDays).toEqual(days))
    const freshDays = { '2026-10-01': { total: 70, checked: 14 } }
    queryView.mockResolvedValue({ ...projection(), kind: 'heatmap', windows: [], heatmapDays: freshDays })
    act(() => hook.result.current.bridge.onEvent({ type: 'cell-updated', payload: {
      pageId: 'page', rowId: 'unseen', columnId, columnType: columnId === 'date' ? 'date' : 'checkbox',
      value: columnId === 'date' ? '2026-10-01T00:00:00.000Z' : true, updatedAt: '2026-10-24T12:00:00.000Z', originUserId: 'user',
    } }))
    await waitFor(() => expect(hook.result.current.pagination.projection?.heatmapDays).toEqual(freshDays))
    hook.unmount()
  })
  it('retains titles across batches and refreshes a title without losing other loaded relations', async () => {
    const first = projection()
    first.relationTargets = { first: { id: 'first', title: 'Primeira página' } }
    queryView.mockResolvedValueOnce(first)
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const second = projection(50)
    second.relationTargets = { second: { id: 'second', title: 'Segunda página' } }
    queryView.mockResolvedValueOnce(second)
    act(() => hook.result.current.pagination.loadNext({ type: 'root' }))
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows).toHaveLength(100))
    expect(hook.result.current.pagination.projection?.relationTargets).toEqual({ ...first.relationTargets, ...second.relationTargets })
    const refreshed = { ...first, relationTargets: { first: { id: 'first', title: null } } }
    queryView.mockResolvedValueOnce(refreshed).mockResolvedValueOnce(second)
    act(() => hook.result.current.bridge.onResync())
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(4))
    await waitFor(() => expect(hook.result.current.pagination.projection?.relationTargets).toEqual({
      ...refreshed.relationTargets, ...second.relationTargets,
    }))
  })

  it('shares picker titles with the projection without refetching rows or recreating the loader', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const loader = hook.result.current.loadRelationOptions
    const target = { id: 'target', title: 'Título já carregado' }
    listRelationOptions.mockResolvedValue({ items: [target], nextCursor: null })
    await act(async () => { await loader('destination', { search: 'Título' }) })
    expect(hook.result.current.pagination.projection?.relationTargets?.target).toEqual(target)
    expect(hook.result.current.loadRelationOptions).toBe(loader)
    expect(queryView).toHaveBeenCalledTimes(1)
  })

  it('does not restore picker data after access is revoked', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let resolve!: (value: { items: { id: string; title: string }[]; nextCursor: null }) => void
    listRelationOptions.mockImplementation(() => new Promise((done) => { resolve = done }))
    const pending = hook.result.current.loadRelationOptions('destination')
    act(() => hook.result.current.bridge.onAccessDenied())
    await act(async () => { resolve({ items: [{ id: 'hidden', title: 'Private' }], nextCursor: null }); await pending })
    expect(hook.result.current.pagination.projection).toBeNull()
  })

  it.each(['commit', 'rollback'] as const)('resumes invalidation after a slow relation write %s, including concurrent writes', async (finish) => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let first!: ReturnType<typeof hook.result.current.bridge.onLocalMutation>
    let second!: typeof first
    act(() => {
      first = hook.result.current.bridge.onLocalMutation([{ rowId: 'row-0', columnId: 'relation', value: ['one'], previousValue: undefined }])
      second = hook.result.current.bridge.onLocalMutation([{ rowId: 'row-1', columnId: 'relation', value: ['two'], previousValue: undefined }])
      hook.result.current.bridge.onResync()
    })
    await act(async () => { await new Promise((done) => setTimeout(done, 230)) })
    act(() => first[finish]())
    expect(queryView).toHaveBeenCalledTimes(1)
    act(() => second[finish]())
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
  })

  it('resumes a queued next page after a local write completes', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let mutation!: ReturnType<typeof hook.result.current.bridge.onLocalMutation>
    queryView.mockResolvedValueOnce(projection(50))
    act(() => {
      mutation = hook.result.current.bridge.onLocalMutation([{ rowId: 'row-0', columnId: 'relation', value: ['one'], previousValue: undefined }])
      hook.result.current.pagination.loadNext({ type: 'root' })
    })
    expect(queryView).toHaveBeenCalledTimes(1)
    act(() => mutation.commit())
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows).toHaveLength(100))
    expect(queryView).toHaveBeenCalledTimes(2)
  })
  it('loads one initial batch and advances by the API cursor', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    expect(queryView).toHaveBeenCalledTimes(1)
    expect(queryView.mock.calls[0][2]).toMatchObject({ view: 'table', filters, limit: 50 })
    queryView.mockResolvedValueOnce(projection(50))
    act(() => hook.result.current.pagination.loadNext({ type: 'root' }))
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows).toHaveLength(100))
    expect(queryView.mock.calls[1][2].cursor).toBe('cursor-50')
  })
  it('settles the initial loading indicator when the browser is offline and the request fails', async () => {
    const wasOnline = onlineManager.isOnline()
    onlineManager.setOnline(false)
    try {
      const failure = new Error('offline')
      queryView.mockRejectedValueOnce(failure)
      const hook = dynamicSetup('grid')
      await waitFor(() => expect(hook.result.current.pagination.error).toBe(failure))
      expect(hook.result.current.pagination.loading).toBe(false)
      expect(queryView).toHaveBeenCalledTimes(1)
    } finally {
      onlineManager.setOnline(wasOnline)
    }
  })
  it('refreshes a Grid after creation in the background and keeps the first batch at the beginning', async () => {
    const hook = dynamicSetup('grid')
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let finish!: (value: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    act(() => {
      hook.result.current.bridge.onCreatedRow({ id: 'new-product', cells: {} })
      hook.result.current.bridge.onResync()
    })
    const visible = hook.result.current.pagination
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    expect(hook.result.current.pagination).toBe(visible)
    expect(hook.result.current.pagination.loading).toBe(false)
    expect(hook.result.current.pagination.streams.root.rows.at(-1)?.id).toBe('new-product')
    expect(queryView.mock.calls[1][2].anchorId).toBeUndefined()
    await act(async () => finish(projection()))
    await waitFor(() => expect(hook.result.current.pagination.streams.root.isFetching).toBe(false))
    expect(hook.result.current.pagination.streams.root.hasPreviousPage).toBe(false)
    expect(queryView).toHaveBeenCalledTimes(2)
  })
  it('does not materialize an unseen row from a socket fact', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    act(() => hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'unseen', title: 'Changed', updatedAt: new Date().toISOString(), originUserId: 'user' } }))
    expect(hook.result.current.pagination.streams.root.rows).toHaveLength(50)
    expect(queryView).toHaveBeenCalledTimes(1)
  })
  it('materializa row-created uma vez sem reconciliar todas as janelas', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const created = { type: 'row-created' as const, payload: {
      pageId: 'page', rowId: 'new-page', updatedAt: '2026-10-12T12:00:00.000Z', originUserId: 'user',
    } }

    act(() => hook.result.current.bridge.onStructure(created))
    expect(hook.result.current.pagination.streams.root.rows.at(-1)).toEqual({ id: 'new-page', cells: {} })

    // O HTTP pode voltar depois do eco do socket. O merge continua único e
    // nenhum timer de invalidação deve abrir buscas para as janelas retidas.
    act(() => hook.result.current.bridge.onCreatedRow({ id: 'new-page', cells: {} }))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 230)) })
    expect(hook.result.current.pagination.streams.root.rows.filter((row) => row.id === 'new-page')).toHaveLength(1)
    expect(queryView).toHaveBeenCalledTimes(1)
  })
  it('places a new Graph child under its parent while the branch read is pending', async () => {
    const root = { type: 'graph', parentId: 'page' } as const
    const childScope = { type: 'graph', parentId: 'row-0' } as const
    queryView.mockResolvedValueOnce(scopedProjection(root, 0, 'graph'))
    const hook = dynamicSetup('graph')
    await waitFor(() => expect(hook.result.current.pagination.streams['graph:page']?.rows).toHaveLength(50))
    let finish!: (result: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    act(() => hook.result.current.pagination.ensureScope(childScope))
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    act(() => hook.result.current.bridge.onCreatedRow({ id: 'child', cells: {} }, 'row-0'))
    expect(hook.result.current.pagination.streams['graph:row-0']?.rows.map(row => row.id)).toEqual(['child'])
    expect(hook.result.current.pagination.streams['graph:page'].rows).toHaveLength(50)
    const branch = scopedProjection(childScope, 50, 'graph')
    branch.windows[0].rows = [{ page_id: 'child', page_title: 'Nova página', page_columns: {} }]
    await act(async () => finish(branch))
    await waitFor(() => expect(hook.result.current.pagination.streams['graph:row-0'].rows).toEqual([
      { id: 'child', cells: { page_title: { value: 'Nova página' } } },
    ]))
  })
  it('hydrates the new Lote index outside retained windows and accepts recalculated values while pinned', async () => {
    const columns: HeaderCol[] = [{ id: 'lote', title: 'Lote', type: 'formula', formula: { version: 1, source: 'padStart(toText(index()), 4, "0")', revision: 1 } }]
    const hook = dynamicSetup('table', filters, undefined, columns)
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const calculated = { page_id: 'new-lote', page_title: null, page_columns: { lote: { row_id: null, row_data: JSON.stringify({ value: '#0051' }), column_name: 'Lote', column_type: 'formula' as const, column_data: null } } }
    queryView.mockImplementation(async (_page, _view, input) => ({ ...projection(), includedRows: input.includeRowIds?.includes('new-lote') ? [calculated] : [] }))
    act(() => {
      hook.result.current.bridge.onCreatedRow({ id: 'new-lote', cells: {} })
      hook.result.current.pagination.pinRow?.('new-lote', true)
      hook.result.current.pagination.onInteractionChange?.(true)
    })
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.find((row) => row.id === 'new-lote')?.cells.lote?.value).toBe('#0051'))
    expect(hook.result.current.pagination.streams.root.rows).toHaveLength(51)
    calculated.page_columns.lote.row_data = JSON.stringify({ value: '#0052' })
    act(() => hook.result.current.bridge.onResync())
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.find((row) => row.id === 'new-lote')?.cells.lote?.value).toBe('#0052'))
    hook.unmount()
  })
  it('does not let a pinned local birth override an authoritative formula in a window', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    act(() => { hook.result.current.bridge.onCreatedRow({ id: 'new-lote', cells: {} }); hook.result.current.pagination.pinRow?.('new-lote', true) })
    const fresh = projection()
    fresh.windows[0].rows.push({ page_id: 'new-lote', page_title: 'Novo lote', page_columns: { lote: { row_id: null, row_data: '{"value":"#0051"}', column_name: 'Lote', column_type: 'formula', column_data: null } } })
    queryView.mockResolvedValue(fresh)
    act(() => hook.result.current.bridge.onResync())
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.find((row) => row.id === 'new-lote')?.cells.lote?.value).toBe('#0051'))
    hook.unmount()
  })
  it('reissues a stale hydration during editing and drops a created row if it is no longer authorized', async () => {
    const columns: HeaderCol[] = [{ id: 'lote', title: 'Lote', type: 'formula' }]
    const hook = dynamicSetup('table', filters, undefined, columns)
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let finish!: (value: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const includedRows = [{ page_id: 'new-lote', page_title: null, page_columns: { lote: { row_id: null, row_data: '{"value":"#0051"}', column_name: 'Lote', column_type: 'formula' as const, column_data: null } } }]
    queryView.mockResolvedValue({ ...projection(), windows: [], includedRows })
    act(() => {
      hook.result.current.bridge.onCreatedRow({ id: 'new-lote', cells: {} })
      hook.result.current.pagination.onInteractionChange?.(true)
    })
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    act(() => hook.result.current.bridge.onResync())
    await act(async () => finish({ ...projection(), windows: [], includedRows: [] }))
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.find((row) => row.id === 'new-lote')?.cells.lote?.value).toBe('#0051'))
    queryView.mockResolvedValue({ ...projection(), windows: [], includedRows: [] })
    act(() => hook.result.current.bridge.onResync())
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.some((row) => row.id === 'new-lote')).toBe(false))
    hook.unmount()
  })
  it('não reconcilia as rows quando uma coluna vazia é criada', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const firstRow = hook.result.current.pagination.streams.root.rows[0]

    act(() => hook.result.current.bridge.onEvent({
      type: 'column-created',
      payload: {
        pageId: 'page',
        columnId: 'new-column',
        column: { id: 'new-column', name: 'Nova coluna', type: 'text', data: {} },
        updatedAt: '2026-10-12T12:00:01.000Z',
        originUserId: 'user',
      },
    }))
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 230)) })

    expect(queryView).toHaveBeenCalledTimes(1)
    expect(hook.result.current.pagination.streams.root.rows[0]).toBe(firstRow)
    expect(hook.result.current.pagination.loading).toBe(false)
    expect(hook.result.current.pagination.streams.root.isFetching).toBe(false)
  })
  it('confirma uma célula sem dependências sem reler páginas ou alterar as outras rows', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const other = hook.result.current.pagination.streams.root.rows[1]
    act(() => hook.result.current.bridge.onLocalMutation([{ rowId: 'row-0', columnId: 'note', value: 'novo', previousValue: undefined }]).commit())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 230)) })
    expect(queryView).toHaveBeenCalledTimes(1)
    expect(hook.result.current.pagination.streams.root.rows[0].cells.note?.value).toBe('novo')
    expect(hook.result.current.pagination.streams.root.rows[1]).toBe(other)
  })
  it('não apaga uma página criada fora da janela ao encerrar o editor', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const row = { id: 'new-page', cells: { page_title: { value: 'Página nova' } } }
    act(() => { hook.result.current.bridge.onCreatedRow(row); hook.result.current.pagination.pinRow?.(row.id, true) })
    act(() => hook.result.current.pagination.pinRow?.(row.id, false))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 230)) })
    expect(hook.result.current.pagination.streams.root.rows.at(-1)).toBe(row)
    expect(queryView).toHaveBeenCalledTimes(1)
  })
  it('reconcilia em background uma dependência confirmada pelo Flow que não estava na prévia local', async () => {
    queryView.mockResolvedValue(scopedProjection({ type: 'board', optionId: 'one' }, 0, 'board'))
    const hook = dynamicSetup('board')
    await waitFor(() => expect(hook.result.current.pagination.streams['board:one']?.rows).toHaveLength(50))
    let resolve!: (value: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise<PageViewQueryProjection>(done => { resolve = done }))
    act(() => hook.result.current.bridge.onLocalMutation([]).commit([
      { rowId: 'row-0', columnId: 'status', value: 'two', previousValue: 'one' },
    ]))
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
    expect(hook.result.current.pagination.loading).toBe(false)
    expect(hook.result.current.pagination.streams['board:one'].isFetching).toBe(false)
    expect(hook.result.current.pagination.streams['board:one'].rows).toHaveLength(49)
    await act(async () => { resolve(scopedProjection({ type: 'board', optionId: 'one' }, 1, 'board')); await Promise.resolve() })
  })
  it('não deixa um eco row-created vazio apagar células já confirmadas localmente', async () => {
    queryView.mockResolvedValue(scopedProjection({ type: 'board', optionId: 'one' }, 0, 'board'))
    const hook = dynamicSetup('board')
    await waitFor(() => expect(hook.result.current.pagination.streams['board:one']?.rows).toHaveLength(50))
    const created = {
      id: 'new-page',
      cells: {
        page_title: { value: 'Nova página' },
        status: { value: 'one' },
        note: { value: 'valor local mais novo' },
      },
    }

    act(() => hook.result.current.bridge.onCreatedRow(created))
    act(() => hook.result.current.bridge.onStructure({
      type: 'row-created',
      payload: {
        pageId: 'page',
        rowId: 'new-page',
        updatedAt: '2026-10-12T12:00:02.000Z',
        originUserId: 'user',
      },
    }))

    const rows = Object.values(hook.result.current.pagination.streams).flatMap((stream) => stream.rows)
    expect(rows.filter((row) => row.id === 'new-page')).toEqual([created])
    expect(hook.result.current.pagination.streams['board:one'].rows.at(-1)).toEqual(created)
  })
  it('keeps reference identities for unaffected cards and clears revoked data', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const unaffected = hook.result.current.pagination.streams.root.rows[1]
    act(() => hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'row-0', title: 'Changed', updatedAt: new Date().toISOString(), originUserId: 'user' } }))
    expect(hook.result.current.pagination.streams.root.rows[1]).toBe(unaffected)
    act(() => hook.result.current.bridge.onAccessDenied())
    expect(hook.result.current.pagination.projection).toBeNull()
    expect(hook.result.current.pagination.streams).toEqual({})
  })
  it('does not fetch document/form rows when disabled', async () => {
    const hook = setup(false)
    await act(async () => {})
    expect(queryView).not.toHaveBeenCalled()
    expect(hook.result.current.pagination.streams).toEqual({})
  })
  it('starts every new owner at root after a Calendar period was selected', async () => {
    queryView.mockImplementation(async (_page: string, _view: string, input: { scope: PageViewQueryScope }) => scopedProjection(input.scope))
    const hook = dynamicSetup('calendar', filters, undefined, [
      { id: 'date', title: 'Data', type: 'date' },
    ])
    await waitFor(() => expect(hook.result.current.pagination.projection).not.toBeNull())
    act(() => hook.result.current.pagination.setScope({ type: 'calendar', from: '2026-10-01', to: '2026-10-31' }))
    await waitFor(() => expect(queryView.mock.calls.at(-1)?.[2].scope.type).toBe('calendar'))
    for (const kind of ['board', 'table', 'graph'] as const) {
      const count = queryView.mock.calls.length
      hook.rerender({ ...hook.initialProps, viewId: kind, view: { view: kind, name: kind } as DataViewType })
      await waitFor(() => expect(queryView.mock.calls.length).toBeGreaterThan(count))
      expect(queryView.mock.calls[count][2].scope).toEqual({ type: 'root' })
      await waitFor(() => expect(hook.result.current.pagination.projection).not.toBeNull())
    }
  })
  it('keeps cached rows and pins when only presentation or filter ACK metadata changes', async () => {
    const hook = dynamicSetup('board')
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const row = hook.result.current.pagination.streams.root.rows[0]
    const callbacks = hook.result.current.pagination
    act(() => hook.result.current.pagination.pinRow?.(row.id, true))
    hook.rerender({ ...hook.initialProps, filters: { ...filters, updatedAt: '2026-10-05T12:00:00.000Z', passthrough: [['tracking', 'on']] }, view: { ...hook.initialProps.view, name: 'Quadros', board: { propertyIds: ['date'], showPropertyLabels: false, collapsedOptionIds: ['one'], optionOrder: ['two', 'one'] } } })
    await act(async () => {})
    expect(queryView).toHaveBeenCalledTimes(1)
    expect(hook.result.current.pagination.streams.root.rows[0]).toBe(row)
    expect(hook.result.current.pagination.pinRow).toBe(callbacks.pinRow)
    expect(hook.result.current.pagination.onInteractionChange).toBe(callbacks.onInteractionChange)
    queryView.mockResolvedValueOnce(projection(50))
    act(() => hook.result.current.pagination.loadNext({ type: 'root' }))
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
    expect(queryView.mock.calls[1][2].filters.updatedAt).toBe('2026-10-05T12:00:00.000Z')
  })
  it('does not repeat a cursor during rapid scroll or response publication', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let resolve!: (value: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise<PageViewQueryProjection>((done) => { resolve = done }))
    act(() => { for (let index = 0; index < 20; index++) hook.result.current.pagination.loadNext({ type: 'root' }) })
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
    queryView.mockResolvedValue(projection(100))
    await act(async () => { resolve(projection(50)); await Promise.resolve(); for (let index = 0; index < 20; index++) hook.result.current.pagination.loadNext({ type: 'root' }) })
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.length).toBeGreaterThanOrEqual(100))
    expect(queryView.mock.calls.filter((call) => call[2].cursor === 'cursor-50')).toHaveLength(1)
  })
  it('retains a newly created card and its latest properties until all editor pins finish', async () => {
    queryView.mockResolvedValue(scopedProjection({ type: 'board', optionId: 'one' }, 0, 'board'))
    const hook = dynamicSetup('board')
    await waitFor(() => expect(hook.result.current.pagination.streams['board:one']?.rows).toHaveLength(50))
    const draft = { id: 'new-page', cells: { page_title: { value: 'New' }, status: { value: 'one' }, note: { value: 'original' } } }
    act(() => hook.result.current.bridge.onCreatedRow(draft))
    expect(hook.result.current.pagination.streams['board:one'].rows.at(-1)?.id).toBe('new-page')
    act(() => {
      hook.result.current.pagination.pinRow?.('new-page', true)
      hook.result.current.pagination.pinRow?.('new-page', true)
      hook.result.current.pagination.onInteractionChange?.(true)
      hook.result.current.bridge.onLocalMutation([
        { rowId: draft.id, columnId: 'page_title', value: 'Edited', previousValue: 'New' },
        { rowId: draft.id, columnId: 'note', value: 'latest', previousValue: 'original' },
      ]).commit()
      hook.result.current.bridge.onResync()
    })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 230)) })
    expect(queryView).toHaveBeenCalledTimes(1)
    act(() => hook.result.current.pagination.pinRow?.('new-page', false))
    const retained = hook.result.current.pagination.streams['board:one'].rows.at(-1)
    expect(retained?.cells.page_title?.value).toBe('Edited')
    expect(retained?.cells.status?.value).toBe('one')
    expect(retained?.cells.note?.value).toBe('latest')
    expect(hook.onRows.mock.calls.at(-1)?.[0].at(-1)?.id).toBe('new-page')
    act(() => { hook.result.current.pagination.pinRow?.('new-page', false); hook.result.current.pagination.onInteractionChange?.(false) })
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
    expect(hook.result.current.pagination.streams['board:one'].rows.at(-1)?.cells.note?.value).toBe('latest')
  })
  it('rejects older facts for loaded root and Graph branch cells, accepting timestamp ties', async () => {
    const hook = dynamicSetup('graph')
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    queryView.mockResolvedValueOnce(scopedProjection({ type: 'graph', parentId: 'branch' }, 100, 'graph'))
    act(() => hook.result.current.pagination.ensureScope({ type: 'graph', parentId: 'branch' }))
    await waitFor(() => expect(hook.result.current.pagination.streams['graph:branch']?.rows).toHaveLength(50))
    for (const [pageId, rowId, key] of [['page', 'row-0', 'root'], ['branch', 'row-100', 'graph:branch']]) {
      const fact = (title: string, updatedAt: string) => ({ type: 'row-updated' as const, payload: { pageId, rowId, title, updatedAt, originUserId: 'user' } })
      act(() => { hook.result.current.bridge.onEvent(fact('Newest', '2026-10-05T12:00:02.000Z')); hook.result.current.bridge.onEvent(fact('Older', '2026-10-05T12:00:01.000Z')) })
      expect(hook.result.current.pagination.streams[key].rows[0].cells.page_title?.value).toBe('Newest')
      act(() => hook.result.current.bridge.onEvent(fact('Same millisecond', '2026-10-05T12:00:02.000Z')))
      expect(hook.result.current.pagination.streams[key].rows[0].cells.page_title?.value).toBe('Same millisecond')
    }
  })
  it('holds a failed stream until explicit retry instead of a scroll feedback loop', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    const failure = Object.assign(new Error('failed'), { status: 500 })
    queryView.mockRejectedValueOnce(failure)
    act(() => hook.result.current.pagination.loadNext({ type: 'root' }))
    await waitFor(() => expect(hook.result.current.pagination.streams.root.error).toBe(failure))
    act(() => { for (let index = 0; index < 20; index++) { hook.result.current.pagination.loadNext({ type: 'root' }); hook.result.current.pagination.ensureScope({ type: 'root' }) } })
    await act(async () => {})
    expect(queryView).toHaveBeenCalledTimes(2)
    queryView.mockResolvedValueOnce(projection(50))
    act(() => hook.result.current.pagination.retry?.({ type: 'root' }))
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows).toHaveLength(100))
    expect(hook.result.current.pagination.streams.root.error).toBeUndefined()
    expect(queryView).toHaveBeenCalledTimes(3)
  })
  it('exposes initial failure and retries once without materializing rows', async () => {
    const failure = Object.assign(new Error('offline'), { status: 500 })
    queryView.mockRejectedValueOnce(failure)
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.error).toBe(failure))
    expect(hook.result.current.pagination.projection).toBeNull()
    act(() => hook.result.current.pagination.retry?.())
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows).toHaveLength(50))
    expect(queryView).toHaveBeenCalledTimes(2)
  })
  describe('409 da consulta (view/seleção mudou entre a leitura e a consulta)', () => {
    const conflict = (code = 'VIEW_CHANGED') => Object.assign(new Error('A visualização mudou. Recarregue a página.'), { status: 409, code })
    function conflictSetup() {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
      const onReloadMetadata = vi.fn()
      const hook = renderHook(() => useDatabasePagination({ pageId: 'page', viewId: 'view', view: { view: 'table', name: 'Tabela' } as DataViewType, filters, enabled: true, onRows: vi.fn(), onReloadMetadata }), { wrapper })
      return { ...hook, onReloadMetadata }
    }

    it('relê os metadados e recupera a carga inicial após VIEW_CHANGED, sem exigir F5', async () => {
      queryView.mockRejectedValueOnce(conflict())
      const hook = conflictSetup()
      await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50), { timeout: 3000 })
      expect(hook.onReloadMetadata).toHaveBeenCalledTimes(1)
      expect(hook.result.current.pagination.error).toBeUndefined()
      expect(queryView).toHaveBeenCalledTimes(2)
    })

    it('expõe o erro só depois das novas tentativas e o "Tentar novamente" relê os metadados', async () => {
      queryView.mockRejectedValueOnce(conflict()).mockRejectedValueOnce(conflict()).mockRejectedValueOnce(conflict()).mockRejectedValueOnce(conflict())
      const hook = conflictSetup()
      await waitFor(() => expect(hook.result.current.pagination.error).toBeTruthy(), { timeout: 5000 })
      expect(queryView).toHaveBeenCalledTimes(4)
      expect(hook.onReloadMetadata).toHaveBeenCalledTimes(3)
      act(() => hook.result.current.pagination.retry?.())
      await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
      expect(hook.onReloadMetadata).toHaveBeenCalledTimes(4)
      expect(hook.result.current.pagination.error).toBeUndefined()
    })

    it('tenta de novo um lote seguinte após 409 em vez de prender o stream', async () => {
      const hook = conflictSetup()
      await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
      queryView.mockRejectedValueOnce(conflict('SELECTION_CHANGED')).mockRejectedValueOnce(conflict('SELECTION_CHANGED'))
      queryView.mockResolvedValueOnce(projection(50))
      act(() => hook.result.current.pagination.loadNext({ type: 'root' }))
      await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.length).toBeGreaterThanOrEqual(50), { timeout: 3000 })
      await waitFor(() => expect(queryView).toHaveBeenCalledTimes(4), { timeout: 3000 })
      expect(hook.result.current.pagination.streams.root.error).toBeUndefined()
      expect(hook.onReloadMetadata).not.toHaveBeenCalled()
    })
  })
  it('never rehydrates a revoked view from a late response', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    let resolve!: (value: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise<PageViewQueryProjection>((done) => { resolve = done }))
    act(() => hook.result.current.pagination.loadNext({ type: 'root' }))
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
    act(() => hook.result.current.bridge.onAccessDenied())
    await act(async () => { resolve(projection(50)); await Promise.resolve(); hook.result.current.bridge.onResync() })
    expect(hook.result.current.pagination.projection).toBeNull()
    expect(hook.result.current.pagination.streams).toEqual({})
    expect(hook.onRows.mock.calls.at(-1)?.[0]).toEqual([])
    expect(queryView).toHaveBeenCalledTimes(2)
  })
  it('preserves measured spacer heights and the incoming previous batch across global eviction', async () => {
    queryView.mockImplementation(async (_page: string, _view: string, input: { cursor?: string; direction?: string }) => projection(input.cursor ? Number(input.cursor.split('-')[1]) - (input.direction === 'previous' ? 50 : 0) : 0))
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    for (let index = 1; index <= 5; index++) {
      const current = hook.result.current.pagination.streams.root
      act(() => { hook.result.current.pagination.reportWindow?.('root', { height: current.rows.length * 40, firstId: current.rows.at(-1)?.id, lastId: current.rows.at(-1)?.id }); hook.result.current.pagination.loadNext({ type: 'root' }) })
      await waitFor(() => expect(hook.result.current.pagination.streams.root.rows.at(-1)?.id).toBe(`row-${index * 50 + 49}`))
    }
    expect(hook.result.current.pagination.streams.root.rows).toHaveLength(250)
    expect(hook.result.current.pagination.streams.root.beforeHeight).toBe(2000)
    act(() => { hook.result.current.pagination.reportWindow?.('root', { height: 10000, firstId: 'row-50', lastId: 'row-99' }); hook.result.current.pagination.loadPrevious({ type: 'root' }) })
    await waitFor(() => expect(hook.result.current.pagination.streams.root.rows[0].id).toBe('row-0'))
    expect(hook.result.current.pagination.streams.root.rows).toHaveLength(250)
    expect(hook.result.current.pagination.streams.root.beforeHeight).toBe(0)
    expect(hook.result.current.pagination.streams.root.afterHeight).toBe(2000)
  })
  it('refreshes grouped metadata authoritatively without losing previously loaded header pages', async () => {
    const group = (key: string, total = 3) => ({ key, label: key, total, path: [] })
    queryView.mockResolvedValueOnce({ ...projection(), groups: [group('one'), group('two')], groupsNextCursor: 'header-next' })
    const hook = dynamicSetup('table', { ...filters, groupBy: ['status'] })
    await waitFor(() => expect(hook.result.current.pagination.projection?.groups).toHaveLength(2))
    queryView.mockResolvedValueOnce({ ...projection(), windows: [], groups: [group('later')], groupsNextCursor: null })
    act(() => hook.result.current.pagination.loadGroups?.())
    await waitFor(() => expect(hook.result.current.pagination.projection?.groups).toHaveLength(3))
    queryView.mockImplementation(async (_page, _view, input) => ({ ...projection(), windows: input.metadataOnly ? [] : projection().windows, groups: [group('two', 4), group('one', 5)], groupsNextCursor: 'header-fresh' }))
    act(() => hook.result.current.bridge.onResync())
    await waitFor(() => expect(hook.result.current.pagination.projection?.groups?.[0].total).toBe(4))
    expect(hook.result.current.pagination.projection?.groups?.map((entry) => entry.key)).toEqual(['two', 'one', 'later'])
    expect(hook.result.current.pagination.projection?.groupsNextCursor).toBeNull()
  })
  it('keeps only ancestor navigation metadata when Graph hydration evicts the root batch', async () => {
    queryView.mockImplementation(async (_page: string, _view: string, input: { scope: PageViewQueryScope }) => scopedProjection(input.scope, input.scope.type === 'graph' ? Number(input.scope.parentId.slice(4)) * 100 + 100 : 0, 'graph'))
    const hook = dynamicSetup('graph')
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    for (let index = 0; index < 5; index++) {
      act(() => hook.result.current.pagination.ensureScope({ type: 'graph', parentId: `row-${index}` }))
      await waitFor(() => expect(hook.result.current.pagination.streams[`graph:row-${index}`]?.rows).toHaveLength(50))
    }
    expect(Object.values(hook.result.current.pagination.streams).flatMap((stream) => stream.rows)).toHaveLength(250)
    expect(Object.keys(hook.result.current.pagination.navigation ?? {})).toHaveLength(5)
    expect(hook.result.current.pagination.navigation?.['row-0']).toEqual({ id: 'row-0', title: 'Title 0', parentId: 'page' })
    expect(hook.result.current.pagination.streams.root).toBeUndefined()
    act(() => hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'row-0', title: 'New ancestor name', updatedAt: '2026-10-05T12:00:00.000Z', originUserId: 'user' } }))
    expect(hook.result.current.pagination.navigation?.['row-0'].title).toBe('New ancestor name')
    act(() => hook.result.current.bridge.onStructure({ type: 'row-deleted', payload: { pageId: 'page', rowId: 'row-0', updatedAt: '2026-10-05T12:00:01.000Z', originUserId: 'user' } }))
    expect(hook.result.current.pagination.streams['graph:row-0']).toBeUndefined()
    expect(hook.result.current.pagination.navigation?.['row-0']).toBeUndefined()
    expect(hook.result.current.pagination.deletedRowIds).toContain('row-0')
  })
  it('recovers a stale initial response once after realtime changes its filter dependencies', async () => {
    let resolve!: (value: PageViewQueryProjection) => void
    queryView.mockImplementationOnce(() => new Promise<PageViewQueryProjection>((done) => { resolve = done }))
    const hook = dynamicSetup('board', filters, { view: 'board', name: 'Board', board: { selectColumnId: 'status' } } as DataViewType)
    await waitFor(() => expect(queryView).toHaveBeenCalled())
    act(() => hook.result.current.bridge.onEvent({ type: 'cell-updated', payload: { pageId: 'page', rowId: 'unseen', columnId: 'status', columnType: 'select', value: 'one', updatedAt: '2026-10-05T12:00:00.000Z', originUserId: 'user' } }))
    await act(async () => { await new Promise((done) => setTimeout(done, 210)); resolve(projection()) })
    await waitFor(() => expect(hook.result.current.pagination.projection).not.toBeNull())
    expect(queryView).toHaveBeenCalledTimes(2)
  })
  it('adopts an initial Calendar period that already matches visible days without another request', async () => {
    const period = { type: 'calendar' as const, from: '2026-09-27', to: '2026-10-31' }
    queryView.mockResolvedValueOnce(scopedProjection(period, 0, 'calendar'))
    const hook = dynamicSetup('calendar')
    await waitFor(() => expect(hook.result.current.pagination.projection).not.toBeNull())
    act(() => hook.result.current.pagination.setScope(period))
    await act(async () => {})
    expect(queryView).toHaveBeenCalledTimes(1)
    expect(hook.result.current.pagination.streams[pageViewScopeKey(period)].rows).toHaveLength(50)
  })
  it('keeps an unconfigured Calendar on the root projection instead of requesting an invalid period', async () => {
    const root = projection()
    root.kind = 'calendar'
    queryView.mockResolvedValue(root)
    const hook = dynamicSetup('calendar', filters, { view: 'calendar', name: 'Calendário' } as DataViewType, [
      { id: 'title', key: 'title', title: 'Nome', type: 'text' },
    ])
    await waitFor(() => expect(hook.result.current.pagination.projection).not.toBeNull())
    act(() => hook.result.current.pagination.setScope({ type: 'calendar', from: '2026-10-01', to: '2026-10-31' }))
    await act(async () => {})
    expect(queryView).toHaveBeenCalledTimes(1)
    expect(queryView.mock.calls[0]?.[2].scope).toEqual({ type: 'root' })
    expect(hook.result.current.pagination.error).toBeUndefined()
  })
  it('loads rows under StrictMode effect replay', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode><QueryClientProvider client={client}>{children}</QueryClientProvider></StrictMode>
    const hook = renderHook(() => useDatabasePagination({ pageId: 'page', viewId: 'view', view: { view: 'table', name: 'Tabela' } as DataViewType, filters, enabled: true, onRows: vi.fn() }), { wrapper })
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    expect(hook.result.current.pagination.revoked).toBe(false)
  })
  it('refreshes during continuous realtime traffic instead of waiting for silence', async () => {
    const hook = dynamicSetup('board', filters, { view: 'board', name: 'Board', board: { selectColumnId: 'status' } } as DataViewType)
    await waitFor(() => expect(hook.result.current.pagination.projection).not.toBeNull())
    for (let index = 0; index < 6; index++) {
      act(() => hook.result.current.bridge.onEvent({ type: 'cell-updated', payload: { pageId: 'page', rowId: `unseen-${index}`, columnId: 'status', columnType: 'select', value: 'one', updatedAt: `2026-10-05T12:00:0${index}.000Z`, originUserId: 'user' } }))
      await act(async () => { await new Promise((done) => setTimeout(done, 100)) })
      if (index === 2) expect(queryView.mock.calls.length).toBeGreaterThanOrEqual(2)
    }
    expect(queryView.mock.calls.length).toBeGreaterThanOrEqual(3)
  })
  it('never evicts the clock of a loaded cell when unseen facts flood the channel', async () => {
    const hook = setup()
    await waitFor(() => expect(hook.result.current.pagination.streams.root?.rows).toHaveLength(50))
    act(() => {
      hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'row-0', title: 'Newest', updatedAt: '2026-10-05T12:00:02.000Z', originUserId: 'user' } })
      for (let index = 0; index < 3100; index++) hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: `unseen-${index}`, title: 'Other', updatedAt: '2026-10-05T12:00:03.000Z', originUserId: 'user' } })
      hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'row-0', title: 'Older', updatedAt: '2026-10-05T12:00:01.000Z', originUserId: 'user' } })
    })
    expect(hook.result.current.pagination.streams.root.rows[0].cells.page_title?.value).toBe('Newest')
    expect(queryView).toHaveBeenCalledTimes(1)
  })
  it('retains a created draft and its latest title across filters in the same view only', async () => {
    const scope = { type: 'board' as const, optionId: 'one' }
    queryView.mockResolvedValue(scopedProjection(scope, 0, 'board'))
    const hook = dynamicSetup('board')
    await waitFor(() => expect(hook.result.current.pagination.streams['board:one']?.rows).toHaveLength(50))
    const draft = { id: 'draft', cells: { page_title: { value: 'Original' }, status: { value: 'one' }, note: { value: 'Latest property' } } }
    act(() => {
      hook.result.current.bridge.onCreatedRow(draft)
      hook.result.current.pagination.pinRow?.('draft', true)
      hook.result.current.pagination.onInteractionChange?.(true)
      hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'draft', title: 'Edited', updatedAt: '2026-10-05T12:00:02.000Z', originUserId: 'user' } })
    })
    hook.rerender({ ...hook.initialProps, filters: { ...filters, clauses: [{ columnId: 'page_title', condition: 'contains', values: ['different filter'] }] } })
    await waitFor(() => expect(queryView).toHaveBeenCalledTimes(2))
    expect(hook.result.current.pagination.streams['board:one'].rows.at(-1)?.cells.page_title?.value).toBe('Edited')
    expect(hook.result.current.pagination.streams['board:one'].rows.at(-1)?.cells.note?.value).toBe('Latest property')
    act(() => hook.result.current.bridge.onEvent({ type: 'row-updated', payload: { pageId: 'page', rowId: 'draft', title: 'Older', updatedAt: '2026-10-05T12:00:01.000Z', originUserId: 'user' } }))
    expect(hook.result.current.pagination.streams['board:one'].rows.at(-1)?.cells.page_title?.value).toBe('Edited')
    act(() => { hook.result.current.pagination.pinRow?.('draft', false); hook.result.current.pagination.onInteractionChange?.(false) })
    await waitFor(() => expect(hook.result.current.pagination.streams['board:one'].rows.some((row) => row.id === 'draft')).toBe(false))
    act(() => hook.result.current.bridge.onCreatedRow(draft))
    hook.rerender({ ...hook.initialProps, viewId: 'other-view' })
    expect(Object.values(hook.result.current.pagination.streams).flatMap((stream) => stream.rows).some((row) => row.id === 'draft')).toBe(false)
  })
})
