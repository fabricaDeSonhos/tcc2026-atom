import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { replaceEqualDeep, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  cellErrorKey,
  type BoardViewConfig,
  type BoardMoveInput,
  type BoardCreateInput,
  type RowData,
  createDefaultFormViewConfig,
  type CellChange,
  type CellEditConflict,
  type ColumnConfigPatch,
  type ColumnDataType,
  type ColumnOption,
  type DataViewKind,
  type DataViewSettings,
  type DataViewType,
  type FlowDefinition,
  type FlowExecutionResult,
  type FlowMacroOption,
  type FormViewConfig,
  type HeatmapConfig,
  type FormSubmissionInput,
  type PageTitleColumn,
  type ViewFiltersV2,
} from 'cubs-database'

import { useFeedback } from '@/contexts/FeedbackContext'
import type { UsePageRealtimeOptions } from '@/hooks/usePageRealtime'
import {
  applyLocalColumnCreated,
  applyLocalColumnConfig,
  applyLocalColumnDeleted,
  applyLocalColumnOptions,
  applyLocalColumnRename,
  applyLocalColumnType,
  applyLocalRowDeleted,
  applyRealtimeEvent,
  rowOrderCellEvent,
  restoreLocalColumnDeleted,
  restoreLocalRowDeleted,
  type RealtimeClock,
} from '@/lib/databaseRealtime'
import { FALLBACK_VIEW_ID, TITLE_COLUMN_ID, type ParsedDatabase, type ApiPageColumn, parseHeaderCols } from '@/lib/databaseParser'
import { classifyWriteError } from '@/lib/errors'
import { i18n } from '@/lib/i18n'
import { databaseService } from '@/services/DatabaseService'
import type {
  PageRealtimeChannel,
  PageStructureEvent,
} from '@/services/PageRealtimeChannel'
import { pageWriteService } from '@/services/PageWriteService'
import { columnLockService, lockedColumnKeysFor } from '@/services/ColumnLockService'
import { PageTemplateUnavailableError, pageTemplateDefaults, readPageTemplate, renewTemplateTitle } from '@/services/PageTemplateService'
import { flowService } from '@/services/FlowService'
import { formService } from '@/services/FormService'
import type { DatabaseProjectionBridge, LocalDatabaseMutation } from '@/hooks/useDatabasePagination'
import type { DatabaseRowMove } from 'cubs-database'
import { patchRowCells } from '@/lib/databaseLocalState'
import { notificationQueryRoot } from '@/hooks/useNotifications'
import { flowLocalChanges } from '@/lib/flowLocalChanges'
import type { GridTrashAllRequest } from '@/shared/cubs-database/pageViewQueryContract'

const COLUMN_RESIZE_PREVIEW_TTL_MS = 2_000
const hasCalculatedColumns = (database: ParsedDatabase | null) => database?.headerCols.some((column) => column.type === 'formula' || column.type === 'extract_as')

function createDefaultHeatmapConfig(columns: readonly { id: string; type?: ColumnDataType }[]): HeatmapConfig | undefined {
  const dateColumnId = columns.find((column) => column.type === 'date')?.id
  const checkboxColumnId = columns.find((column) => column.type === 'checkbox')?.id
  return dateColumnId && checkboxColumnId
    ? { version: 2, dateColumnId, checkboxColumnIds: [checkboxColumnId], period: { mode: 'months', monthCount: 12 } }
    : undefined
}

/**
 * Set imutável: devolve a MESMA referência quando nada muda (para não custar
 * um re-render à toa) e um Set novo quando muda.
 */
function toggleKey(set: Set<string>, key: string, present: boolean): Set<string> {
  if (present === set.has(key)) return set
  const next = new Set(set)
  if (present) next.add(key)
  else next.delete(key)
  return next
}

function structureClockKey(event: PageStructureEvent): string {
  const targetId =
    event.type === 'row-created' || event.type === 'row-deleted'
      ? event.payload.rowId
      : event.payload.columnId
  return `structure:${event.type}:${targetId}`
}

function pageTitleClockKey(pageId: string): string {
  return `page:${pageId}:title`
}

export interface UsePageDatabaseResult {
  replaceLoadedRows: (rows: RowData[]) => void
  /** Relê metadados da base (tipo/filtros/colunas) em background. */
  reloadMetadata: () => void
  database: ParsedDatabase | null
  loading: boolean
  failed: boolean
  deletingRows: boolean
  addingColumn: boolean
  /** Repasse para o `<PageShell>`: é ele quem assina a sala. */
  realtimeOptions: UsePageRealtimeOptions
  /** Larguras efêmeras recebidas; não fazem parte do snapshot persistido. */
  columnWidthPreviews: Record<string, Record<string, number>>
  /**
   * Células em estado de atenção (chave `cellErrorKey`): escrita falhou ou o
   * receiver interrompeu uma edição simultânea. É a marca visual vermelha.
   */
  cellErrors: Set<string>
  /** Handlers prontos para a `<CubsDatabase />`. */
  handlers: {
    onCreatedRow: (row: RowData) => void
    onViewSaved: (viewId: string, view: DataViewType) => void
    onBoardConfigChange: (viewId: string, patch: BoardViewConfig) => void
    onBoardMove: (viewId: string, input: BoardMoveInput) => Promise<void>
    onBoardCreateRow: (input: BoardCreateInput) => Promise<RowData | undefined>
    onAddRow: (templatePageId?: string) => void
    onFormulaSaved: (column: ApiPageColumn) => void
    onConfiguredColumnSave: (type: ColumnDataType, config: ColumnConfigPatch, columnId?: string) => Promise<void>
    onAddColumn: (type?: ColumnDataType, config?: ColumnConfigPatch) => void
    onCellChange: (change: CellChange) => void
    onCellEditConflict: (conflict: CellEditConflict) => void
    onColumnOptionsChange: (columnId: string, options: ColumnOption[]) => void
    onColumnRename: (columnId: string, name: string) => void
    onPageTitleColumnChange: (viewId: string, column: PageTitleColumn) => void
    onColumnTypeChange: (columnId: string, type: ColumnDataType, config?: ColumnConfigPatch) => void
    onColumnConfigChange: (columnId: string, patch: ColumnConfigPatch) => void
    onFlowConfigChange: (columnId: string, flow: FlowDefinition) => Promise<FlowDefinition>
    onFlowLoadMacros: (input: { columnId: string; rowId?: string }) => Promise<FlowMacroOption[]>
    onFlowExecute: (input: { columnId: string; rowId: string }) => Promise<FlowExecutionResult>
    onDeleteRow: (rowId: string) => void
    onDeleteRows: (rowIds: string[]) => void
    onDeleteAllRows: (viewId: string, selection: GridTrashAllRequest) => Promise<boolean>
    onColumnDelete: (columnId: string) => void
    onRowOrderChange: (viewId: string, orderedRows: string[]) => void
    onRowMove: (viewId: string, input: DatabaseRowMove) => Promise<void>
    onColumnOrderChange: (viewId: string, orderedHeaderCols: string[]) => void
    onColumnWidthChange: (viewId: string, columnWidths: Record<string, number>) => void
    onCalendarConfigChange: (viewId: string, patch: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarPropertyIds'>) => void
    onGridConfigChange: (viewId: string, patch: Pick<DataViewType, 'tileSize' | 'gridPropertyIds' | 'gridShowPropertyLabels'>) => void
    onCreatePageButtonLabelChange: (viewId: string, createPageButtonLabel: string) => void
    onDefaultPageTemplateChange: (viewId: string, templatePageId: string | null) => Promise<boolean>
    onFormConfigChange: (viewId: string, form: FormViewConfig) => void
    onHeatmapConfigChange: (viewId: string, heatmap: HeatmapConfig) => void
    onDashboardChange: (viewId: string, config: NonNullable<DataViewType['dashboard']>) => Promise<boolean>
    onFormSubmit: (viewId: string, input: FormSubmissionInput) => Promise<unknown>
    onColumnWidthPreview: (viewId: string, columnId: string, width: number) => void
    onViewKindChange: (viewId: string, view: DataViewKind) => void
    onAddView: (view: DataViewKind, sourceViewId: string) => Promise<string>
    onRenameView: (viewId: string, name: string) => Promise<boolean>
    onDuplicateView: (viewId: string) => Promise<string>
    onDeleteView: (viewId: string) => Promise<void>
    onViewOrderChange: (viewIds: string[]) => void
    /** "Quem pode ver?": allowlist de listagem da view; `[]` libera para todos. */
    onViewViewersChange: (viewId: string, userIds: string[]) => void
    onViewFiltersChange: (viewId: string, filters: ViewFiltersV2) => Promise<ViewFiltersV2>
  }
}

/**
 * A base de UMA página, ponta a ponta: leitura, escrita e sincronização.
 *
 * O fluxo de uma edição é sempre o mesmo triângulo:
 *
 *   1. a mutação atualiza o estado React e a projeção local na hora;
 *   2. este hook manda a escrita por **HTTP** — quem grava é sempre a API
 *      (router → rqlite, no líder do Raft). O socket NUNCA escreve;
 *   3. o backend, DEPOIS do commit, propaga o fato para a sala; os outros
 *      aplicam pelo redutor puro (`applyRealtimeEvent`). Durante uma escrita
 *      pendente, o valor local é protegido até a confirmação ou rollback.
 *
 * `ParsedDatabase` combina o catálogo com as linhas retidas pela paginação.
 * Escritas locais entram explicitamente na bridge; ela publica as linhas em
 * uma única direção, sem espelhar snapshots de volta por effects.
 */
export function usePageDatabase(pageId: string | undefined, paginationBridge?: RefObject<DatabaseProjectionBridge | null>, userId?: string): UsePageDatabaseResult {
  const feedback = useFeedback()
  const queryClient = useQueryClient()
  const [database, setDatabase] = useState<ParsedDatabase | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [columnCreationPageIds, setColumnCreationPageIds] = useState<Set<string>>(() => new Set())
  const columnCreationsInFlightRef = useRef<Set<string>>(new Set())
  // Células em atenção — escrita falhou ou edição foi interrompida pelo receiver.
  const [cellErrors, setCellErrors] = useState<Set<string>>(() => new Set())
  const [columnWidthPreviews, setColumnWidthPreviews] = useState<
    Record<string, Record<string, number>>
  >({})
  // Revisão monotônica por célula. Duas mutações da mesma célula podem ficar
  // em voo ao mesmo tempo; uma falha ANTIGA não tem autoridade para desfazer
  // o otimismo de uma edição mais nova. O Map fica em ref porque coordena
  // callbacks assíncronos, mas não desenha nada.
  const cellMutationRevisionsRef = useRef<Map<string, number>>(new Map())
  const pendingLocalCellsRef = useRef(new Map<string, { revision: number; change: CellChange }>())
  const pendingColumnOptionsRef = useRef(new Map<string, ColumnOption[]>())
  const withPendingColumnOptions = useCallback((database: ParsedDatabase) => {
    for (const [columnId, options] of pendingColumnOptionsRef.current) {
      const type = database.headerCols.find((column) => column.id === columnId)?.type
      if (type === 'select' || type === 'multi-select') database = applyLocalColumnOptions(database, columnId, options)
    }
    return database
  }, [])
  // A revisão continua protegendo troca de página/unmount e qualquer resposta
  // obsoleta. O coalescer abaixo impede sobreposição normal: há no máximo
  // uma carga em voo e uma nova passagem pendente.
  const loadRevisionRef = useRef(0)
  const loadInFlightRef = useRef<Promise<void> | null>(null)
  const loadQueuedRef = useRef(false)
  const loadScopeRef = useRef(0)
  const loadScopePageIdRef = useRef<string | undefined>(undefined)
  // Distingue a primeira leitura da página (skeleton) das ressincronizações
  // sobre uma base já utilizável, que devem acontecer sem desmontar a tabela.
  const loadedPageIdRef = useRef<string | undefined>(undefined)
  const mountedRef = useRef(true)
  const currentPageIdRef = useRef(pageId)
  currentPageIdRef.current = pageId
  // Snapshot síncrono para o contexto das mutações destrutivas otimistas.
  const databaseRef = useRef(database)
  databaseRef.current = database
  const updateDatabase = useCallback(
    (update: (current: ParsedDatabase | null) => ParsedDatabase | null) => {
      const current = databaseRef.current
      const next = update(current)
      // Eventos Socket.IO podem entrar antes do próximo render. O ref é a
      // fonte causal síncrona; o state apenas publica o mesmo snapshot na UI.
      databaseRef.current = next
      if (next !== current) setDatabase(next)
      return next
    },
    [],
  )
  const rowBatchDeleteInFlightRef = useRef(false)

  // Relógio de sincronização (último `updatedAt` por célula/coluna/view). Ref
  // e não state: ele decide se um evento entra, mas não desenha nada — virar
  // state só somaria um render por evento descartado.
  const clockRef = useRef<RealtimeClock>({})
  // Espelho canônico das views usado pelos patches por view, pelos filtros e
  // pela materialização inicial do fallback. Escritas normais não reenviam o
  // `pages.data` inteiro.
  const settingsRef = useRef<DataViewSettings>({})
  // A view fallback é uma sentinela estável de leitura, mas não é um ULID
  // válido. A primeira personalização materializa uma view real e este ref
  // mantém a tradução disponível para callbacks do render anterior.
  const materializedFallbackRef = useRef<{ pageId?: string; viewId?: string }>({ pageId })
  // Serializar os patches desta sessão preserva a ordem entre drag de linha,
  // coluna e largura sem transformar cada edição em snapshot completo.
  const viewWriteQueueRef = useRef<Promise<unknown>>(Promise.resolve())
  const filterKeyReconcileInFlightRef = useRef<Set<string>>(new Set())
  const pageRealtimeChannelRef = useRef<PageRealtimeChannel | null>(null)
  const columnResizePreviewTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  )

  const cancelColumnWidthPreviewTimers = useCallback(() => {
    for (const timer of columnResizePreviewTimersRef.current.values()) clearTimeout(timer)
    columnResizePreviewTimersRef.current.clear()
  }, [])

  const clearColumnWidthPreviews = useCallback(() => {
    cancelColumnWidthPreviewTimers()
    setColumnWidthPreviews((current) =>
      Object.keys(current).length === 0 ? current : {},
    )
  }, [cancelColumnWidthPreviewTimers])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    clearColumnWidthPreviews()
    loadedPageIdRef.current = undefined
    settingsRef.current = {}
    materializedFallbackRef.current = { pageId }
    pendingLocalCellsRef.current.clear()
    pendingColumnOptionsRef.current.clear()
    cellMutationRevisionsRef.current.clear()
    viewWriteQueueRef.current = Promise.resolve()
    if (!pageId) {
      databaseRef.current = null
      setDatabase(null)
      setLoading(false)
      setFailed(false)
      setCellErrors(new Set())
    }
    return cancelColumnWidthPreviewTimers
  }, [pageId, cancelColumnWidthPreviewTimers, clearColumnWidthPreviews])

  const performLoad = useCallback(async (): Promise<void> => {
    if (!pageId) return
    const revision = loadRevisionRef.current + 1
    loadRevisionRef.current = revision
    const scope = loadScopeRef.current
    const isCurrent = () =>
      mountedRef.current &&
      currentPageIdRef.current === pageId &&
      loadScopeRef.current === scope &&
      loadRevisionRef.current === revision
    // Um evento recebido depois do início deste fetch torna a resposta
    // potencialmente stale. `applyRealtimeEvent` troca a referência do clock
    // sempre que aplica conteúdo, então ela funciona como versão causal.
    const clockAtStart = clockRef.current
    const exposesLoading = loadedPageIdRef.current !== pageId

    // Skeleton pertence somente à primeira carga/troca de página. Um ACK de
    // reconexão ou fallback estrutural relê em background e conserva a tabela.
    if (exposesLoading) {
      setLoading(true)
      setFailed(false)
    }
    try {
      const loaded = withPendingColumnOptions(await databaseService.loadPage(pageId))
      if (!isCurrent() || clockRef.current !== clockAtStart) return
      clockRef.current = {}
      loadedPageIdRef.current = pageId
      setFailed(false)
      const current = databaseRef.current
      const next = paginationBridge && !exposesLoading && current
        ? replaceEqualDeep(current, { ...loaded, rows: current.rows })
        : loaded
      settingsRef.current = next.settings
      // O receiver pode entrar no mesmo lote que a resolução da leitura. O
      // espelho síncrono precisa publicar o snapshot antes do setState.
      databaseRef.current = next
      setDatabase(next)

      if (
        loaded.needsFilterKeyReconcile &&
        !filterKeyReconcileInFlightRef.current.has(pageId)
      ) {
        filterKeyReconcileInFlightRef.current.add(pageId)
        const reconcileClock = clockRef.current
        void databaseService
          .reconcileFilterKeys(pageId)
          .then((reconciled) => {
            if (
              !mountedRef.current ||
              currentPageIdRef.current !== pageId ||
              clockRef.current !== reconcileClock
            ) {
              return
            }
            updateDatabase((current) => {
              if (!current) return current
              const settings =
                Object.keys(reconciled.settings).length > 0
                  ? reconciled.settings
                  : current.settings
              settingsRef.current = settings
              return withPendingColumnOptions({
                ...current,
                settings,
                headerCols: reconciled.headerCols,
                needsFilterKeyReconcile: false,
              })
            })
          })
          .catch(() => undefined)
          .finally(() => {
            filterKeyReconcileInFlightRef.current.delete(pageId)
          })
      }
    } catch {
      // Uma falha de resync não apaga um snapshot que ainda é utilizável.
      if (isCurrent() && exposesLoading) setFailed(true)
    } finally {
      if (isCurrent() && exposesLoading) setLoading(false)
    }
  }, [pageId, paginationBridge, updateDatabase, withPendingColumnOptions])

  /**
   * Coalescência autoritativa: eventos estruturais/ACKs durante uma leitura
   * não abrem requests paralelas. Eles reservam exatamente uma nova passagem
   * depois da atual; novos sinais durante essa passagem podem reservar outra.
   */
  const reload = useCallback(() => {
    if (!pageId) return

    if (loadInFlightRef.current) {
      loadQueuedRef.current = true
      return
    }

    const scope = loadScopeRef.current
    const start = () => {
      const request = performLoad()
      loadInFlightRef.current = request
      void request.finally(() => {
        if (loadScopeRef.current !== scope || loadInFlightRef.current !== request) return
        loadInFlightRef.current = null
        if (!loadQueuedRef.current) return
        loadQueuedRef.current = false
        start()
      })
    }

    start()
  }, [pageId, performLoad])

  useEffect(() => {
    // StrictMode repete effects em desenvolvimento. Resetar somente quando o
    // id realmente muda conserva a garantia de uma request em voo também lá.
    if (loadScopePageIdRef.current !== pageId) {
      loadScopePageIdRef.current = pageId
      loadScopeRef.current += 1
      loadInFlightRef.current = null
      loadQueuedRef.current = false
    }
    reload()
  }, [pageId, reload])

  const applyDatabaseEvent = useCallback<NonNullable<UsePageRealtimeOptions['onEvent']>>(
    (event) => {
      const pendingKey = event.type === 'cell-updated' ? cellErrorKey(event.payload.rowId, event.payload.columnId)
        : event.type === 'row-updated' ? cellErrorKey(event.payload.rowId, TITLE_COLUMN_ID) : undefined
      if (pendingKey && pendingLocalCellsRef.current.has(pendingKey)) return
      // Qualquer snapshot confirmado substitui os previews: ele é a verdade
      // durável, inclusive quando o resize acabou ou sua escrita foi superada.
      if (event.type === 'view-updated') clearColumnWidthPreviews()
      const current = databaseRef.current
      if (!current) return
      const result = applyRealtimeEvent(current, clockRef.current, event, i18n('pages.app.cubs-database.coluna-titulo'))
      if (!result.applied) return
      clockRef.current = result.clock
      if (result.database === current) return
      const next = event.type === 'column-updated' ? withPendingColumnOptions(result.database) : result.database
      settingsRef.current = next.settings
      // The next local action in this same React batch must see the remote fact.
      databaseRef.current = next
      setDatabase(next)
    },
    [clearColumnWidthPreviews, withPendingColumnOptions],
  )

  const handleRealtimeEvent = useCallback<NonNullable<UsePageRealtimeOptions['onEvent']>>((event) => {
    paginationBridge?.current?.onEvent(event)
    applyDatabaseEvent(event)
  }, [paginationBridge, applyDatabaseEvent])

  const handleRowOrder = useCallback<NonNullable<UsePageRealtimeOptions['onRowOrder']>>((payload) => {
    if (currentPageIdRef.current !== payload.pageId) return
    const projection = paginationBridge?.current
    projection?.onRowOrder(payload)
    const cellEvent = rowOrderCellEvent(payload)
    if (!cellEvent) return
    applyDatabaseEvent(cellEvent)
    if (!projection && hasCalculatedColumns(databaseRef.current)) reload()
  }, [paginationBridge, applyDatabaseEvent, reload])

  const handlePageUpdated = useCallback<
    NonNullable<UsePageRealtimeOptions['onPageUpdated']>
  >(
    (payload) => {
      if (payload.pageId !== pageId) return

      const key = pageTitleClockKey(payload.pageId)
      const appliedAt = clockRef.current[key]
      // O processo único do Socket.IO preserva a ordem de emissão. Aceitar o
      // empate deixa o segundo commit do mesmo milissegundo vencer, igual aos
      // eventos de célula e view do redutor.
      if (appliedAt !== undefined && appliedAt > payload.updatedAt) return

      // Trocar a referência também invalida um load que começou antes deste
      // fato. Durante a primeira carga, agenda uma nova leitura porque ainda
      // não existe ParsedDatabase seguro onde aplicar o título diretamente.
      clockRef.current = { ...clockRef.current, [key]: payload.updatedAt }
      if (loadedPageIdRef.current !== pageId) {
        reload()
        return
      }

      const current = databaseRef.current
      if (!current) return
      const next = { ...current, pageTitle: payload.title }
      databaseRef.current = next
      setDatabase(next)
    },
    [pageId, reload],
  )

  const handleRemoteColumnResize = useCallback<
    NonNullable<UsePageRealtimeOptions['onColumnResize']>
  >((payload) => {
    const key = `${payload.viewId}:${payload.columnId}`
    const previousTimer = columnResizePreviewTimersRef.current.get(key)
    if (previousTimer) clearTimeout(previousTimer)

    setColumnWidthPreviews((current) => ({
      ...current,
      [payload.viewId]: {
        ...current[payload.viewId],
        [payload.columnId]: payload.width,
      },
    }))

    columnResizePreviewTimersRef.current.set(
      key,
      setTimeout(() => {
        columnResizePreviewTimersRef.current.delete(key)
        setColumnWidthPreviews((current) => {
          const view = current[payload.viewId]
          if (!view || !(payload.columnId in view)) return current
          const { [payload.columnId]: _expired, ...remainingColumns } = view
          const next = { ...current }
          if (Object.keys(remainingColumns).length > 0) next[payload.viewId] = remainingColumns
          else delete next[payload.viewId]
          return next
        })
      }, COLUMN_RESIZE_PREVIEW_TTL_MS),
    )
  }, [])

  const handleRealtimeChannelChange = useCallback<
    NonNullable<UsePageRealtimeOptions['onChannelChange']>
  >((channel) => {
    pageRealtimeChannelRef.current = channel
  }, [])

  const handleStructureChanged = useCallback<
    NonNullable<UsePageRealtimeOptions['onStructureChanged']>
  >(
    (event) => {
      paginationBridge?.current?.onStructure(event)
      // Também invalida qualquer snapshot completo que tenha começado antes
      // deste fato. Se já houver uma leitura em voo, o coalescer agenda uma
      // passagem silenciosa depois dela para não reintroduzir estado velho.
      clockRef.current = {
        ...clockRef.current,
        [structureClockKey(event)]: event.payload.updatedAt,
      }

      const current = databaseRef.current
      if (event.type === 'row-created' && !paginationBridge) {
        if (current && !current.rows.some((row) => row.id === event.payload.rowId)) {
          const next = {
            ...current,
            rows: [...current.rows, { id: event.payload.rowId, cells: {} }],
          }
          databaseRef.current = next
          setDatabase(next)
        }
      } else if (event.type === 'row-deleted') {
        if (current) {
          const next = applyLocalRowDeleted(current, event.payload.rowId)
          databaseRef.current = next
          setDatabase(next)
        }
        setCellErrors((current) => {
          const prefix = `${event.payload.rowId}:`
          const next = new Set([...current].filter((key) => !key.startsWith(prefix)))
          return next.size === current.size ? current : next
        })
      } else if (event.type === 'column-deleted') {
        if (current) {
          const next = applyLocalColumnDeleted(current, event.payload.columnId)
          databaseRef.current = next
          setDatabase(next)
        }
        setCellErrors((current) => {
          const suffix = `:${event.payload.columnId}`
          const next = new Set([...current].filter((key) => !key.endsWith(suffix)))
          return next.size === current.size ? current : next
        })
      }

      // Durante a primeira leitura ou outra leitura já ativa, garante que a
      // resposta anterior ao evento não vença o merge incremental.
      if (loadedPageIdRef.current !== pageId || loadInFlightRef.current || (!paginationBridge && (event.type === 'row-created' || event.type === 'row-deleted') && hasCalculatedColumns(current))) reload()
    },
    [pageId, reload, paginationBridge],
  )

  // Traduz o erro HTTP numa notificação. A CLASSE do erro (`classifyWriteError`,
  // puro) vira o sufixo da chave i18n; o texto sai do locale.
  const notifyWriteError = useCallback(
    (error: unknown) => {
      feedback({
        title: i18n('feedback.escrita.titulo'),
        description: error instanceof PageTemplateUnavailableError ? error.message : i18n(`feedback.escrita.${classifyWriteError(error)}`),
        variant: 'error',
      })
    },
    [feedback],
  )

  // As escritas SEM rollback fino (rename, options, snapshot) revertem o
  // otimismo pelo remédio grosso: reler a base. O reload re-sincroniza a UI
  // com o que o servidor de fato gravou, desfazendo a mudança que falhou.
  const handleWriteError = useCallback(
    (error: unknown) => {
      notifyWriteError(error)
      reload()
    },
    [notifyWriteError, reload],
  )

  const enqueueViewWrite = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    const request = viewWriteQueueRef.current.catch(() => undefined).then(write)
    viewWriteQueueRef.current = request.catch(() => undefined)
    return request
  }, [])

  const rememberView = useCallback((viewId: string, view: DataViewType, replaceFallback = false) => {
    if (!mountedRef.current || currentPageIdRef.current !== pageId) return
    const { [FALLBACK_VIEW_ID]: _fallback, ...saved } = settingsRef.current
    const settings = { ...(replaceFallback ? saved : settingsRef.current), [viewId]: view }
    settingsRef.current = settings
    updateDatabase((current) => (current ? { ...current, settings } : current))
  }, [pageId, updateDatabase])

  /** Cria a view real do fallback sem publicá-la na UI (ver saveViewPatch). */
  const createFallbackView = useCallback(async () => {
    if (!pageId) return null
    const fallback = settingsRef.current[FALLBACK_VIEW_ID]
    if (!fallback) return null
    const created = await pageWriteService.createView(
      pageId,
      'table',
      fallback.name || i18n('pages.app.cubs-database.view-padrao'),
      fallback.title,
    )
    materializedFallbackRef.current = { pageId, viewId: created.viewId }
    return created
  }, [pageId])

  const materializeFallbackView = useCallback(async (): Promise<string | null> => {
    const created = await createFallbackView()
    if (!created) return null
    rememberView(created.viewId, created.view, true)
    return created.viewId
  }, [createFallbackView, rememberView])

  /** Views existentes usam PATCH; o fallback nasce pelo POST atômico. */
  const saveViewPatch = useCallback(
    async (viewId: string, patch: Partial<DataViewType>): Promise<boolean> => {
      if (!pageId) return false
      const reportFailure = (error: unknown) => {
        handleWriteError(error)
        return false
      }
      if (viewId === FALLBACK_VIEW_ID) {
        return enqueueViewWrite(async () => {
          // Publicar a view recém-criada ANTES do patch fazia a UI consultar
          // por um instante com o tipo antigo (tabela) enquanto o PATCH gravava
          // o novo: o backend respondia 409 VIEW_CHANGED. Só a versão final
          // (já com o patch) entra na UI.
          const created = await createFallbackView()
          const targetId = created?.viewId ?? materializedFallbackRef.current.viewId
          if (!targetId) throw new Error('View ausente')
          try {
            const response = await pageWriteService.patchView(pageId, targetId, patch)
            rememberView(targetId, response.view, true)
          } catch (error) {
            if (created) rememberView(created.viewId, created.view, true)
            throw error
          }
          return true
        }).catch(reportFailure)
      }
      const current = settingsRef.current[viewId]
      if (!current) return false
      const changesProjection = (patch.view !== undefined && patch.view !== current.view)
        || (current.view === 'timeline' && patch.dateColumnId !== undefined && patch.dateColumnId !== current.dateColumnId)
      const waitForConfirmation = changesProjection || patch.defaultPageTemplateId !== undefined || patch.dashboard !== undefined
      if (!waitForConfirmation) {
        const settings = {
          ...settingsRef.current,
          [viewId]: { ...current, ...patch, ...(patch.board && { board: { ...current.board, ...patch.board } }) },
        }
        settingsRef.current = settings
        updateDatabase((database) => (database ? { ...database, settings } : database))
      }

      return enqueueViewWrite(async () => {
        const response = await pageWriteService.patchView(pageId, viewId, patch)
        if (waitForConfirmation) rememberView(viewId, response.view)
        return true
      }).catch(reportFailure)
    },
    [createFallbackView, enqueueViewWrite, handleWriteError, pageId, rememberView, updateDatabase],
  )

  const saveViewFilters = useCallback(
    async (viewId: string, filters: ViewFiltersV2): Promise<ViewFiltersV2> => {
      if (!pageId) throw new Error('Página ausente')
      const response = await enqueueViewWrite(async () => {
        const targetId = viewId === FALLBACK_VIEW_ID
          ? await materializeFallbackView() ?? materializedFallbackRef.current.viewId
          : viewId
        if (!targetId || !settingsRef.current[targetId]) throw new Error('View ausente')
        const saved = await pageWriteService.saveViewFilters(pageId, targetId, filters)
        return { saved, targetId }
      })

      if (mountedRef.current && currentPageIdRef.current === pageId) {
        const current = settingsRef.current[response.targetId]
        if (current) {
          const settings = {
            ...settingsRef.current,
            [response.targetId]: { ...current, filters: response.saved.filters },
          }
          settingsRef.current = settings
          updateDatabase((database) => (database ? { ...database, settings } : database))
        }
      }
      return response.saved.filters
    },
    [enqueueViewWrite, materializeFallbackView, pageId, updateDatabase],
  )

  const addView = useCallback(
    async (kind: DataViewKind, sourceViewId: string): Promise<string> => {
      if (!pageId) throw new Error('Página ausente')
      try {
        return await enqueueViewWrite(async () => {
          const sourceTitle = settingsRef.current[sourceViewId]?.title
          await materializeFallbackView()

          const label = i18n(`pages.app.cubs-database.views.${kind}`)
          const names = new Set(Object.values(settingsRef.current).map((view) => view.name))
          let name = label
          for (let suffix = 2; names.has(name); suffix += 1) name = `${label} ${suffix}`
          const form = kind === 'form'
            ? createDefaultFormViewConfig(databaseRef.current?.headerCols ?? [])
            : undefined
          const heatmap = kind === 'heatmap'
            ? createDefaultHeatmapConfig(databaseRef.current?.headerCols ?? [])
            : undefined
          if (kind === 'form' && !form) throw new Error('Crie uma coluna Flow antes do formulário')
          if (kind === 'heatmap' && !heatmap) throw new Error('Crie uma coluna de data e uma checkbox antes do Mapa de calor')
          const created = kind === 'heatmap'
            ? await pageWriteService.createView(pageId, kind, name, sourceTitle, undefined, heatmap)
            : kind === 'form'
              ? await pageWriteService.createView(pageId, kind, name, sourceTitle, form ?? undefined)
              : await pageWriteService.createView(pageId, kind, name, sourceTitle)
          rememberView(created.viewId, created.view)
          return created.viewId
        })
      } catch (error) {
        handleWriteError(error)
        throw error
      }
    },
    [enqueueViewWrite, handleWriteError, materializeFallbackView, pageId, rememberView],
  )

  const duplicateView = useCallback(async (viewId: string): Promise<string> => {
    if (!pageId) throw new Error('Página ausente')
    try {
      return await enqueueViewWrite(async () => {
        const sourceId = viewId === FALLBACK_VIEW_ID
          ? await materializeFallbackView()
          : viewId
        if (!sourceId || !settingsRef.current[sourceId]) throw new Error('View ausente')
        const created = await pageWriteService.duplicateView(pageId, sourceId)
        rememberView(created.viewId, created.view)
        return created.viewId
      })
    } catch (error) {
      handleWriteError(error)
      throw error
    }
  }, [enqueueViewWrite, handleWriteError, materializeFallbackView, pageId, rememberView])

  const deleteView = useCallback(async (viewId: string): Promise<void> => {
    if (!pageId) throw new Error('Página ausente')
    try {
      await enqueueViewWrite(async () => {
        const targetId = viewId === FALLBACK_VIEW_ID
          ? await materializeFallbackView()
          : viewId
        if (!targetId || !settingsRef.current[targetId]) throw new Error('View ausente')
        await pageWriteService.deleteView(pageId, targetId)
        if (!mountedRef.current || currentPageIdRef.current !== pageId) return
        const { [targetId]: _deleted, ...settings } = settingsRef.current
        settingsRef.current = settings
        updateDatabase((current) => (current ? { ...current, settings } : current))
      })
    } catch (error) {
      handleWriteError(error)
      throw error
    }
  }, [enqueueViewWrite, handleWriteError, materializeFallbackView, pageId, updateDatabase])

  /**
   * A CÉLULA é a escrita de maior frequência e a única com rollback FINO — daí
   * o `useMutation` (o padrão que SignIn/SignUp já usam), que dá o ciclo
   * onMutate/onError com contexto sem gerência manual:
   *
   *  - `onMutate`: aplica o otimismo e LIMPA a marca de erro anterior (é uma
   *    nova tentativa);
   *  - `onError`: desfaz o otimismo voltando ao `previousValue` — "se deu erro,
   *    não era para atualizar" — MARCA a célula e notifica;
   *  - sucesso: a marca já saiu no onMutate e o eco do servidor confirma o
   *    valor, então não há o que fazer.
   */
  const applyLocalChanges = useCallback((changes: CellChange[]) => {
    const current = databaseRef.current
    if (!current || !changes.length) return
    const next = { ...current, rows: current.rows.map((row) => patchRowCells(row, changes)) }
    databaseRef.current = next
    setDatabase(next)
  }, [])
  const beginLocalMutation = useCallback((changes: CellChange[], move?: DatabaseRowMove): LocalDatabaseMutation => {
    const mutationPageId = pageId
    const revisions = new Map<string, number>()
    for (const change of changes) {
      const key = cellErrorKey(change.rowId, change.columnId)
      const revision = (cellMutationRevisionsRef.current.get(key) ?? 0) + 1
      revisions.set(key, revision); cellMutationRevisionsRef.current.set(key, revision)
      pendingLocalCellsRef.current.set(key, { revision, change })
    }
    const projection = paginationBridge?.current?.onLocalMutation(changes, move)
    applyLocalChanges(changes)
    let finished = false
    const finish = (confirmed?: CellChange[], rollback = false, orderRevision?: number) => {
      if (finished) return
      finished = true
      if (currentPageIdRef.current !== mutationPageId || !mountedRef.current) return
      const latest = changes.filter((change) => {
        const key = cellErrorKey(change.rowId, change.columnId)
        return cellMutationRevisionsRef.current.get(key) === revisions.get(key)
      })
      latest.forEach((change) => pendingLocalCellsRef.current.delete(cellErrorKey(change.rowId, change.columnId)))
      const writes = rollback ? latest.map((change) => ({ ...change, value: change.previousValue }))
        : confirmed?.filter((change) => {
          const key = cellErrorKey(change.rowId, change.columnId)
          return revisions.has(key) ? cellMutationRevisionsRef.current.get(key) === revisions.get(key) : !pendingLocalCellsRef.current.has(key)
        }) ?? []
      applyLocalChanges(writes)
      if (rollback) projection?.rollback()
      else projection?.commit(writes, orderRevision)
    }
    return { commit: (confirmed, orderRevision) => finish(confirmed, false, orderRevision), rollback: () => finish(undefined, true) }
  }, [pageId, paginationBridge, applyLocalChanges])
  const cellMutation = useMutation({
    mutationFn: (change: CellChange) => pageWriteService.saveCell(change),
    onMutate: (change: CellChange) => {
      const key = cellErrorKey(change.rowId, change.columnId)
      setCellErrors((prev) => toggleKey(prev, key, false))
      const local = beginLocalMutation([change])
      return { key, revision: cellMutationRevisionsRef.current.get(key), local }
    },
    onSuccess: (_data, _change, context) => context?.local.commit(),
    onError: (_error, _change, context) => {
      context?.local.rollback()
      // A célula já recebeu outra edição depois desta requisição. Reverter,
      // marcar ou notificar agora atribuiria a falha velha ao valor novo.
      if (
        !context ||
        cellMutationRevisionsRef.current.get(context.key) !== context.revision
      ) {
        return
      }

      setCellErrors((prev) => toggleKey(prev, context.key, true))
      notifyWriteError(_error)

      // 404 = o snapshot dizia "existe", mas a célula/página já sumiu; 409 =
      // dizia "ausente", mas alguém a criou. Sem reler, toda tentativa seguinte
      // repete o mesmo PUT/POST errado e fica presa no mesmo impasse.
      const kind = classifyWriteError(_error)
      if (kind === 'nao-encontrado' || kind === 'conflito' || Array.isArray(_change.value)) reload()
    },
  })

  const rowDeleteMutation = useMutation({
    mutationFn: (rowId: string) => pageWriteService.deleteRow(rowId),
    onMutate: (rowId: string) => {
      const beforeDelete = databaseRef.current
      if (!beforeDelete) return undefined
      const clockKey = `structure:row-deleted:${rowId}`
      const next = applyLocalRowDeleted(beforeDelete, rowId)
      databaseRef.current = next
      setDatabase(next)
      setCellErrors((current) => {
        const prefix = `${rowId}:`
        return new Set([...current].filter((key) => !key.startsWith(prefix)))
      })
      return {
        pageId: currentPageIdRef.current,
        beforeDelete,
        clockKey,
        clockValue: clockRef.current[clockKey],
      }
    },
    onSuccess: (_result, rowId, context) => {
      if (context?.pageId === currentPageIdRef.current) paginationBridge?.current?.onDeletedRows([rowId])
    },
    onError: (error, rowId, context) => {
      notifyWriteError(error)
      if (
        !context ||
        currentPageIdRef.current !== context.pageId ||
        clockRef.current[context.clockKey] !== context.clockValue
      ) {
        return
      }
      updateDatabase((current) => {
        if (!current) return current
        const restored = restoreLocalRowDeleted(current, context.beforeDelete, rowId)
        return restored
      })
    },
  })

  const rowBatchDeleteMutation = useMutation({
    mutationFn: (scope: { pageId: string; rowIds: string[] } | { pageId: string; viewId: string; selection: GridTrashAllRequest }) =>
      'selection' in scope ? pageWriteService.deleteAllGridRows(scope.pageId, scope.viewId, scope.selection) : pageWriteService.deleteRows(scope.rowIds),
    onSuccess: (result, scope) => {
      if (!mountedRef.current || currentPageIdRef.current !== scope.pageId) return
      // Só retira o que a API confirmou. Falhas preservam linha, edição e seleção.
      const deleted = new Set(result.deletedRowIds)
      updateDatabase((current) => {
        if (!current) return current
        const rows = current.rows.filter((row) => !deleted.has(row.id))
        return rows.length === current.rows.length ? current : { ...current, rows }
      })
      if (deleted.size > 0) paginationBridge?.current?.onDeletedRows(result.deletedRowIds)
      setCellErrors((current) => new Set([...current].filter((key) => !deleted.has(key.split(':')[0]))))
      const succeeded = result.deletedRowIds.length
      const failed = result.failures.length
      feedback({
        title: i18n(`feedback.lixeira.${failed ? 'falha' : 'sucesso'}`, { count: failed || succeeded }),
        ...(failed > 0 && {
          description: i18n('feedback.lixeira.resultado', { deleted: succeeded, failed }) + ' ' +
            i18n(`feedback.escrita.${classifyWriteError(result.failures[0].error)}`),
        }),
        variant: failed ? (succeeded ? 'warning' : 'error') : 'success',
      })
    },
    onError: (error, scope) => {
      if ('selection' in scope && currentPageIdRef.current === scope.pageId) paginationBridge?.current?.onResync()
      notifyWriteError(error)
    },
    onSettled: () => { rowBatchDeleteInFlightRef.current = false },
  })

  const deleteSelectedRows = useCallback((rowIds: string[]) => {
    if (!pageId || rowBatchDeleteInFlightRef.current) return
    const available = new Set(databaseRef.current?.rows.map(({ id }) => id))
    const selected = [...new Set(rowIds)].filter((id) => available.has(id))
    if (selected.length === 0) return
    rowBatchDeleteInFlightRef.current = true
    rowBatchDeleteMutation.mutate({ pageId, rowIds: selected })
  }, [pageId, rowBatchDeleteMutation.mutate])

  const deleteAllGridRows = useCallback(async (viewId: string, selection: GridTrashAllRequest) => {
    if (!pageId || rowBatchDeleteInFlightRef.current) return false
    rowBatchDeleteInFlightRef.current = true
    await rowBatchDeleteMutation.mutateAsync({ pageId, viewId, selection })
    return true
  }, [pageId, rowBatchDeleteMutation.mutateAsync])

  const columnDeleteMutation = useMutation({
    mutationFn: (columnId: string) => {
      if (!pageId || columnId === TITLE_COLUMN_ID) return Promise.resolve(null)
      return pageWriteService.deleteColumn(pageId, columnId)
    },
    onMutate: (columnId: string) => {
      const beforeDelete = databaseRef.current
      if (!beforeDelete || columnId === TITLE_COLUMN_ID) return undefined
      const clockKey = `structure:column-deleted:${columnId}`
      const next = applyLocalColumnDeleted(beforeDelete, columnId)
      databaseRef.current = next
      setDatabase(next)
      setCellErrors((current) => {
        const suffix = `:${columnId}`
        return new Set([...current].filter((key) => !key.endsWith(suffix)))
      })
      return {
        pageId: currentPageIdRef.current,
        beforeDelete,
        clockKey,
        clockValue: clockRef.current[clockKey],
      }
    },
    onError: (error, columnId, context) => {
      notifyWriteError(error)
      if (
        !context ||
        currentPageIdRef.current !== context.pageId ||
        clockRef.current[context.clockKey] !== context.clockValue
      ) {
        return
      }
      updateDatabase((current) => {
        if (!current) return current
        const restored = restoreLocalColumnDeleted(current, context.beforeDelete, columnId)
        return restored
      })
    },
  })

  const handleCellEditConflict = useCallback(
    (conflict: CellEditConflict) => {
      const key = cellErrorKey(conflict.rowId, conflict.columnId)

      // Um evento autoritativo também invalida o rollback de qualquer request
      // antiga ainda em voo. Sem isto, uma falha atrasada poderia restaurar o
      // valor anterior POR CIMA daquele que acabou de chegar pelo receiver.
      const accepted = beginLocalMutation([{ rowId: conflict.rowId, columnId: conflict.columnId, value: conflict.value,
        previousValue: databaseRef.current?.rows.find((row) => row.id === conflict.rowId)?.cells[conflict.columnId]?.value }])
      accepted.commit()
      setCellErrors((prev) => toggleKey(prev, key, true))
      feedback({
        title: i18n('feedback.realtime.titulo'),
        description: i18n('feedback.realtime.edicao-interrompida', {
          column: conflict.columnTitle,
          value: conflict.displayValue,
        }),
        variant: 'warning',
      })
    },
    [feedback, beginLocalMutation],
  )

  const mutateCell = cellMutation.mutateAsync
  const replaceLoadedRows = useCallback((rows: RowData[]) => {
    const current = databaseRef.current
    if (!current || current.rows === rows || (current.rows.length === rows.length && current.rows.every((row, index) => row === rows[index]))) return
    const pending = [...pendingLocalCellsRef.current.values()].map((entry) => entry.change)
    const next = { ...current, rows: pending.length ? rows.map((row) => patchRowCells(row, pending)) : rows }
    // A cache paginada é estado local canônico. Publicá-la apenas dentro do
    // updater do React deixa um socket do mesmo lote ler a lista anterior.
    databaseRef.current = next
    setDatabase(next)
  }, [])
  const handlers = {
    onBoardConfigChange: useCallback((viewId: string, board: BoardViewConfig) => { void saveViewPatch(viewId, { board }) }, [saveViewPatch]),
    onDashboardChange: useCallback((viewId: string, dashboard: NonNullable<DataViewType['dashboard']>) => saveViewPatch(viewId, { dashboard }), [saveViewPatch]),
    onBoardMove: useCallback(async (viewId: string, input: BoardMoveInput) => {
      if (!pageId) return
      const row = databaseRef.current?.rows.find((entry) => entry.id === input.rowId)
      if (!row) throw new Error('Página não encontrada')
      const previousValue = row.cells[input.selectColumnId]?.value
      if (paginationBridge) {
        const changesStatus = (previousValue ?? null) !== input.optionId
        const changes = changesStatus ? [{ rowId: input.rowId, columnId: input.selectColumnId, value: input.optionId, previousValue }] : []
        const local = beginLocalMutation(changes, input)
        try {
          const result = await pageWriteService.moveRow(pageId, viewId, {
            rowId: input.rowId, beforeId: input.beforeId, afterId: input.afterId, boundary: input.boundary,
            expectedOrderRevision: paginationBridge.current?.orderRevision ?? 0,
            ...(changesStatus ? { targetOptionId: input.optionId, previousOptionId: typeof previousValue === 'string' ? previousValue : null } : {}),
          })
          local.commit(changes, result.orderRevision)
        } catch (error) { local.rollback(); handleWriteError(error); throw error }
        return
      }
      if ((previousValue ?? null) !== input.optionId) {
        await mutateCell({ rowId: input.rowId, columnId: input.selectColumnId, value: input.optionId, previousValue })
      }
      if (currentPageIdRef.current !== pageId) return
      try {
        const response = await enqueueViewWrite(() => pageWriteService.patchView(pageId, viewId, { orderedRows: input.orderedRows }))
        rememberView(viewId, response.view)
      } catch (error) { handleWriteError(error); throw error }
    }, [pageId, mutateCell, enqueueViewWrite, rememberView, handleWriteError, paginationBridge, beginLocalMutation]),
    onBoardCreateRow: useCallback(async (input: BoardCreateInput): Promise<RowData | undefined> => {
      if (!pageId) return undefined
      let created
      try { created = await pageWriteService.createRow(pageId) }
      catch (error) { handleWriteError(error); throw error }
      if (currentPageIdRef.current !== pageId) return undefined
      let row: RowData = { id: created.id, cells: {} }
      const current = databaseRef.current
      if (current && !current.rows.some((entry) => entry.id === row.id)) {
        const next = { ...current, rows: [...current.rows, row] }
        databaseRef.current = next; setDatabase(next)
      }
      if (input.optionId !== null) {
        try {
          await mutateCell({ rowId: row.id, columnId: input.selectColumnId, value: input.optionId, previousValue: undefined })
          row = { ...row, cells: { [input.selectColumnId]: { value: input.optionId } } }
        } catch { /* The page remains available in Sem valor after a failed assignment. */ }
      }
      if (currentPageIdRef.current !== pageId) return undefined
      paginationBridge?.current?.onCreatedRow(row)
      if (!paginationBridge && hasCalculatedColumns(databaseRef.current)) reload()
      return row
    }, [pageId, mutateCell, handleWriteError, paginationBridge, reload]),
    onViewSaved: useCallback((viewId: string, view: DataViewType) => rememberView(viewId, view, true), [rememberView]),
    onCreatedRow: useCallback((row: RowData) => {
      if (!pageId || currentPageIdRef.current !== pageId) return
      if (paginationBridge?.current) {paginationBridge.current.onCreatedRow(row); return}
      updateDatabase(current => current ? ({...current, rows: [...current.rows.filter(candidate => candidate.id !== row.id), row]}) : current)
      if (databaseRef.current && hasCalculatedColumns(databaseRef.current)) reload()
    }, [pageId, paginationBridge, updateDatabase, reload]),
    onAddRow: useCallback((templatePageId?: string) => {
      if (!pageId) return
      void (async () => {
        let input: Parameters<typeof pageWriteService.createRow>[1]
        if (templatePageId) {
          if (!userId) throw new PageTemplateUnavailableError()
          const [template, columns, lockConfig] = await Promise.all([
            readPageTemplate(pageId, templatePageId),
            databaseService.getColumns(pageId),
            columnLockService.get(pageId),
          ])
          const {title, values} = pageTemplateDefaults(template.row, parseHeaderCols(columns, ''), lockedColumnKeysFor(lockConfig.locks, userId))
          if (currentPageIdRef.current !== pageId) return
          input = {title: title && renewTemplateTitle(title, new Date().toISOString()), values, templatePageId}
        }
        const created = input ? await pageWriteService.createRow(pageId, input) : await pageWriteService.createRow(pageId)
        if (currentPageIdRef.current !== pageId) return
        const row: RowData = { id: created.id, cells: {
          ...Object.fromEntries(Object.entries(input?.values ?? {}).map(([id, value]) => [id, {value}])),
          ...(created.title != null && {[TITLE_COLUMN_ID]: {value: created.title}}),
        } }
        if (paginationBridge?.current) {
          // O cache paginado concentra o merge de criações locais e remotas.
          paginationBridge.current.onCreatedRow(row)
          return
        }
        const current = databaseRef.current
        if (!current) return
        const previous = current.rows.find(candidate => candidate.id === created.id)
        if (!previous || input) updateDatabase(database => database && ({
          ...database,
          rows: previous
            ? database.rows.map(candidate => candidate.id === row.id ? {...candidate, cells: {...row.cells, ...candidate.cells}} : candidate)
            : [...database.rows, row],
        }))
        if (hasCalculatedColumns(current)) reload()
      })().catch(handleWriteError)
    }, [handleWriteError, pageId, paginationBridge, reload, updateDatabase, userId]),
    onAddColumn: useCallback((type: ColumnDataType = 'text', config?: ColumnConfigPatch) => {
      if (!pageId || columnCreationsInFlightRef.current.has(pageId)) return
      // A guarda é síncrona: duas ativações antes do próximo render precisam
      // compartilhar a mesma criação, mesmo se o eco chegar antes do HTTP.
      columnCreationsInFlightRef.current.add(pageId)
      setColumnCreationPageIds((current) => toggleKey(current, pageId, true))

      // A resposta HTTP e o eco carregam a mesma coluna completa. Ambos usam
      // merge idempotente, então não importa qual chega primeiro e nenhuma
      // linha ganha um value artificial para fazer o header aparecer.
      void (async () => {
        try {
          const created = await pageWriteService.createColumn(
            pageId,
            i18n('pages.app.cubs-database.nova-coluna'),
            type,
            config,
          )
          if (!mountedRef.current || currentPageIdRef.current !== pageId) return
          updateDatabase((current) =>
            current
              ? applyLocalColumnCreated(
                  current,
                  created,
                  i18n('pages.app.cubs-database.coluna-titulo'),
                )
              : current,
          )
        } catch (error) {
          if (mountedRef.current && currentPageIdRef.current === pageId) handleWriteError(error)
        } finally {
          columnCreationsInFlightRef.current.delete(pageId)
          if (mountedRef.current) setColumnCreationPageIds((current) => toggleKey(current, pageId, false))
        }
      })()
    }, [handleWriteError, pageId, updateDatabase]),
    // `.mutate` tem identidade estável (React Query garante), então serve
    // direto de handler sem `useCallback` — e mantém o memo da célula intacto.
    onFormulaSaved: (column: ApiPageColumn) => {
      updateDatabase(current => {
        if(!current)return current
        if(clockRef.current[`structure:column-deleted:${column.id}`])return current
        const existing=current.headerCols.find(item=>item.id===column.id)
        if(existing?.formula?.revision!==undefined&&existing.formula.revision>=(column.data?.formula?.revision??0))return current
        const parsed=parseHeaderCols([column],i18n('pages.app.cubs-database.coluna-titulo')).find(item=>item.id===column.id)
        if(!parsed)return current
        return {...current,headerCols:current.headerCols.some(item=>item.id===column.id)?current.headerCols.map(item=>item.id===column.id?parsed:item):[...current.headerCols,parsed]}
      })
      paginationBridge?.current?.onResync()
    },
    onConfiguredColumnSave: async (type: ColumnDataType, config: ColumnConfigPatch, columnId?: string) => {
      if (!pageId) throw new Error('Página indisponível')
      const saved = columnId
        ? await pageWriteService.changeColumnType(pageId, columnId, type, config)
        : await pageWriteService.createColumn(pageId, i18n('pages.app.cubs-database.nova-coluna'), type, config)
      if (!mountedRef.current || currentPageIdRef.current !== pageId) return
      updateDatabase(current => {
        if (!current || clockRef.current[`structure:column-deleted:${saved.id}`]) return current
        const parsed = parseHeaderCols([saved], i18n('pages.app.cubs-database.coluna-titulo')).find(column => column.id === saved.id)
        if (!parsed) return current
        return {...current, headerCols: current.headerCols.some(column => column.id === saved.id)
          ? current.headerCols.map(column => column.id === saved.id ? parsed : column) : [...current.headerCols, parsed]}
      })
      paginationBridge?.current?.onResync()
    },
    onCellChange: cellMutation.mutate,
    onDeleteRow: rowDeleteMutation.mutate,
    onDeleteRows: deleteSelectedRows,
    onDeleteAllRows: deleteAllGridRows,
    onColumnDelete: columnDeleteMutation.mutate,
    onCellEditConflict: handleCellEditConflict,
    onColumnOptionsChange: useCallback(
      (columnId: string, options: ColumnOption[]) => {
        if (!pageId) return
        // Otimista: o editor de options do menu lê `column.options`, então o
        // read-modify-write dele precisa ver a mudança na hora (senão a próxima
        // edição parte de estado velho). O eco confirma; erro → reload desfaz.
        pendingColumnOptionsRef.current.set(columnId, options)
        updateDatabase((current) =>
          current ? applyLocalColumnOptions(current, columnId, options) : current,
        )
        const settle = () => {
          if (pendingColumnOptionsRef.current.get(columnId) !== options) return false
          pendingColumnOptionsRef.current.delete(columnId)
          return mountedRef.current && currentPageIdRef.current === pageId
        }
        void pageWriteService.saveColumnOptions(pageId, columnId, options).then((saved) => {
          if (!settle()) return
          const confirmed = parseHeaderCols([saved], '').find((column) => column.id === columnId)?.options
          if (confirmed) {
            clockRef.current = { ...clockRef.current }
            updateDatabase((current) => current ? applyLocalColumnOptions(current, columnId, confirmed) : current)
          }
        }, (error) => { if (settle()) handleWriteError(error) })
      },
      [pageId, handleWriteError, updateDatabase],
    ),
    onColumnRename: useCallback(
      (columnId: string, name: string) => {
        // Defesa de fronteira: a coluna mestra usa o handler por-view abaixo
        // e nunca pode escapar para a rota de uma `page_columns` inexistente.
        if (!pageId || columnId === TITLE_COLUMN_ID) return
        // Otimista, como a célula: o header mostra o nome novo sem esperar a
        // volta da rede. O eco confirma logo atrás; se a escrita falhar, o
        // reload do `handleWriteError` desfaz o otimismo.
        updateDatabase((current) =>
          current ? applyLocalColumnRename(current, columnId, name) : current,
        )
        pageWriteService.renameColumn(pageId, columnId, name).catch(handleWriteError)
      },
      [pageId, handleWriteError, updateDatabase],
    ),
    onPageTitleColumnChange: useCallback(
      (viewId: string, column: PageTitleColumn) => {
        // A coluna mestra não existe em `page_columns`: nome e máscara são
        // a prévia daquela view e entram no snapshot da própria página.
        saveViewPatch(viewId, { title: column })
      },
      [saveViewPatch],
    ),
    onColumnTypeChange: useCallback(
      (columnId: string, type: ColumnDataType, config?: ColumnConfigPatch) => {
        if (!pageId || columnId === TITLE_COLUMN_ID) return
        // Otimista: header/editores passam ao novo tipo na hora. Não-destrutivo
        // no backend (config e valores do tipo antigo ficam preservados).
        updateDatabase((current) =>
          current ? applyLocalColumnConfig(applyLocalColumnType(current, columnId, type), columnId, config ?? {}) : current,
        )
        pageWriteService.changeColumnType(pageId, columnId, type, config).catch(handleWriteError)
      },
      [pageId, handleWriteError, updateDatabase],
    ),
    onColumnConfigChange: useCallback(
      (columnId: string, patch: ColumnConfigPatch) => {
        if (!pageId || columnId === TITLE_COLUMN_ID) return
        updateDatabase((current) =>
          current ? applyLocalColumnConfig(current, columnId, patch) : current,
        )
        pageWriteService.saveColumnConfig(pageId, columnId, patch).catch(handleWriteError)
      },
      [pageId, handleWriteError, updateDatabase],
    ),
    onFlowConfigChange: useCallback(
      async (columnId: string, flow: FlowDefinition) => {
        if (!pageId || columnId === TITLE_COLUMN_ID) throw new Error('Coluna Flow inválida')
        try {
          const saved = await flowService.save(pageId, columnId, flow)
          updateDatabase((current) => current ? {
            ...current,
            headerCols: current.headerCols.map((column) =>
              column.id === columnId ? { ...column, flow: saved } : column,
            ),
          } : current)
          return saved
        } catch (error) {
          handleWriteError(error)
          throw error
        }
      },
      [pageId, handleWriteError, updateDatabase],
    ),
    onFlowLoadMacros: useCallback(
      (input: { columnId: string; rowId?: string }) => {
        if (!pageId) return Promise.resolve([])
        return flowService.macros(pageId, input.columnId, input.rowId)
      },
      [pageId],
    ),
    onFlowExecute: useCallback(
      async (input: { columnId: string; rowId: string }) => {
        const source = databaseRef.current
        const row = source?.rows.find((entry) => entry.id === input.rowId)
        const flow = source?.headerCols.find((entry) => entry.id === input.columnId)?.flow
        const preview = row && source ? flowLocalChanges(flow, row, source.headerCols) : []
        const local = beginLocalMutation(preview)
        try {
          const result = await flowService.execute(input.rowId, input.columnId)
          if (result.status === 'failed') {
            local.rollback()
            return result
          }

          const updatedValues = result.updatedValues ?? []
          const confirmed = new Set(updatedValues.map((entry) => entry.columnId))
          local.commit([
            ...preview.filter((change) => !confirmed.has(change.columnId))
              .map((change) => ({ ...change, value: change.previousValue })),
            ...updatedValues.map((entry) => ({ ...entry, rowId: input.rowId, previousValue: row?.cells[entry.columnId]?.value })),
            { rowId: input.rowId, columnId: input.columnId, value: result, previousValue: row?.cells[input.columnId]?.value },
          ])
          if (result.effects.alertsCreated) void queryClient.invalidateQueries({ queryKey: notificationQueryRoot })
          return result
        } catch (error) { local.rollback(); handleWriteError(error); throw error }
      },
      [beginLocalMutation, handleWriteError, queryClient],
    ),
    onRowOrderChange: useCallback(
      (viewId: string, orderedRows: string[]) => {
        saveViewPatch(viewId, { orderedRows })
      },
      [saveViewPatch],
    ),
    onRowMove: useCallback(async (viewId: string, input: DatabaseRowMove) => {
      if (!pageId) return
      const local = beginLocalMutation([], input)
      try {
        const targetId = viewId === FALLBACK_VIEW_ID
          ? await enqueueViewWrite(async () => await materializeFallbackView() ?? materializedFallbackRef.current.viewId)
          : viewId
        if (!targetId) throw new Error('View ausente')
        const result = await pageWriteService.moveRow(pageId, targetId, { ...input, expectedOrderRevision: paginationBridge?.current?.orderRevision ?? 0 })
        local.commit(undefined, result.orderRevision)
      } catch (error) { local.rollback(); handleWriteError(error); throw error }
    }, [pageId, paginationBridge, handleWriteError, beginLocalMutation, enqueueViewWrite, materializeFallbackView]),
    onColumnOrderChange: useCallback(
      (viewId: string, orderedHeaderCols: string[]) => {
        saveViewPatch(viewId, { orderedHeaderCols })
      },
      [saveViewPatch],
    ),
    onColumnWidthChange: useCallback(
      (viewId: string, columnWidths: Record<string, number>) => {
        saveViewPatch(viewId, { columnWidths })
      },
      [saveViewPatch],
    ),
    onCalendarConfigChange: useCallback(
      (viewId: string, patch: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarPropertyIds'>) => {
        saveViewPatch(viewId, patch)
      },
      [saveViewPatch],
    ),
    onGridConfigChange: useCallback(
      (viewId: string, patch: Pick<DataViewType, 'tileSize' | 'gridPropertyIds' | 'gridShowPropertyLabels'>) => { void saveViewPatch(viewId, patch) },
      [saveViewPatch],
    ),
    onCreatePageButtonLabelChange: useCallback(
      (viewId: string, createPageButtonLabel: string) => { void saveViewPatch(viewId, { createPageButtonLabel }) },
      [saveViewPatch],
    ),
    onDefaultPageTemplateChange: useCallback(
      (viewId: string, defaultPageTemplateId: string | null) => saveViewPatch(viewId, { defaultPageTemplateId }),
      [saveViewPatch],
    ),
    onFormConfigChange: useCallback(
      (viewId: string, form: FormViewConfig) => {
        saveViewPatch(viewId, { form })
      },
      [saveViewPatch],
    ),
    onHeatmapConfigChange: useCallback(
      (viewId: string, heatmap: HeatmapConfig) => { void saveViewPatch(viewId, { heatmap }) },
      [saveViewPatch],
    ),
    onFormSubmit: useCallback(
      async (viewId: string, input: FormSubmissionInput) => {
        if (!pageId) throw new Error('Página não disponível')
        const result = await formService.submitPreview(
          pageId,
          viewId,
          input.clientRequestId,
          input.fields,
        )
        reload()
        return result
      },
      [pageId, reload],
    ),
    onColumnWidthPreview: useCallback(
      (viewId: string, columnId: string, width: number) => {
        pageRealtimeChannelRef.current?.previewColumnResize({ viewId, columnId, width })
      },
      [],
    ),
    onViewKindChange: useCallback(
      (viewId: string, view: DataViewKind) => {
        // Troca somente a projeção da view: o dataset atual permanece montado
        // e a confirmação autoritativa chega pelo `view-updated` habitual.
        if (view === 'form') {
          const current = settingsRef.current[viewId]
          const flowColumnIds = new Set(
            (databaseRef.current?.headerCols ?? [])
              .filter((column) => column.type === 'flow')
              .map((column) => column.id),
          )
          const form = current?.form && flowColumnIds.has(current.form.flowColumnId)
            ? current.form
            : createDefaultFormViewConfig(databaseRef.current?.headerCols ?? [])
          if (!form) return
          saveViewPatch(viewId, { view, form })
          return
        }
        if (view === 'heatmap') {
          const heatmap = createDefaultHeatmapConfig(databaseRef.current?.headerCols ?? [])
          if (!heatmap) return
          saveViewPatch(viewId, { view, heatmap })
          return
        }
        saveViewPatch(viewId, { view })
      },
      [saveViewPatch],
    ),
    onAddView: addView,
    onRenameView: useCallback((viewId: string, name: string) => saveViewPatch(viewId, { name }), [saveViewPatch]),
    onDuplicateView: duplicateView,
    onDeleteView: deleteView,
    onViewOrderChange: useCallback((viewIds: string[]) => {
      if (!pageId || viewIds.length !== Object.keys(settingsRef.current).length) return
      const entries: Array<[string, DataViewType]> = []
      viewIds.forEach((viewId, order) => {
        const view = settingsRef.current[viewId]
        if (view) entries.push([viewId, { ...view, order }])
      })
      if (entries.length !== viewIds.length) return
      const settings = Object.fromEntries(entries)
      settingsRef.current = settings
      updateDatabase((current) => (current ? { ...current, settings } : current))
      void enqueueViewWrite(() => pageWriteService.reorderViews(pageId, viewIds)).catch(handleWriteError)
    }, [enqueueViewWrite, handleWriteError, pageId, updateDatabase]),
    onViewViewersChange: useCallback((viewId: string, userIds: string[]) => {
      const current = settingsRef.current[viewId]
      if (!pageId || !current) return
      const { viewers: _previous, ...rest } = current
      const settings = { ...settingsRef.current, [viewId]: userIds.length ? { ...rest, viewers: { userIds } } : rest }
      settingsRef.current = settings
      updateDatabase((database) => (database ? { ...database, settings } : database))
      // O servidor publica `view-updated` para os demais; aqui basta confirmar.
      void enqueueViewWrite(() => columnLockService.saveViewers(pageId, viewId, userIds)).catch(handleWriteError)
    }, [enqueueViewWrite, handleWriteError, pageId, updateDatabase]),
    onViewFiltersChange: useCallback(
      (viewId: string, filters: ViewFiltersV2) => saveViewFilters(viewId, filters),
      [saveViewFilters],
    ),
  }

  return {
    replaceLoadedRows,
    /** Releitura coalescida dos metadados (tipo/filtros/colunas), sem skeleton. */
    reloadMetadata: reload,
    database,
    loading,
    failed,
    deletingRows: rowBatchDeleteMutation.isPending,
    addingColumn: Boolean(pageId && columnCreationPageIds.has(pageId)),
    cellErrors,
    columnWidthPreviews,
    realtimeOptions: {
      onEvent: handleRealtimeEvent,
      onPageUpdated: handlePageUpdated,
      onStructureChanged: handleStructureChanged,
      onColumnResize: handleRemoteColumnResize,
      onResync: () => { reload(); paginationBridge?.current?.onResync() },
      onProjectionInvalidated: () => {
        if (paginationBridge?.current) paginationBridge.current.onResync()
        else reload()
      },
      onRowOrder: handleRowOrder,
      onAccessDenied: () => { paginationBridge?.current?.onAccessDenied(); updateDatabase(() => null); setFailed(true); setLoading(false) },
      onChannelChange: handleRealtimeChannelChange,
    },
    handlers,
  }
}
