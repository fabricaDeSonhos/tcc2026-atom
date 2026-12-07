import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { replaceEqualDeep, useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import type { CellChange, DatabasePagination, DatabaseRowMove, DataViewType, HeaderCol, RowData, ViewFiltersV2 } from 'cubs-database'
import { isRealtimeCellValue, rowOrderCellEvent, type DatabaseRealtimeEvent } from '@/lib/databaseRealtime'
import { parseRows, TITLE_COLUMN_ID } from '@/lib/databaseParser'
import { databaseService } from '@/services/DatabaseService'
import { PageRealtimeChannel, type PageStructureEvent } from '@/services/PageRealtimeChannel'
import { useSocket } from '@/hooks/useSocket'
import type { RowOrderUpdatedPayload } from '@/services/realtime-contract-v1'
import { pageViewScopeKey, type PageViewQueryProjection, type PageViewQueryRequest, type PageViewQueryScope } from '@/shared/cubs-database/pageViewQueryContract'
import { mergeDatabaseGroups, refreshDatabaseGroups, mergeDatabaseWindow, mergeRelationTargets, shareDatabaseRows, trimDatabaseWindows, type CachedDatabaseWindow, type WindowViewport } from '@/lib/databaseWindowCache'
import { patchDatabaseWindows, patchRowCells } from '@/lib/databaseLocalState'
import { applyViewFilters } from 'cubs-database'

export interface LocalDatabaseMutation {
  commit(changes?: CellChange[], orderRevision?: number): void
  rollback(): void
}

export interface DatabaseProjectionBridge {
  onEvent(event: DatabaseRealtimeEvent): void
  onStructure(event: PageStructureEvent): void
  onResync(): void
  onAccessDenied(): void
  onRowOrder(payload: RowOrderUpdatedPayload): void
  onLocalMutation(changes: CellChange[], move?: DatabaseRowMove): LocalDatabaseMutation
  onCreatedRow(row: RowData, parentId?: string): void
  onDeletedRows(rowIds: readonly string[]): void
  orderRevision: number
}
interface PaginationOptions {
  pageId: string; viewId: string; view?: DataViewType; columns?: HeaderCol[]
  filters: ViewFiltersV2; enabled: boolean; onRows(rows: RowData[]): void
  /**
   * Relê os metadados da view (tipo, filtros, colunas). Chamado quando o backend
   * responde VIEW_CHANGED: a configuração local ficou atrás da salva e repetir a
   * mesma consulta nunca passaria — antes, só um F5 tirava a view do erro.
   */
  onReloadMetadata?(): void
}
interface FetchParam extends PageViewQueryRequest { replaceId?: number; recovery?: boolean; background?: boolean; attempt?: number }
interface FetchEnvelope { projection: PageViewQueryProjection; param: FetchParam; generation: number; identity: string }
interface CreatedRow { row: RowData; scope: PageViewQueryScope; wasPinned: boolean; released?: boolean; remote?: boolean }
interface Failure { param: FetchParam; error: unknown }
interface CacheState {
  projection: PageViewQueryProjection | null; windows: CachedDatabaseWindow[]
  gaps: Record<string, { before: number; after: number }>
  created: Record<string, CreatedRow>; failures: Record<string, Failure>
  deletedRowIds: string[]
  navigation: Record<string, { id: string; title: string; parentId: string }>
}
const EMPTY_CACHE: CacheState = { projection: null, windows: [], gaps: {}, created: {}, failures: {}, deletedRowIds: [], navigation: {} }
const ROOT: PageViewQueryScope = { type: 'root' }
/** Views cujo `groupBy` é aplicado no servidor (árvore de grupos + streams por grupo). */
const isGroupedView = (kind: string | undefined) => kind === 'table' || kind === 'grid'
interface Session {
  identity: string; owner: string; cache: CacheState; generation: number; denied: boolean
  queue: FetchParam[]; active: FetchParam | null; next: FetchParam | undefined; running: boolean
  activeGeneration: number
  consumed: FetchEnvelope | null; completed: Map<string, string>
  pins: Map<string, number>; viewports: Map<string, WindowViewport>; averageHeight: Map<string, number>
  clocks: Map<string, string>; interactions: number; dirty: boolean; timer?: ReturnType<typeof setTimeout>
  revokedBranches: Set<string>
  mutations: Map<string, number>; mutationRevision: number; pendingWrites: number
  notifiedOrderRevision?: number
  /** Novas tentativas da carga inicial após 409 (ver CONFLICT_RETRIES). */
  initialConflicts: number
}
const newSession = (identity: string, owner: string): Session => ({ identity, owner, cache: EMPTY_CACHE, generation: 0, denied: false, queue: [], active: null, activeGeneration: -1, next: undefined, running: false, consumed: null, completed: new Map(), pins: new Map(), viewports: new Map(), averageHeight: new Map(), clocks: new Map(), interactions: 0, dirty: false, revokedBranches: new Set(), mutations: new Map(), mutationRevision: 0, pendingWrites: 0, initialConflicts: 0 })
const isCalculatedColumn = (column: HeaderCol) => column.type === 'formula' || column.type === 'extract_as'
const hasCalculatedColumns = (columns?: HeaderCol[]) => columns?.some(isCalculatedColumn)
const requestKey = (param: FetchParam) => JSON.stringify(param)
/**
 * 409 da consulta é transitório (a view/seleção mudou entre a leitura e a
 * consulta). Algumas tentativas com espera crescente dão tempo para a escrita
 * pendente ou a releitura de metadados chegar; só depois a falha vira erro.
 */
const CONFLICT_RETRIES = 3
const conflictDelay = (attempt: number, code?: string) =>
  code === 'VIEW_CHANGED' ? 400 * attempt : attempt === 1 ? 0 : 250 * 2 ** (attempt - 1)
const errorInfo = (error: unknown) => error as { status?: number; code?: string } | null
const streamKey = (param: FetchParam) => pageViewScopeKey(param.scope ?? ROOT)
const sameItems = <T,>(previous: readonly T[], next: readonly T[]) =>
  previous.length === next.length && previous.every((item, index) => item === next[index])
const affectsMembership = (options: PaginationOptions, projection: PageViewQueryProjection | null, columnId: string) =>
  options.filters.clauses.some(clause => clause.columnId === columnId) ||
  options.columns?.some(column => isCalculatedColumn(column) && options.filters.clauses.some(clause => clause.columnId === column.id)) ||
  (options.view?.view !== 'board' && options.filters.groupBy.includes(columnId)) ||
  columnId === options.view?.board?.selectColumnId || columnId === projection?.selectColumnId ||
  columnId === options.view?.dateColumnId || columnId === projection?.dateColumnId ||
  columnId === options.view?.heatmap?.dateColumnId ||
  Boolean(options.view?.heatmap?.checkboxColumnIds.includes(columnId))

/** One transport, bounded view-wide cache, and independently scrollable streams. */
export function useDatabasePagination(options: PaginationOptions): { pagination: DatabasePagination; bridge: DatabaseProjectionBridge; loadRelationOptions: typeof databaseService.listRelationOptions; error: unknown } {
  const client = useQueryClient()
  const kind = options.view?.view
  const usesCalendarScope = kind === 'calendar' || kind === 'timeline'
  const dateColumn = usesCalendarScope
    ? options.columns?.find((column) => column.type === 'date' && (options.view?.dateColumnId === undefined || column.id === options.view.dateColumnId))
    : undefined
  const owner = JSON.stringify([options.pageId, options.viewId, kind, kind === 'timeline' ? dateColumn?.id : undefined])
  const [requestedScope, updateScope] = useState<{ owner: string; scope: PageViewQueryScope }>({ owner, scope: ROOT })
  // Start each view at root so the API can resolve its configuration and initial period.
  const scope = (dateColumn || kind === 'heatmap') && requestedScope.owner === owner
    ? requestedScope.scope
    : ROOT
  const enabled = options.enabled && Boolean(options.viewId) && kind !== 'form'
  // Display preferences and filter ACK timestamps don't change SQL membership.
  // Every HTTP request still carries the full filter document.
  const identity = JSON.stringify([owner, enabled, options.filters.clauses, options.view?.view === 'board' ? [] : options.filters.groupBy, options.view?.board?.selectColumnId, options.view?.dateColumnId, options.view?.heatmap, scope])
  const sessionRef = useRef<Session>(newSession(identity, owner))
  if (sessionRef.current.identity !== identity) {
    const previous = sessionRef.current, next = newSession(identity, owner)
    if (enabled && previous.owner === owner && !previous.denied) {
      // A filter change starts a new SQL projection, while the page currently
      // being created remains editable until the editor's final unpin.
      const columns = options.columns ?? [{ id: TITLE_COLUMN_ID, key: 'title', title: '', type: 'text' as const }]
      const created = Object.fromEntries(Object.entries(previous.cache.created).filter(([id, entry]) =>
        previous.pins.has(id) || applyViewFilters([entry.row], columns, options.filters.clauses).length > 0))
      next.cache = { ...EMPTY_CACHE, created }
      next.pins = new Map([...previous.pins].filter(([id]) => previous.cache.created[id]))
      next.interactions = Object.keys(previous.cache.created).length ? previous.interactions : 0
      next.clocks = new Map(previous.clocks)
      next.revokedBranches = new Set(previous.revokedBranches)
    }
    sessionRef.current = next
  }
  const session = sessionRef.current
  const [, renderCache] = useState<CacheState>(EMPTY_CACHE)
  const cache = session.cache
  const optionsRef = useRef(options); optionsRef.current = options
  const enabledRef = useRef(enabled); enabledRef.current = enabled
  const key = useMemo(() => ['database-projection', identity] as const, [identity])
  const keyRef = useRef(key); keyRef.current = key
  const scopeRef = useRef(scope); scopeRef.current = scope
  const ownerRef = useRef(owner); ownerRef.current = owner
  const { socket } = useSocket(enabled && options.view?.view === 'graph')
  const nextId = useRef(0)
  const pumpRef = useRef<() => void>(() => undefined)
  const reconcileRef = useRef<() => void>(() => undefined)
  const applyRef = useRef<(response?: FetchEnvelope) => void>(() => undefined)
  const commit = useCallback((current: Session, next: CacheState) => {
    if (current !== sessionRef.current || current.denied) return
    // Scroll callbacks may run before React's next render. Publish atomically.
    const { windows, created, ...metadata } = next
    const previous = current.cache
    const sharedMetadata = replaceEqualDeep(previous, { ...metadata, windows: previous.windows, created: previous.created })
    const sharedWindows = sameItems(previous.windows, windows) ? previous.windows : windows
    if (sharedMetadata === previous && sharedWindows === previous.windows && created === previous.created) return
    current.cache = { ...sharedMetadata, windows: sharedWindows, created }
    renderCache(current.cache)
  }, [])
  const loadRelationOptions = useCallback<typeof databaseService.listRelationOptions>(async (databaseId, input) => {
    const generation = session.generation
    const page = await databaseService.listRelationOptions(databaseId, input)
    if (session === sessionRef.current && !session.denied && session.generation === generation && session.cache.projection) {
      const current = session.cache
      const relationTargets = mergeRelationTargets(
        current.projection?.relationTargets,
        Object.fromEntries(page.items.map((target) => [target.id, target])),
        [...current.windows.flatMap((window) => window.rows), ...Object.values(current.created).map((entry) => entry.row)],
      )
      commit(session, { ...current, projection: { ...session.cache.projection, relationTargets } })
    }
    return page
  }, [commit, session])
  const initialParam: FetchParam = { scope, limit: 50 }
  if (options.view?.view === 'board') {
    const board = options.view.board
    const column = board?.selectColumnId ? options.columns?.find((column) => column.id === board.selectColumnId && column.type === 'select') : options.columns?.find((column) => column.type === 'select')
    const ids = [...(column?.options?.map((option) => option.id) ?? []), '__unassigned__']
    const order = [...new Set([...(board?.optionOrder ?? []).filter((id) => ids.includes(id)), ...ids])]
    const count = Math.max(1, Math.ceil(((typeof window === 'undefined' ? 1280 : window.innerWidth) - 280) / 332))
    initialParam.visibleGroupKeys = order.filter((id) => !board?.collapsedOptionIds?.includes(id)).slice(0, count).map((id) => `board:${id}`)
  }
  const initialRef = useRef(initialParam); initialRef.current = initialParam
  const query = useInfiniteQuery({
    queryKey: key, initialPageParam: initialParam,
    queryFn: async ({ pageParam, signal }): Promise<FetchEnvelope> => {
      const atStart = session.generation
      const { replaceId: _replaceId, recovery: _recovery, background: _background, attempt: _attempt, ...input } = pageParam
      const view = optionsRef.current.view?.view
      const includeRowIds = input.includeRowIds ?? (hasCalculatedColumns(optionsRef.current.columns) ? Object.values(session.cache.created)
        .filter((entry) => entry.scope.type !== 'graph' || entry.scope.parentId === (input.scope?.type === 'graph' ? input.scope.parentId : options.pageId))
        .slice(0, 50).map((entry) => entry.row.id) : [])
      const projection = await databaseService.queryView(options.pageId, options.viewId, {
        ...input,
        ...(includeRowIds.length ? { includeRowIds } : {}),
        ...(view && { view }),
        filters: optionsRef.current.filters,
        limit: input.limit ?? 50,
      }, signal)
      return { projection, param: { ...pageParam, ...(includeRowIds.length ? { includeRowIds } : {}) }, generation: atStart, identity }
    },
    getNextPageParam: () => session.next, getPreviousPageParam: () => undefined,
    maxPages: 1, // Transport never becomes a second unbounded row cache.
    enabled: enabled && !session.denied, retry: false, networkMode: 'always',
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  const queryRef = useRef(query); queryRef.current = query
  const deny = useCallback(() => {
    const current = sessionRef.current
    current.denied = true; current.generation++; current.queue = []; current.active = null
    if (current.timer) clearTimeout(current.timer)
    current.cache = EMPTY_CACHE; current.pins.clear(); current.clocks.clear()
    renderCache(EMPTY_CACHE); optionsRef.current.onRows([])
    void client.cancelQueries({ queryKey: keyRef.current }); client.removeQueries({ queryKey: keyRef.current })
  }, [client])
  const fail = useCallback((current: Session, param: FetchParam, error: unknown) => {
    if (current !== sessionRef.current || current.denied) return
    commit(current, { ...current.cache, failures: { ...current.cache.failures, [streamKey(param)]: { param, error } } })
  }, [commit])
  const enqueue = useCallback((param: FetchParam) => {
    const current = sessionRef.current
    if (current.denied || !enabledRef.current || current.cache.failures[streamKey(param)] || (param.scope?.type === 'graph' && current.revokedBranches.has(param.scope.parentId))) return
    const id = requestKey(param)
    if ((requestKey(current.active ?? {}) !== id || current.activeGeneration !== current.generation) && !current.queue.some((entry) => requestKey(entry) === id)) current.queue.push(param)
    pumpRef.current()
  }, [])
  pumpRef.current = () => {
    const current = sessionRef.current
    if (current.running || current.pendingWrites || queryRef.current.isFetching || !current.queue.length || current.denied || !enabledRef.current) return
    const param = current.queue.shift()!
    current.next = param; current.active = param; current.activeGeneration = current.generation; current.running = true
    void queryRef.current.fetchNextPage({ cancelRefetch: false }).then((result) => {
      if (current !== sessionRef.current || current.denied) return
      if (result.error) {
        const { status, code } = errorInfo(result.error) ?? {}
        const attempt = (param.attempt ?? 0) + 1
        if (status === 403) deny()
        else if (status === 409 && attempt <= CONFLICT_RETRIES) {
          if (code === 'VIEW_CHANGED') optionsRef.current.onReloadMetadata?.()
          const recovery: FetchParam = { ...param, cursor: undefined, anchorId: current.cache.windows.find((window) => window.id === param.replaceId)?.rows[0]?.id, limit: 50, recovery: true, attempt }
          const delay = conflictDelay(attempt, code)
          if (!delay) current.queue.unshift(recovery)
          else setTimeout(() => {
            if (current !== sessionRef.current || current.denied) return
            current.queue.unshift(recovery); pumpRef.current()
          }, delay)
        }
        else if (!param.background || !current.cache.projection) fail(current, param, result.error)
      } else applyRef.current(result.data?.pages.at(-1))
    }).finally(() => {
      if (current !== sessionRef.current || current.denied) return
      current.running = false; current.active = null; current.next = undefined
      if (current.dirty && !current.interactions && !current.timer) { current.dirty = false; reconcileRef.current() }
      pumpRef.current()
    })
  }
  reconcileRef.current = () => {
    const current = sessionRef.current
    if (current.denied || !enabledRef.current) return
    if (current.interactions || current.running || queryRef.current.isFetching) { current.dirty = true; return }
    const windows = current.cache.windows
    if (!windows.length) {
      if (current.cache.failures[pageViewScopeKey(scopeRef.current)]) return
      if (queryRef.current.data) enqueue({ ...initialRef.current, background: true })
      else void queryRef.current.refetch()
      return
    }
    const initialTimelineWindow = windows[0]
    if (optionsRef.current.view?.view === 'timeline' && scopeRef.current.type === 'root'
      && windows.length === 1 && initialTimelineWindow.total === 0 && !initialTimelineWindow.rows.length) {
      // The first dated page may belong to a different month than the empty default.
      enqueue({ scope: ROOT, replaceId: initialTimelineWindow.id, limit: 50, background: true })
      return
    }
    if (isGroupedView(optionsRef.current.view?.view) && optionsRef.current.filters.groupBy.length) enqueue({ scope: ROOT, metadataOnly: true, background: true })
    for (const window of windows) {
      // An anchor creates a previous cursor. Refresh the first batch from the
      // beginning so adding a page cannot turn it into a backwards scroll target.
      const anchorId = window.previousCursor ? window.rows[0]?.id : undefined
      const completeWindow = !window.previousCursor && !window.nextCursor
      const limit = completeWindow ? 50 : Math.max(1, Math.min(50, window.rows.length))
      enqueue({ scope: window.scope, anchorId, replaceId: window.id, limit, background: true })
    }
  }
  const invalidate = useCallback(() => {
    const current = sessionRef.current
    if (current.denied || !enabledRef.current) return
    current.generation++; current.completed.clear(); current.dirty = true
    // The first fact starts the coalescing window. A continuous stream must
    // still refresh counts; restarting a trailing debounce would starve it.
    if (current.timer) return
    current.timer = setTimeout(() => {
      current.timer = undefined
      if (current !== sessionRef.current || current.running || current.interactions || queryRef.current.isFetching) return
      current.dirty = false; reconcileRef.current()
    }, 200)
  }, [])
  applyRef.current = (response) => {
    const current = sessionRef.current
    if (!response || current.denied || response === current.consumed || response.identity !== current.identity) return
    current.consumed = response
    if (response.generation !== current.generation || current.pendingWrites) {
      const ids = response.param.metadataOnly ? response.param.includeRowIds?.filter((id) => current.cache.created[id]) : undefined
      if (ids?.length) enqueue({ ...response.param, includeRowIds: ids })
      else current.dirty = true
      return
    }
    const { projection, param } = response, before = current.cache
    if (param.scope?.type === 'graph' && current.revokedBranches.has(param.scope.parentId)) return
    const previous = new Map(before.windows.flatMap((window) => window.rows.map((row) => [row.id, row] as const)))
    for (const entry of Object.values(before.created)) previous.set(entry.row.id, entry.row)
    const created = { ...before.created }
    const unavailable = new Set(projection.includedRows === undefined ? [] : (param.includeRowIds ?? []).filter((id) => !projection.includedRows!.some((row) => row.page_id === id)))
    for (const id of unavailable) delete created[id]
    const authoritative = (row: RowData, scope?: PageViewQueryScope) => {
      const entry = created[row.id]
      if (!entry) return row
      const merged = { ...entry.row, ...row, cells: { ...entry.row.cells, ...row.cells } }
      const selectId = projection.selectColumnId ?? before.projection?.selectColumnId
      const value = selectId ? merged.cells[selectId]?.value : undefined
      const rowScope = scope ?? (entry.scope.type === 'board' && selectId
        ? { type: 'board' as const, optionId: typeof value === 'string' ? value : '__unassigned__' }
        : entry.scope)
      created[row.id] = { ...entry, row: merged, scope: rowScope }
      return merged
    }
    for (const row of parseRows(projection.includedRows ?? [])) authoritative(row)
    let windows = unavailable.size ? before.windows.map((window) => ({ ...window, rows: window.rows.filter((row) => !unavailable.has(row.id)) })) : before.windows
    for (const window of projection.windows) {
      const rows = shareDatabaseRows(parseRows(window.rows), previous).map((row) => {
        const entry = before.created[row.id]
        if (entry?.released && !current.pins.has(row.id)) {
          delete created[row.id]
          return row
        }
        return entry ? authoritative(row, window.scope) : row
      })
      const incoming: CachedDatabaseWindow = { ...window, rows, id: param.replaceId ?? ++nextId.current }
      windows = mergeDatabaseWindow(windows, incoming, param.direction ?? 'next', param.replaceId)
    }
    const protectedRows = new Set([...current.pins.keys(), ...projection.windows.flatMap((window) => window.rows.map((row) => row.page_id))])
    const trimmed = trimDatabaseWindows(windows, current.viewports, protectedRows)
    // Keep only the titles/edges needed to reach retained Graph branches.
    // Protecting an entire 50-row ancestor batch per depth would defeat the cap.
    const navigation: CacheState['navigation'] = {}
    if (projection.kind === 'graph') {
      const candidates = { ...before.navigation }
      for (const window of windows) {
        const parentId = window.scope.type === 'graph' ? window.scope.parentId : optionsRef.current.pageId
        for (const row of window.rows) candidates[row.id] = { id: row.id, title: String(row.cells[TITLE_COLUMN_ID]?.value ?? ''), parentId }
      }
      const hydrated = new Set(trimmed.windows.flatMap((window) => window.rows.map((row) => row.id)))
      const required = trimmed.windows.flatMap((window) => window.scope.type === 'graph' ? [window.scope.parentId] : [])
      for (const parentId of required) {
        let id = parentId
        const seen = new Set<string>()
        while (id !== optionsRef.current.pageId && candidates[id] && !seen.has(id)) {
          seen.add(id)
          if (!hydrated.has(id)) navigation[id] = candidates[id]
          id = candidates[id].parentId
        }
      }
    }
    const gaps = { ...before.gaps }
    if (param.cursor && param.replaceId === undefined) for (const window of projection.windows) {
      const oldIds = new Set(before.windows.filter((entry) => entry.key === window.key).flatMap((entry) => entry.rows.map((row) => row.id)))
      const restored = window.rows.filter((row) => !oldIds.has(row.page_id)).length, gap = gaps[window.key]
      const side = param.direction === 'previous' ? 'before' : 'after'
      if (gap) gaps[window.key] = { ...gap, [side]: Math.max(0, gap[side] - restored * (current.averageHeight.get(window.key) ?? 90)) }
    }
    for (const removed of trimmed.evicted) {
      const sameScope = windows.filter((window) => window.key === removed.key), retained = sameScope.filter((window) => trimmed.windows.includes(window))
      const beforeRetained = retained.length ? sameScope.indexOf(removed) < sameScope.indexOf(retained[0]) : Boolean(removed.nextCursor)
      const gap = gaps[removed.key] ?? { before: 0, after: 0 }, side = beforeRetained ? 'before' : 'after'
      gaps[removed.key] = { ...gap, [side]: gap[side] + removed.rows.length * (current.averageHeight.get(removed.key) ?? 90) }
    }
    const partialGroups = projection.kind === 'table' && Boolean(projection.groupsNextCursor)
    const groups = projection.groups ? param.groupCursor ? mergeDatabaseGroups(before.projection?.groups, projection.groups, true) : refreshDatabaseGroups(before.projection?.groups, projection.groups, partialGroups) : before.projection?.groups
    const failures = { ...before.failures }; delete failures[streamKey(param)]
    const preserveCatalogCursor = partialGroups && !param.groupCursor && (before.projection?.groups?.length ?? 0) > (projection.groups?.length ?? 0)
    const relationTargets = mergeRelationTargets(before.projection?.relationTargets, projection.relationTargets,
      [...trimmed.windows.flatMap((window) => window.rows), ...Object.values(created).map((entry) => entry.row)])
    const { includedRows: _includedRows, ...summary } = projection
    const nextProjection = { ...before.projection, ...summary, relationTargets, groups, days: projection.days ?? before.projection?.days,
      ...(preserveCatalogCursor ? { groupsNextCursor: before.projection?.groupsNextCursor } : {}) }
    commit(current, { ...before, created, projection: nextProjection, windows: trimmed.windows, gaps, failures, navigation })
    const edges = trimmed.windows.filter((window) => window.key === streamKey(param))
    const edge = param.direction === 'previous' ? edges[0] : edges.at(-1)
    current.completed.set(`${streamKey(param)}:${param.direction ?? 'next'}`, `${requestKey(param)}@${edge?.id ?? 'missing'}`)
  }
  useEffect(() => {
    session.denied = false
    optionsRef.current.onRows([])
    return () => {
      if (session.timer) clearTimeout(session.timer)
      session.denied = true; session.queue = []
      void client.cancelQueries({ queryKey: key }); client.removeQueries({ queryKey: key })
    }
  }, [session, client, key])
  useEffect(() => {
    applyRef.current(query.data?.pages.at(-1))
    if (!query.isFetching && !session.running && !session.interactions && session.dirty && !session.timer) { session.dirty = false; reconcileRef.current() }
    pumpRef.current()
  }, [query.data, query.isFetching, session])
  useEffect(() => {
    if (!query.error || query.data || session.denied || session.active) return
    const { status, code } = errorInfo(query.error) ?? {}
    if (status === 403) deny()
    else if (status === 409 && session.initialConflicts < CONFLICT_RETRIES) {
      // A carga inicial também é transitória em 409 (ex.: o tipo da view acabou
      // de mudar). Sem isto o primeiro conflito já virava erro permanente.
      const attempt = ++session.initialConflicts
      if (code === 'VIEW_CHANGED') optionsRef.current.onReloadMetadata?.()
      setTimeout(() => {
        if (session !== sessionRef.current || session.denied || queryRef.current.data) return
        void queryRef.current.refetch()
      }, Math.max(150, conflictDelay(attempt, code)))
    }
    else if (!session.cache.failures[pageViewScopeKey(scope)]) fail(session, initialRef.current, query.error)
  }, [query.error, query.data, session, scope, deny, fail])
  const visibleCreated = useMemo(() => Object.values(cache.created).filter(({ row, remote, scope }) =>
    !remote || (scope.type === 'graph' && scope.parentId !== options.pageId) ||
    cache.windows.some((window) => window.rows.some((item) => item.id === row.id)) ||
    applyViewFilters([row], options.columns ?? [], options.filters.clauses).length > 0),
  [cache.created, cache.windows, options.columns, options.filters.clauses, options.pageId])
  const rows = useMemo(() => {
    const unique = new Map<string, RowData>()
    for (const window of cache.windows) for (const row of window.rows) unique.set(row.id, row)
    for (const entry of visibleCreated) unique.set(entry.row.id, entry.row)
    return [...unique.values()]
  }, [cache.windows, visibleCreated])
  useEffect(() => { optionsRef.current.onRows(rows) }, [rows])
  const applyChanges = useCallback((current: Session, changes: CellChange[], move?: DatabaseRowMove) => {
    const before = current.cache
    const selectId = before.projection?.selectColumnId ?? optionsRef.current.view?.board?.selectColumnId
      ?? (optionsRef.current.view?.view === 'board' ? optionsRef.current.columns?.find((column) => column.type === 'select')?.id : undefined)
    const windows = patchDatabaseWindows(before.windows, changes, selectId, () => ++nextId.current, move)
    const created = { ...before.created }
    for (const [id, entry] of Object.entries(created)) {
      const row = patchRowCells(entry.row, changes)
      const value = selectId ? row.cells[selectId]?.value : undefined
      created[id] = { ...entry, row, scope: entry.scope.type === 'board' ? { type: 'board', optionId: typeof value === 'string' ? value : '__unassigned__' } : entry.scope }
    }
    const groups = before.projection?.groups?.map((group) => {
      const count = (entries: CachedDatabaseWindow[]) => entries.filter((window) => window.key === group.key).reduce((sum, window) => sum + window.rows.length, 0)
      const delta = count(windows) - count(before.windows)
      return delta ? { ...group, total: Math.max(0, group.total + delta) } : group
    })
    commit(current, { ...before, windows, created, projection: before.projection ? { ...before.projection, groups } : null })
  }, [commit])
  const onLocalMutation = useCallback((changes: CellChange[], move?: DatabaseRowMove): LocalDatabaseMutation => {
    const current = sessionRef.current, revision = ++current.mutationRevision
    const cellKey = (change: CellChange) => `${change.rowId}:${change.columnId}`
    const source = move ? current.cache.windows.find((window) => window.rows.some((row) => row.id === move.rowId)) : undefined
    const index = source?.rows.findIndex((row) => row.id === move?.rowId) ?? -1
    const undoMove = move && source ? { rowId: move.rowId, beforeId: source.rows[index + 1]?.id, afterId: source.rows[index - 1]?.id, boundary: 'start' as const } : undefined
    const moveKey = move ? `order:${move.rowId}` : undefined
    if (moveKey) current.mutations.set(moveKey, revision)
    changes.forEach((change) => current.mutations.set(cellKey(change), revision))
    current.interactions++; current.pendingWrites++
    // Discard HTTP reads started before this local write, without clearing cards.
    current.generation++; current.completed.clear()
    applyChanges(current, changes, move)
    let finished = false
    const finish = (confirmed?: CellChange[], rollback = false, orderRevision?: number) => {
      if (finished) return
      finished = true
      if (current !== sessionRef.current || current.denied) return
      const latest = changes.filter((change) => current.mutations.get(cellKey(change)) === revision)
      const latestMove = moveKey !== undefined && current.mutations.get(moveKey) === revision
      if (moveKey && latestMove) current.mutations.delete(moveKey)
      latest.forEach((change) => current.mutations.delete(cellKey(change)))
      const writes = rollback ? latest.map((change) => ({ ...change, value: change.previousValue }))
        : confirmed?.filter((change) => changes.some((entry) => cellKey(entry) === cellKey(change))
          ? latest.some((entry) => cellKey(entry) === cellKey(change)) : !current.mutations.has(cellKey(change))) ?? []
      const restoreOrder = rollback && latestMove && latest.length === changes.length ? undoMove : undefined
      if (writes.length || restoreOrder) applyChanges(current, writes, restoreOrder)
      if (orderRevision !== undefined && current.cache.projection) commit(current, { ...current.cache, projection: { ...current.cache.projection, orderRevision: Math.max(orderRevision, current.cache.projection.orderRevision) } })
      current.interactions = Math.max(0, current.interactions - 1)
      current.pendingWrites = Math.max(0, current.pendingWrites - 1)
      if (move || [...changes, ...writes].some(change => affectsMembership(optionsRef.current, current.cache.projection, change.columnId))) invalidate()
      // The invalidation timer may have elapsed while this HTTP write was
      // pending. Releasing the final write must wake both reconciliation and
      // any queued window requests, even when no React state changed.
      if (!current.interactions && current.dirty && !current.timer && !current.running && !queryRef.current.isFetching) {
        current.dirty = false; reconcileRef.current()
      }
      pumpRef.current()
    }
    return { commit: (confirmed, orderRevision) => finish(confirmed, false, orderRevision), rollback: () => finish(undefined, true) }
  }, [applyChanges, commit, invalidate])
  const refreshCreatedRows = useCallback((target = scopeRef.current, ids?: string[]) => {
    if (!ids && !hasCalculatedColumns(optionsRef.current.columns)) return
    const rowIds = ids ?? Object.values(sessionRef.current.cache.created).filter((entry) =>
      entry.scope.type !== 'graph' || entry.scope.parentId === optionsRef.current.pageId).map((entry) => entry.row.id)
    // Hydrate cells without waiting for the editor to blur or moving its window.
    for (let offset = 0; offset < rowIds.length; offset += 50) enqueue({ scope: target, metadataOnly: true, includeRowIds: rowIds.slice(offset, offset + 50), background: true })
  }, [enqueue])
  const resync = useCallback(() => { invalidate(); refreshCreatedRows() }, [invalidate, refreshCreatedRows])
  const publishCreatedRow = useCallback((row: RowData, parentPageId?: string, remote = false) => {
    const current = sessionRef.current
    if (current.denied || !enabledRef.current) return
    const opts = optionsRef.current
    const kind = opts.view?.view
    const parentId = parentPageId ?? opts.pageId
    if (current.revokedBranches.has(parentId)) return
    if (parentId !== opts.pageId && (kind !== 'graph' || (!current.cache.navigation[parentId] &&
      !current.cache.windows.some((window) => (window.scope.type === 'graph' && window.scope.parentId === parentId) ||
        window.rows.some((row) => row.id === parentId))))) return
    if (kind === 'calendar' || kind === 'timeline' || kind === 'heatmap' || (isGroupedView(kind) && opts.filters.groupBy.length)) {
      invalidate()
      return
    }
    const previousCreated = current.cache.created[row.id]
    const previousRow = previousCreated?.row
      ?? current.cache.windows.flatMap((window) => window.rows).find((candidate) => candidate.id === row.id)
    // HTTP e socket descrevem o mesmo nascimento, mas o eco estrutural leva
    // somente o id. Ele nunca pode empobrecer a versão que já recebeu título,
    // lane ou células por uma resposta HTTP/mutação local mais completa.
    if (previousRow && !previousCreated) return
    const localConfirmation = previousCreated?.remote && !remote
    if (previousRow && !localConfirmation && Object.keys(row.cells).every(key => key in previousRow.cells)) return
    const mergedRow = previousRow
      ? { ...row, ...previousRow, cells: { ...row.cells, ...previousRow.cells } }
      : row
    const selectId = current.cache.projection?.selectColumnId ?? optionsRef.current.view?.board?.selectColumnId ?? optionsRef.current.columns?.find((column) => column.type === 'select')?.id
    const value = selectId ? mergedRow.cells[selectId]?.value : null
    const createdScope: PageViewQueryScope = kind === 'board'
      ? { type: 'board', optionId: typeof value === 'string' ? value : '__unassigned__' }
      : kind === 'graph' ? { type: 'graph', parentId } : ROOT
    commit(current, { ...current.cache, created: { ...current.cache.created, [row.id]: { row: mergedRow, scope: createdScope, remote: (previousCreated?.remote ?? true) && remote, wasPinned: previousCreated?.wasPinned ?? Boolean(current.pins.get(row.id)) } } })
    if (!previousCreated && ((remote && opts.columns) || hasCalculatedColumns(opts.columns))) {
      refreshCreatedRows(createdScope.type === 'graph' ? createdScope : ROOT, [row.id])
    }
  }, [commit, invalidate, refreshCreatedRows])
  const accepts = useCallback((pageId: string, entity: string, updatedAt: string) => {
    const current = sessionRef.current
    const belongs = pageId === optionsRef.current.pageId || current.cache.windows.some((window) => window.scope.type === 'graph' && window.scope.parentId === pageId)
    if (current.denied || current.revokedBranches.has(pageId) || !belongs) return false
    const id = `${pageId}:${entity}`, previous = current.clocks.get(id)
    // Timestamps reject older facts; ties follow Socket.IO emission order.
    // updatedAt is not a causal revision counter.
    if (previous !== undefined && previous > updatedAt) return false
    current.clocks.set(id, updatedAt)
    if (current.clocks.size > 3000) {
      const live = new Set([...current.cache.windows.flatMap((window) => window.rows.map((row) => row.id)), ...Object.keys(current.cache.created), ...Object.keys(current.cache.navigation)])
      for (const key of current.clocks.keys()) {
        const parts = key.split(':')
        if ((parts[1] === 'cell' || parts[1] === 'row') && !live.has(parts[2])) { current.clocks.delete(key); break }
      }
      // An unusually wide live dataset may need more clocks. Never discard
      // its ordering guard merely because many off-screen facts arrived.
    }
    return true
  }, [])
  const applyEvent = useCallback((event: DatabaseRealtimeEvent) => {
    const entity = event.type === 'cell-updated' ? `cell:${event.payload.rowId}:${event.payload.columnId}` : event.type === 'row-updated' ? `cell:${event.payload.rowId}:${TITLE_COLUMN_ID}` : event.type === 'view-updated' ? 'view' : `column:${event.payload.columnId}`
    if (!accepts(event.payload.pageId, entity, event.payload.updatedAt)) return false
    // A coluna recém-criada ainda não possui células: o header é mesclado em
    // usePageDatabase e a projeção das rows permanece exatamente a mesma.
    if (event.type === 'column-created') return false
    if (event.type !== 'cell-updated' && event.type !== 'row-updated') return true
    const current = sessionRef.current, columnId = event.type === 'row-updated' ? TITLE_COLUMN_ID : event.payload.columnId
    const value = event.type === 'row-updated' ? event.payload.title : event.payload.value
    if (event.type === 'cell-updated') {
      const column = optionsRef.current.columns?.find((candidate) => candidate.id === columnId)
      if (
        !isRealtimeCellValue(value, event.payload.columnType) ||
        (column?.type !== undefined && column.type !== event.payload.columnType)
      ) return true
    }
    const loaded = current.cache.created[event.payload.rowId]?.row ?? current.cache.windows
      .find((window) => window.rows.some((row) => row.id === event.payload.rowId))?.rows.find((row) => row.id === event.payload.rowId)
    if (event.type === 'row-updated' && current.cache.navigation[event.payload.rowId]) commit(current, { ...current.cache, navigation: { ...current.cache.navigation, [event.payload.rowId]: { ...current.cache.navigation[event.payload.rowId], title: event.payload.title ?? '' } } })
    const changes = [{ rowId: event.payload.rowId, columnId, value, previousValue: undefined }]
    if (loaded && !current.mutations.has(`${event.payload.rowId}:${columnId}`) && patchRowCells(loaded, changes) !== loaded) applyChanges(current, changes)
    const opts = optionsRef.current
    const depends = affectsMembership(opts, current.cache.projection, columnId)
    return depends || Boolean(loaded && queryRef.current.isFetching)
  }, [accepts, applyChanges, commit])
  const onEvent = useCallback((event: DatabaseRealtimeEvent) => {
    if (applyEvent(event)) invalidate()
  }, [applyEvent, invalidate])
  const onDeletedRows = useCallback((rowIds: readonly string[]) => {
    if (!rowIds.length) return
    const current = sessionRef.current
    const previouslyDeleted = new Set(current.cache.deletedRowIds)
    const removed = new Set(rowIds.filter(id => !previouslyDeleted.has(id)))
    if (!removed.size) return
    const created = { ...current.cache.created }
    const navigation = { ...current.cache.navigation }
    let grew = true
    while (grew) {
      grew = false
      for (const node of Object.values(navigation)) if (removed.has(node.parentId) && !removed.has(node.id)) { removed.add(node.id); grew = true }
      for (const window of current.cache.windows) if (window.scope.type === 'graph' && removed.has(window.scope.parentId)) for (const row of window.rows) if (!removed.has(row.id)) { removed.add(row.id); grew = true }
      for (const entry of Object.values(created)) if (entry.scope.type === 'graph' && removed.has(entry.scope.parentId) && !removed.has(entry.row.id)) { removed.add(entry.row.id); grew = true }
    }
    for (const id of removed) { delete navigation[id]; delete created[id] }
    commit(current, {
      ...current.cache, created, navigation,
      deletedRowIds: [...current.cache.deletedRowIds.filter(id => !removed.has(id)), ...removed].slice(-Math.max(256, removed.size)),
      windows: current.cache.windows.filter(window => window.scope.type !== 'graph' || !removed.has(window.scope.parentId))
        .map(window => ({ ...window, rows: window.rows.filter(row => !removed.has(row.id)) })),
    })
    invalidate()
  }, [commit, invalidate])
  const onStructure = useCallback((event: PageStructureEvent) => {
    const entity = event.type === 'column-deleted' ? `column:${event.payload.columnId}` : `row:${event.payload.rowId}`
    if (!accepts(event.payload.pageId, entity, event.payload.updatedAt)) return
    if (event.type === 'row-created') {
      // A criação já é um fato completo para a projeção local: a página existe,
      // mas ainda não possui células. Materializá-la aqui evita invalidar e
      // reler todas as janelas carregadas apenas para descobrir esse mesmo id.
      // A resposta HTTP passa pelo mesmo merge e pode enriquecer a linha depois.
      publishCreatedRow({ id: event.payload.rowId, cells: {} }, event.payload.pageId, true)
      return
    }
    if (event.type === 'row-deleted') {
      onDeletedRows([event.payload.rowId])
      return
    }
    invalidate()
  }, [accepts, invalidate, onDeletedRows, publishCreatedRow])
  const onRowOrder = useCallback((payload: RowOrderUpdatedPayload) => {
    const options = optionsRef.current, current = sessionRef.current
    if (current.denied || !enabledRef.current || current.revokedBranches.has(payload.pageId)) return
    const root = payload.pageId === options.pageId
    const sameView = root && payload.viewId === options.viewId
    const orderChanged = sameView && payload.orderRevision > Math.max(current.notifiedOrderRevision ?? 0, current.cache.projection?.orderRevision ?? 0)
    if (orderChanged) current.notifiedOrderRevision = payload.orderRevision
    const cellEvent = rowOrderCellEvent(payload)
    const cellNeedsRefresh = cellEvent ? applyEvent(cellEvent) : false
    if (orderChanged || (!sameView && cellEvent && (cellNeedsRefresh || (root && hasCalculatedColumns(options.columns))))) invalidate()
  }, [applyEvent, invalidate])
  const bridge = useMemo<DatabaseProjectionBridge>(() => ({ orderRevision: cache.projection?.orderRevision ?? 0, onLocalMutation, onCreatedRow: publishCreatedRow, onDeletedRows, onEvent, onStructure, onRowOrder, onResync: resync, onAccessDenied: deny }), [cache.projection?.orderRevision, onLocalMutation, publishCreatedRow, onDeletedRows, onEvent, onStructure, onRowOrder, resync, deny])
  const bridgeRef = useRef(bridge); bridgeRef.current = bridge
  const branchIds = [...new Set(cache.windows.flatMap((window) => window.scope.type === 'graph' && window.scope.parentId !== options.pageId ? [window.scope.parentId] : []))].sort().join(',')
  const branchChannels = useRef(new Map<string, PageRealtimeChannel>())
  useEffect(() => {
    const channels = branchChannels.current
    return () => { for (const channel of channels.values()) channel.dispose(); channels.clear() }
  }, [session, socket])
  useEffect(() => {
    if (!socket || options.view?.view !== 'graph' || !enabled) return
    const desired = new Set(branchIds ? branchIds.split(',') : [])
    for (const [parentId, channel] of branchChannels.current) if (!desired.has(parentId)) { channel.dispose(); branchChannels.current.delete(parentId) }
    for (const parentId of desired) {
      if (branchChannels.current.has(parentId)) continue
      const channel = new PageRealtimeChannel(socket, parentId, {
        onEvent: (event) => { if (session === sessionRef.current) bridgeRef.current.onEvent(event) },
        onRowOrder: (payload) => { if (session === sessionRef.current) bridgeRef.current.onRowOrder(payload) },
        onStructureChanged: (event) => { if (session === sessionRef.current) bridgeRef.current.onStructure(event) },
        onResync: () => { if (session === sessionRef.current) bridgeRef.current.onResync() },
        onProjectionInvalidated: () => { if (session === sessionRef.current) bridgeRef.current.onResync() },
        onAccessDenied: () => {
          if (session !== sessionRef.current) return
          const removed = new Set([parentId])
          const created = { ...session.cache.created }
          let grew = true
          while (grew) {
            grew = false
            for (const node of Object.values(session.cache.navigation)) if (removed.has(node.parentId) && !removed.has(node.id)) { removed.add(node.id); grew = true }
            for (const window of session.cache.windows) if (window.scope.type === 'graph' && removed.has(window.scope.parentId)) for (const row of window.rows) if (!removed.has(row.id)) { removed.add(row.id); grew = true }
            for (const entry of Object.values(created)) if (entry.scope.type === 'graph' && removed.has(entry.scope.parentId) && !removed.has(entry.row.id)) { removed.add(entry.row.id); grew = true }
          }
          for (const id of removed) session.revokedBranches.add(id)
          session.generation++
          session.queue = session.queue.filter((param) => param.scope?.type !== 'graph' || !removed.has(param.scope.parentId))
          const navigation = { ...session.cache.navigation }
          for (const id of removed) { delete navigation[id]; if (id !== parentId) delete created[id] }
          commit(session, { ...session.cache, created, navigation, windows: session.cache.windows.filter((window) => window.scope.type !== 'graph' || !removed.has(window.scope.parentId)) })
        },
      })
      branchChannels.current.set(parentId, channel); channel.subscribe()
    }
  }, [branchIds, socket, options.view?.view, enabled, session, commit])
  const load = useCallback((target: PageViewQueryScope, direction: 'next' | 'previous') => {
    const current = sessionRef.current, stream = current.cache.windows.filter((window) => window.key === pageViewScopeKey(target))
    const edge = direction === 'next' ? stream.at(-1) : stream[0], cursor = direction === 'next' ? edge?.nextCursor : edge?.previousCursor
    if (edge && !cursor) return
    const param: FetchParam = { scope: target, cursor, direction, limit: 50 }
    if (current.completed.get(`${pageViewScopeKey(target)}:${direction}`) !== `${requestKey(param)}@${edge?.id ?? 'missing'}`) enqueue(param)
  }, [enqueue])
  const loadNext = useCallback((target: PageViewQueryScope) => load(target, 'next'), [load])
  const loadPrevious = useCallback((target: PageViewQueryScope) => load(target, 'previous'), [load])
  const ensureScope = useCallback((target: PageViewQueryScope) => { if (!sessionRef.current.cache.windows.some((window) => window.key === pageViewScopeKey(target))) enqueue({ scope: target, limit: 50 }) }, [enqueue])
  const reportWindow = useCallback((stream: string, viewport: WindowViewport) => {
    const current = sessionRef.current
    current.viewports.set(stream, viewport)
    const count = current.cache.windows.filter((window) => window.key === stream).reduce((sum, window) => sum + window.rows.length, 0)
    if (viewport.height && count) current.averageHeight.set(stream, viewport.height / count)
  }, [])
  const pinRow = useCallback((id: string, active: boolean) => {
    const current = sessionRef.current, count = Math.max(0, (current.pins.get(id) ?? 0) + (active ? 1 : -1))
    if (count) current.pins.set(id, count); else current.pins.delete(id)
    const entry = current.cache.created[id]
    if (!entry) return
    if (active && !entry.wasPinned) commit(current, { ...current.cache, created: { ...current.cache.created, [id]: { ...entry, wasPinned: true } } })
    else if (!count && entry.wasPinned) {
      const columns = optionsRef.current.columns ?? [{ id: TITLE_COLUMN_ID, key: 'title', title: '', type: 'text' as const }]
      const matches = applyViewFilters([entry.row], columns, optionsRef.current.filters.clauses).length > 0
      const created = { ...current.cache.created }
      if (matches) created[id] = { ...entry, wasPinned: false, released: true }
      else delete created[id]
      // Losing focus is not a deletion. Keep the confirmed birth outside the
      // current SQL window; only a changed filter may remove it from this view.
      commit(current, { ...current.cache, created })
    }
  }, [commit])
  const onInteractionChange = useCallback((active: boolean) => {
    const current = sessionRef.current
    current.interactions = Math.max(0, current.interactions + (active ? 1 : -1))
    if (!current.interactions && current.dirty && !current.timer && !current.running && !queryRef.current.isFetching) { current.dirty = false; reconcileRef.current() }
  }, [])
  const loadGroups = useCallback(() => { const cursor = sessionRef.current.cache.projection?.groupsNextCursor; if (cursor) enqueue({ scope: ROOT, groupCursor: cursor, limit: 50 }) }, [enqueue])
  const setScope = useCallback((target: PageViewQueryScope) => {
    if (optionsRef.current.view?.view === 'heatmap' && target.type === 'heatmap') {
      // A day is a detail stream of the current heatmap, not a new period.
      // Retain aggregates and let each day own its rows and pagination cursors.
      ensureScope(target)
      return
    }
    const kind = optionsRef.current.view?.view
    if ((kind !== 'calendar' && kind !== 'timeline') || target.type !== 'calendar') return
    // The initial API projection may already cover the requested visible days.
    // Keep that batch rather than recreating the query merely to adopt its scope.
    if (sessionRef.current.cache.windows.some((window) => window.scope.type === 'calendar' && !window.scope.day && pageViewScopeKey(window.scope) === pageViewScopeKey(target))) return
    updateScope((previous) => previous.owner === ownerRef.current && pageViewScopeKey(previous.scope) === pageViewScopeKey(target) ? previous : { owner: ownerRef.current, scope: target })
  }, [ensureScope])
  const retry = useCallback((target?: PageViewQueryScope) => {
    const current = sessionRef.current, id = pageViewScopeKey(target ?? scopeRef.current), failure = current.cache.failures[id]
    if (!failure || current.denied) return
    const failures = { ...current.cache.failures }; delete failures[id]
    commit(current, { ...current.cache, failures }); current.completed.clear()
    // "Tentar novamente" faz o que o F5 fazia: relê a configuração da view
    // antes de consultar, caso ela tenha mudado fora desta aba.
    current.initialConflicts = 0
    optionsRef.current.onReloadMetadata?.()
    if (!queryRef.current.data) void queryRef.current.refetch()
    else enqueue(failure.param)
  }, [commit, enqueue])
  const streamCacheRef = useRef<{ session: Session; streams: DatabasePagination['streams'] } | null>(null)
  const foregroundFetching = query.isFetching && !session.active?.background
  const fetchingScope = foregroundFetching && session.active?.scope ? streamKey(session.active) : undefined
  const pagination = useMemo<DatabasePagination>(() => {
    const streams: DatabasePagination['streams'] = {}
    for (const window of cache.windows) {
      const previous = streams[window.key]
      streams[window.key] = {
        scope: window.scope, rows: [...(previous?.rows ?? []), ...window.rows], total: window.total,
        hasNextPage: Boolean(window.nextCursor), hasPreviousPage: previous?.hasPreviousPage ?? Boolean(window.previousCursor),
        isFetching: foregroundFetching && (!fetchingScope || fetchingScope === window.key),
        error: cache.failures[window.key]?.error,
        beforeHeight: cache.gaps[window.key]?.before ?? 0, afterHeight: cache.gaps[window.key]?.after ?? 0,
      }
    }
    for (const entry of visibleCreated) {
      const id = pageViewScopeKey(entry.scope), stream = streams[id] ?? { scope: entry.scope, rows: [], total: 0, hasNextPage: false, hasPreviousPage: false, isFetching: false, beforeHeight: 0, afterHeight: 0 }
      const index = stream.rows.findIndex((row) => row.id === entry.row.id)
      if (index < 0) streams[id] = { ...stream, rows: [...stream.rows, entry.row] }
      else if (stream.rows[index] !== entry.row) streams[id] = { ...stream, rows: stream.rows.with(index, entry.row) }
    }
    for (const [id, failure] of Object.entries(cache.failures)) if (!streams[id]) streams[id] = { scope: failure.param.scope ?? ROOT, rows: [], total: 0, hasNextPage: false, hasPreviousPage: false, isFetching: false, beforeHeight: 0, afterHeight: 0, error: failure.error }
    const previous = streamCacheRef.current
    if (previous?.session === session) for (const [id, stream] of Object.entries(streams)) {
      const cached = previous.streams[id]
      if (!cached) continue
      const { rows, ...metadata } = stream
      const shared = replaceEqualDeep(cached, { ...metadata, rows: cached.rows })
      streams[id] = sameItems(cached.rows, rows) ? shared : { ...shared, rows }
    }
    const shared = previous?.session === session &&
      Object.keys(previous.streams).length === Object.keys(streams).length &&
      Object.entries(streams).every(([id, stream]) => stream === previous.streams[id]) ? previous.streams : streams
    streamCacheRef.current = { session, streams: shared }
    return { projection: cache.projection, streams: shared, loading: enabled && !session.denied && !cache.projection && foregroundFetching, error: cache.failures[pageViewScopeKey(scope)]?.error, deletedRowIds: cache.deletedRowIds, revoked: session.denied, navigation: cache.navigation,
      loadNext, loadPrevious, ensureScope, setScope, reportWindow, pinRow, onInteractionChange, loadGroups, retry }
  }, [cache, visibleCreated, enabled, loadNext, loadPrevious, ensureScope, setScope, reportWindow, pinRow, onInteractionChange, loadGroups, retry, foregroundFetching, fetchingScope, session, scope])
  return { pagination, bridge, loadRelationOptions, error: query.error }
}
