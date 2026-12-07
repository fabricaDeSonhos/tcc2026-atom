import { TimelineView } from './components/TimelineView'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DatabaseMentionColumnsProvider } from './mentions'
import { Icon } from '@iconify/react'
import { cn, useMediaQuery, type ContextMenuItem } from 'cubs-components'

import {
  DatabaseViewToolbar,
  type DatabaseViewToolbarLabels,
} from './components/DatabaseViewToolbar'
import type { DatabaseViewToolbarSyncStatus } from './components/DatabaseViewSyncStatus'
import { ViewTabsBar, type ViewTabsBarProps } from './components/ViewTabsBar'
import { MobileViewSelect } from './components/MobileViewSelect'
import { TableView } from './components/TableView'
import { CellPresenceContext, type DatabaseCellPresence } from './cellPresence'
import { GridView, type GridViewLabels } from './components/GridView'
import type { ConfirmRowsTrash } from './components/BatchTrashButton'
import type { GridTrashAllRequest } from './pageViewQueryContract'
import { CalendarView } from './components/CalendarView'
import { BoardView } from './components/BoardView'
import { GraphView } from './components/GraphView'
import { FormView, type FormViewLabels } from './components/FormView'
import { HeatmapView } from './components/HeatmapView'
import { DEFAULT_VIEW_MOCK_SETTINGS, type ViewMockSettings } from './viewSettings'
import type { TableRowLabels } from './components/TableRow'
import type {
  CalendarPinInput,
  BoardCreateInput,
  BoardMoveInput,
  BoardViewConfig,
  CellChange,
  CellEditConflict,
  ColumnConfigPatch,
  ColumnDataType,
  ColumnLockEditor,
  ColumnLockMap,
  ColumnOption,
  FlowDefinition,
  FlowExecutionResult,
  FlowMacroOption,
  FlowMacroSectionsBuilder,
  FormSubmissionInput,
  FormViewConfig,
  DataViewKind,
  DataViewSettings,
  DataViewType,
  HeaderCol,
  PageTitleColumn,
  RelationTarget,
  RowData,
  ViewFiltersV2,
} from './types'
import { reorderByIds } from './utils'
import { DATA_VIEW_KINDS, VIEW_KIND_ICON } from './viewKinds'
import {MODAL_CREATE_VIEW_TYPES, type DatabaseCreateRequest, type DatabaseEditRequest} from './creation'
import { viewFiltersSemanticSignature } from './viewFilterUrl'
import { applyViewFilters, emptyViewFilters, parseViewFilters } from './viewFilters'
import type { DatabasePagination, DatabaseRowMove } from './pagination'
import type { AccessFocusRequest, AccessSettingsTab } from './components/ColumnLockSettings'
import { orderedViewIds } from './components/viewOrder'
import { mainViewOrder, mergeVisibleViewOrder, visibleViewSettings } from './viewVisibility'

function useSemanticValue<T>(value: T, signature: string): T {
  const stableRef = useRef({ signature, value })
  if (stableRef.current.signature !== signature) {
    stableRef.current = { signature, value }
  }
  return stableRef.current.value
}

const FALLBACK_VIEW: DataViewType = {
  view: 'table',
  name: '',
  urlKey: { key: 'view', aliases: [] },
  filters: emptyViewFilters(),
  orderedHeaderCols: [],
}

const DEFAULT_TOOLBAR_LABELS: DatabaseViewToolbarLabels = {
  newPage: 'Criar',
  viewType: 'Tipo de visualização',
  viewTypes: {
    table: 'Tabela',
    grid: 'Grade',
    board: 'Quadros',
    calendar: 'Calendário',
    timeline: 'Cronograma',
    graph: 'Grafos',
    form: 'Formulário',
    heatmap: 'Mapa de calor',
    dashboard: 'Dashboard',
  },
  presets: 'Configurações da view',
  closePresets: 'Fechar configurações da view',
  groupBy: 'Agrupar por',
  filters: 'Filtros',
  searchColumns: 'Buscar coluna',
  noColumns: 'Nenhuma coluna encontrada',
  dragGroup: 'Alterar prioridade',
  selectGroup: 'Selecionar coluna',
  priority: 'Prioridade',
  clearGroups: 'Limpar agrupamento',
  where: 'Onde',
  column: 'Coluna',
  condition: 'Condição',
  value: 'Valor',
  valueFrom: 'Valor inicial',
  valueTo: 'Valor final',
  addFilter: 'Adicionar filtro',
  removeFilter: 'Remover filtro',
  clearFilters: 'Limpar filtros',
  true: 'Sim',
  false: 'Não',
  dateProperty: 'Propriedade de data',
  colorProperty: 'Propriedade de cor',
  defaultColor: 'Automática (primeira seleção)',
  visibleProperties: 'Propriedades visíveis',
  dragProperty: 'Reordenar propriedade',
  selectProperty: 'Mostrar propriedade',
  hideAllProperties: 'Ocultar todas',
  showPropertyLabels: 'Mostrar nomes das propriedades',
  columnLocks: 'Bloqueio de colunas',
  columnLocksDescription: 'Aplica-se a todas as views desta database.',
  columnLockSearch: 'Buscar pessoa',
  columnLockEmpty: 'Nenhum editor disponível',
  columnLockAllowed: 'Pode editar',
  columnLocked: 'Coluna bloqueada',
  accessTabs: 'Acesso',
  columnLockTab: 'Bloquear edição',
  viewersTab: 'Quem pode ver?',
  viewersDescription: 'Escolha quem vê cada visualização na listagem. Quem não estiver na lista não verá a aba.',
  viewersSearch: 'Buscar pessoa',
  viewersEmpty: 'Nenhuma pessoa disponível',
  viewersAllowed: 'Pode ver',
  viewRestricted: 'Visualização restrita',
  mainView: 'Visualização principal',
  conditions: {
    equals: 'Igual a',
    contains: 'Contém',
    greaterThan: 'Maior que',
    lessThan: 'Menor que',
    between: 'Entre',
    isNotEmpty: 'Não vazio',
  },
}

export interface CubsDatabaseProps {
  onBoardConfigChange?: (viewId: string, patch: BoardViewConfig) => void
  onBoardMove?: (viewId: string, input: BoardMoveInput) => Promise<void>
  onBoardCreateRow?: (input: BoardCreateInput) => Promise<RowData | undefined>
  /** Views salvas — chave é o ULID da view; cada uma vira uma tab da topbar. */
  settings: DataViewSettings
  /** Colunas na ordem natural de display (esq→dir); a view pode reordenar. */
  headerCols: HeaderCol[]
  rows: RowData[]
  pagination?: DatabasePagination
  onRowMove?: (viewId: string, move: DatabaseRowMove) => void | Promise<void>
  /**
   * Células em atenção (chave `cellErrorKey(rowId, columnId)`): falha de
   * escrita ou edição interrompida pelo receiver. A tabela só desenha a marca.
   */
  cellErrors?: Set<string>
  /** Modo controlado da view ativa; sem isso o componente controla sozinho. */
  activeViewId?: string
  onViewChange?: (viewId: string) => void
  onCreatePageButtonLabelChange?: (viewId: string, label: string) => void
  /** Título conhecido pelo host, inclusive quando o modelo está fora das rows carregadas. */
  defaultPageTemplateTitle?: string
  onDefaultPageTemplateChange?: (viewId: string, rowId: string | null) => Promise<boolean>
  /** Cria uma nova view do tipo escolhido no botão ao lado das tabs. */
  onAddView?: (kind: DataViewKind) => void | Promise<void>
  addViewLabel?: string
  /** Troca a projeção da view atual sem alterar sua identidade ou seus dados. */
  onViewKindChange?: (viewId: string, view: DataViewKind) => void
  /** Itens do ContextMenu das tabs (botão direito; app host injeta i18n). */
  viewMenuItems?: (viewId: string, actions: { startRename: () => void }) => ContextMenuItem[]
  onRenameView?: ViewTabsBarProps['onRenameView']
  onDuplicateView?: (viewId: string) => boolean | void | Promise<boolean | void>
  onDeleteView?: (viewId: string) => boolean | void | Promise<boolean | void>
  /** Reordena as tabs e envia a lista completa de ids para persistência. */
  onViewOrderChange?: (viewIds: string[]) => void
  /** Clique no botão "Abrir ›" de uma linha — recebe a row crua. */
  onOpenRow?: (row: RowData) => void
  /** Identidade/título da página aberta, usada como nó central do grafo. */
  pageId?: string
  pageTitle?: string
  /** Carrega filhos de um nó somente após foco ou ativação explícita. */
  onLoadGraphChildren?: (pageId: string) => Promise<RowData[]>
  onLoadGraphColumns?: (parentId: string) => Promise<HeaderCol[]>
  /**
   * Uma célula foi editada e confirmada. A PRESENÇA desta prop é o que liga o
   * modo editável (despacho pelo cellMap de `components/cells`); sem ela a
   * tabela é read-only, como sempre foi. O payload (`CellChange`) já tem o
   * formato do futuro evento `cell-updated` do realtime — o transporte (PUT +
   * broadcast) é responsabilidade do app host.
   */
  onCellChange?: (change: CellChange) => void
  onLoadRelationOptions?: (databaseId: string, input: { search?: string; cursor?: string; limit?: number }) => Promise<{ items: Array<{ id: string; title: string | null }>; nextCursor: string | null }>
  /**
   * O receiver atualizou uma célula que estava em edição. Nesse ponto o
   * rascunho já foi cancelado e o valor externo já está visível.
   */
  onCellEditConflict?: (conflict: CellEditConflict) => void
  cellPresence?: DatabaseCellPresence
  /**
   * As options de uma coluna select foram reordenadas (drag no editor). Chega
   * o array COMPLETO na nova ordem — read-modify-write, como o snapshot das
   * views: persistir é reescrever o `options` inteiro da coluna.
   */
  onColumnOptionsChange?: (columnId: string, options: ColumnOption[]) => void
  /**
   * As LINHAS foram reordenadas por drag. Chega o id da VIEW ativa + o array
   * COMPLETO de ids de página na nova ordem — é o `orderedRows` pronto para
   * o patch atômico daquela view em `page.data`. A presença da prop é o que
   * habilita o drag de linha.
   */
  onRowOrderChange?: (viewId: string, orderedRows: string[]) => void
  /**
   * As COLUNAS foram reordenadas por drag no header. Mesmo contrato: id da
   * view + `orderedHeaderCols` completo (INCLUINDO a coluna sintética do
   * título), pronto para o snapshot.
   */
  onColumnOrderChange?: (viewId: string, orderedHeaderCols: string[]) => void
  /**
   * A seleção de linhas mudou — `selectedPagesIds` completo.
   */
  onSelectionChange?: (selectedPagesIds: string[]) => void
  selectionAction?: { label: string; onSelect: () => void }
  /** Envia uma página/linha para a lixeira. */
  onDeleteRow?: (rowId: string) => void
  /** Envia as páginas selecionadas para a lixeira após confirmação no header. */
  onDeleteRows?: (rowIds: string[]) => void
  /** Confirmação do envio da seleção para a lixeira (no app, uma modal Sim/Não). */
  onConfirmRowsTrash?: ConfirmRowsTrash
  onDeleteAllRows?: (viewId: string, selection: GridTrashAllRequest) => Promise<boolean>
  deletingRows?: boolean
  /**
   * Renomear coluna pelo menu do header (botão direito). Payload já no
   * formato do futuro `column-renamed` do realtime. A presença da prop é o
   * que habilita o menu.
   */
  onColumnRename?: (columnId: string, name: string) => void
  /**
   * Nome/máscara da coluna mestra `pages.title` naquela view. Diferente das
   * colunas EAV, essa apresentação pertence ao snapshot em `page.data`.
   */
  onPageTitleColumnChange?: (viewId: string, column: PageTitleColumn) => void
  /**
   * Trocar o TIPO da coluna (menu). Não-destrutivo no backend: o config e os
   * valores existentes ficam preservados.
   */
  onColumnTypeChange?: (columnId: string, type: ColumnDataType) => void
  /**
   * Config da coluna (formato/moeda de numeric, máscara de text) pelo menu.
   * `null` numa chave a LIMPA; ausente preserva (o backend mescla).
   */
  onColumnConfigChange?: (columnId: string, patch: ColumnConfigPatch) => void
  onFlowConfigChange?: (columnId: string, flow: FlowDefinition) => Promise<FlowDefinition | void> | FlowDefinition | void
  onFlowLoadMacros?: (input: { columnId: string; rowId?: string }) => Promise<FlowMacroOption[]>
  buildFlowMacroSections?: FlowMacroSectionsBuilder
  onFlowExecute?: (input: { columnId: string; rowId: string }) => Promise<FlowExecutionResult>
  /** Envia uma coluna real para a lixeira. */
  onColumnDelete?: (columnId: string) => void
  /**
   * Uma coluna foi redimensionada (alça na borda direita do header). Chega o
   * id da view + o mapa COMPLETO de larguras — o `columnWidths` pronto para o
   * snapshot. A presença da prop é o que habilita o resize.
   */
  onColumnWidthChange?: (viewId: string, columnWidths: Record<string, number>) => void
  /** Frame efêmero do drag para sincronização visual em realtime. */
  onColumnWidthPreview?: (viewId: string, columnId: string, width: number) => void
  /** Overrides efêmeros recebidos, agrupados por view e coluna. */
  columnWidthPreviews?: Record<string, Record<string, number>>
  /**
   * Documento soberano decodificado da URL para a view ativa. Ausente usa o
   * snapshot salvo; presente não altera o snapshot sozinho — o app host
   * decide a confirmação.
   */
  filtersOverride?: ViewFiltersV2
  /** Persiste atomicamente filtros + agrupamentos + passthrough canônicos. */
  onViewFiltersChange?: (viewId: string, filters: ViewFiltersV2) => void
  /** Persiste somente a configuração específica da view Calendar. */
  onCalendarConfigChange?: (viewId: string, patch: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarPropertyIds' | 'calendarShowPropertyLabels'>) => void
  /** Persiste tamanho e propriedades visíveis no snapshot da view Grade. */
  onGridConfigChange?: (viewId: string, patch: Pick<DataViewType, 'tileSize' | 'gridPropertyIds' | 'gridShowPropertyLabels'>) => void
  /** Persiste a configuração específica da view Form no snapshot. */
  onFormConfigChange?: (viewId: string, form: FormViewConfig) => void
  formHeaderAction?: React.ReactNode
  formEntry?: {
    templatePageId?: string | null
    defaultValues?: Record<string, unknown>
    pending?: boolean
    relationTargets?: Record<string, RelationTarget>
    templateUnavailable?: string
    onLeavePreview?: () => void
  }
  onHeatmapConfigChange?: (viewId: string, heatmap: NonNullable<DataViewType['heatmap']>) => void
  dashboardContent?: (headerTarget: HTMLDivElement | null) => React.ReactNode
  /** Envio condensado; a lib monta campos e o host decide o transporte. */
  onFormSubmit?: (viewId: string, input: FormSubmissionInput) => Promise<unknown>
  formLabels?: Partial<FormViewLabels>
  /** Agenda é injetada pelo host; a lib não conhece API, usuário ou workspace. */
  pinnedCalendarPageIds?: ReadonlySet<string>
  calendarPendingPageId?: string | null
  onCalendarPin?: (input: CalendarPinInput) => void | boolean | Promise<boolean>
  onCalendarUnpin?: (pageId: string) => void | boolean | Promise<boolean>
  onCalendarRequestPin?: (input: CalendarPinInput) => void
  /** Bloqueio global da coluna; a lib só projeta a decisão fornecida pelo host. */
  columnLocks?: ColumnLockMap
  columnLockEditors?: ColumnLockEditor[]
  lockedColumnKeys?: ReadonlySet<string>
  canManageColumnLocks?: boolean
  currentUserId?: string
  onColumnLockChange?: (columnKey: string, userIds: string[]) => void
  /**
   * "Quem pode ver?" por view (lista, não bloqueia dados). A allowlist mora no
   * snapshot (`view.viewers`); `viewViewers` são as pessoas elegíveis.
   */
  viewViewers?: ColumnLockEditor[]
  onViewViewersChange?: (viewId: string, userIds: string[]) => void
  /** Relógio/estado de persistência e refresh remoto da view ativa. */
  filterSyncStatus?: DatabaseViewToolbarSyncStatus
  /** Traduções dos controles de filtro/agrupamento; a lib não acessa i18n. */
  toolbarLabels?: Partial<Omit<DatabaseViewToolbarLabels, 'conditions' | 'viewTypes'>> & {
    conditions?: Partial<DatabaseViewToolbarLabels['conditions']>
    viewTypes?: Partial<DatabaseViewToolbarLabels['viewTypes']>
  }
  /** Clique no controle guiado para adicionar uma linha (UI nesta etapa). */
  onAddRow?: (templatePageId?: string) => void
  onRequestCreateRow?: (request: DatabaseCreateRequest) => void
  /** Shared page modal for editing a row. */
  onRequestEditRow?: (request: DatabaseEditRequest) => void
  onCalendarEditRow?: (row: RowData, dateColumnId?: string, viewId?: string) => void
  /** Clique no controle guiado para adicionar uma coluna (UI nesta etapa). */
  onAddColumn?: (type: ColumnDataType) => void
  addingColumn?: boolean
  /** Fetch inicial em andamento → skeleton. */
  loading?: boolean
  emptyLabel?: string
  /** Texto das views ainda não implementadas. */
  placeholderLabel?: string
  /** Labels de acessibilidade/texto dos controles da linha. */
  labels?: TableRowLabels & GridViewLabels
  className?: string
}

/**
 * Visualização da base simulada (PageTree): topbar de views (tabs + context
 * menu no botão direito) e a view ativa — sem chrome em volta, só a view.
 * Table é editável; Grid e Graph são projeções de leitura para explorar as
 * mesmas páginas. Os demais modos seguem identificados pelo placeholder.
 */
export function CubsDatabase({
  // Defaults defensivos: consumidor JS (sem TS) pode omitir na prática.
  settings = {},
  headerCols = [],
  rows = [],
  pagination,
  onRowMove,
  cellErrors,
  activeViewId,
  onViewChange,
  onCreatePageButtonLabelChange,
  defaultPageTemplateTitle,
  onDefaultPageTemplateChange,
  onAddView,
  addViewLabel,
  onViewKindChange,
  viewMenuItems,
  onRenameView,
  onDuplicateView,
  onDeleteView,
  onViewOrderChange,
  onOpenRow,
  pageId,
  pageTitle,
  onLoadGraphChildren,
  onLoadGraphColumns,
  onCellChange,
  onLoadRelationOptions,
  onCellEditConflict,
  cellPresence,
  onColumnOptionsChange,
  onAddRow,
  onRequestCreateRow,
  onRequestEditRow,
  onCalendarEditRow,
  onAddColumn,
  addingColumn,
  onRowOrderChange,
  onColumnOrderChange,
  onSelectionChange,
  onDeleteRow,
  onDeleteRows,
  onDeleteAllRows,
  onConfirmRowsTrash,
  deletingRows,
  onColumnRename,
  onPageTitleColumnChange,
  onColumnTypeChange,
  onColumnConfigChange,
  onFlowConfigChange,
  onFlowLoadMacros,
  buildFlowMacroSections,
  onFlowExecute,
  onColumnDelete,
  onColumnWidthChange,
  onColumnWidthPreview,
  columnWidthPreviews,
  filtersOverride,
  onViewFiltersChange,
  onCalendarConfigChange,
  onGridConfigChange,
  onFormConfigChange,
  formHeaderAction,
  formEntry,
  onHeatmapConfigChange,
  dashboardContent,
  onFormSubmit,
  formLabels,
  pinnedCalendarPageIds,
  calendarPendingPageId,
  onCalendarPin,
  onCalendarUnpin,
  onCalendarRequestPin,
  columnLocks,
  columnLockEditors,
  lockedColumnKeys,
  onBoardConfigChange,
  onBoardMove,
  onBoardCreateRow,
  canManageColumnLocks,
  currentUserId,
  onColumnLockChange,
  viewViewers,
  onViewViewersChange,
  filterSyncStatus,
  toolbarLabels,
  selectionAction,
  loading,
  emptyLabel,
  placeholderLabel = 'Em breve.',
  labels,
  className,
}: CubsDatabaseProps) {
  // "Quem pode ver?" é listagem: quem não está na allowlist não recebe a tab.
  const listedSettings = useMemo(() => visibleViewSettings(settings, currentUserId), [currentUserId, settings])
  const [internalViewId, setInternalViewId] = useState(() => Object.keys(listedSettings)[0] ?? '')
  const [mockSettingsByView, setMockSettingsByView] = useState<Record<string, ViewMockSettings>>({})
  const [formHeaderPortalTarget, setFormHeaderPortalTarget] = useState<HTMLDivElement | null>(null)
  const [dashboardHeaderPortalTarget, setDashboardHeaderPortalTarget] = useState<HTMLDivElement | null>(null)
  // A primeira personalização de uma página sem snapshot troca a sentinela
  // fallback por um ULID real. Se a view interna deixou de existir, acompanha
  // a primeira view salva em vez de cair num painel vazio até outro clique.
  const requestedViewId = activeViewId ?? internalViewId
  const currentViewId = listedSettings[requestedViewId] ? requestedViewId : Object.keys(listedSettings)[0] ?? ''
  const currentView = listedSettings[currentViewId] ?? FALLBACK_VIEW
  const [accessRequest, setAccessRequest] = useState<AccessFocusRequest>()
  const requestAccess = useCallback((tab: AccessSettingsTab, key: string) => {
    setAccessRequest((previous) => ({ tab, key, nonce: (previous?.nonce ?? 0) + 1 }))
  }, [])
  const canManageAccess = Boolean(canManageColumnLocks && currentUserId)
  const requestViewers = canManageAccess && onViewViewersChange
    ? (viewId: string) => requestAccess('viewers', viewId)
    : undefined
  const requestColumnLock = canManageAccess && onColumnLockChange
    ? (columnKey: string) => requestAccess('lock', columnKey)
    : undefined
  // Views ocultas mantêm sua posição; "principal" é a primeira da ordem.
  const listedViewOrderChange = onViewOrderChange
    ? (viewIds: string[]) => onViewOrderChange(mergeVisibleViewOrder(settings, viewIds))
    : undefined
  const mainViewId = orderedViewIds(listedSettings)[0]
  const setMainView = onViewOrderChange && Object.keys(settings).length > 1
    ? (viewId: string) => { if (viewId !== mainViewId) onViewOrderChange(mainViewOrder(settings, viewId)) }
    : undefined
  const mobile = useMediaQuery('(width < 48rem)')
  const viewKind = currentView.view
  const templateSupported = viewKind === 'table' || viewKind === 'grid'
  const defaultPageTemplateId = templateSupported ? currentView.defaultPageTemplateId ?? undefined : undefined
  const templateRow = defaultPageTemplateId && defaultPageTemplateTitle === undefined
    ? rows.find((row) => row.id === defaultPageTemplateId) : undefined
  const titleColumn = templateRow ? headerCols.find((column) => column.key === 'title') : undefined
  const rowTemplateTitle = templateRow?.cells[titleColumn?.id ?? 'page_title']?.value
  const templateTitle = defaultPageTemplateTitle ?? (templateRow
    ? (typeof rowTemplateTitle === 'string' && rowTemplateTitle.trim() ? rowTemplateTitle : 'Sem Título')
    : undefined)
  const viewScope = JSON.stringify([pageId, currentViewId, viewKind])
  const [templateSelection, setTemplateSelection] = useState<{scope: string; rowId: string} | null>(null)
  const [pendingTemplateWrites, setPendingTemplateWrites] = useState<ReadonlySet<string>>(() => new Set())
  const templateWritePending = pendingTemplateWrites.has(viewScope)
  useEffect(() => {
    setTemplateSelection(previous => previous?.scope === viewScope ? previous : null)
  }, [viewScope])
  const reportTemplateCandidate = useCallback((rowId: string | null) => {
    setTemplateSelection(rowId ? {scope: viewScope, rowId} : null)
  }, [viewScope])
  const reportTableSelection = useCallback((ids: string[]) => {
    reportTemplateCandidate(ids.length === 1 ? ids[0] : null)
    onSelectionChange?.(ids)
  }, [onSelectionChange, reportTemplateCandidate])
  const templateCandidate = templateSelection?.scope === viewScope ? templateSelection.rowId : undefined
  const changeTemplate = onDefaultPageTemplateChange && templateSupported ? async (rowId: string | null) => {
    if (templateWritePending || rowId === defaultPageTemplateId) return
    setPendingTemplateWrites(previous => new Set(previous).add(viewScope))
    try {
      await onDefaultPageTemplateChange(currentViewId, rowId)
    } finally {
      setPendingTemplateWrites(previous => {
        const next = new Set(previous)
        next.delete(viewScope)
        return next
      })
    }
  } : undefined
  const addRow = !templateWritePending && onAddRow
    ? defaultPageTemplateId ? () => onAddRow(defaultPageTemplateId) : () => onAddRow()
    : undefined
  const dateColumnId = currentView.dateColumnId ?? (viewKind === 'timeline' ? pagination?.projection?.dateColumnId : undefined)
  const [boardCreateRequest, setBoardCreateRequest] = useState(0)
  const stableBoard = useSemanticValue(currentView.board, JSON.stringify(currentView.board ?? null))
  const requestCreateRow = useCallback(() => {
    onRequestCreateRow?.({viewType: viewKind, viewId: currentViewId, dateColumnId,
      ...(defaultPageTemplateId && {templatePageId: defaultPageTemplateId})})
  }, [currentViewId, dateColumnId, defaultPageTemplateId, onRequestCreateRow, viewKind])
  const createWithPreview = !templateWritePending && MODAL_CREATE_VIEW_TYPES[viewKind] && onRequestCreateRow ? requestCreateRow : undefined
  const openRowPreview = useCallback((row: RowData) => {
    if (onRequestEditRow && pageId && viewKind !== 'form') {
      onRequestEditRow({viewType: viewKind, viewId: currentViewId, rowId: row.id, parentPageId: pageId})
    } else {
      onOpenRow?.(row)
    }
  }, [currentViewId, onOpenRow, onRequestEditRow, pageId, viewKind])
  const directRowOpening = {onOpenRow}
  const previewRowOpening = {onOpenRow: onRequestEditRow && pageId ? openRowPreview : onOpenRow}
  const rowOpening = {
    table: directRowOpening,
    board: previewRowOpening,
    heatmap: previewRowOpening,
  }
  const requestBoardCreateRow = useCallback(({selectColumnId, optionId}: BoardCreateInput) => {
    onRequestCreateRow?.({viewType: 'board', viewId: currentViewId, initialValues: optionId === null ? undefined : {[selectColumnId]: optionId}})
  }, [currentViewId, onRequestCreateRow])
  const mockSettingsKey = `${pageId ?? ''}:${currentViewId}`
  const localSettings = mockSettingsByView[mockSettingsKey] ?? DEFAULT_VIEW_MOCK_SETTINGS
  const mockSettings = { ...localSettings, tileSize: currentView.tileSize ?? localSettings.tileSize }
  const availableViewKinds = useMemo(
    () => DATA_VIEW_KINDS.filter((kind) => {
      if (kind === 'form') return headerCols.some((column) => column.type === 'flow')
      if (kind === 'heatmap') return headerCols.some((column) => column.type === 'date') && headerCols.some((column) => column.type === 'checkbox')
      return true
    }),
    [headerCols],
  )

  // `view-updated` carrega o snapshot completo. HTTP e socket podem entregar
  // a mesma confirmação em momentos diferentes e cada parse cria arrays e
  // objetos novos. A tabela usa referência para reconciliar seu estado
  // otimista; portanto, estabilize as partes semanticamente idênticas para um
  // eco de filtros não parecer uma troca da database inteira.
  const stableViewTitle = useSemanticValue(
    currentView.title,
    JSON.stringify(currentView.title ?? null),
  )
  const stableOrderedHeaderCols = useSemanticValue(
    currentView.orderedHeaderCols,
    JSON.stringify(currentView.orderedHeaderCols),
  )
  const stableOrderedRows = useSemanticValue(
    currentView.orderedRows,
    JSON.stringify(currentView.orderedRows ?? null),
  )
  const stableColumnWidths = useSemanticValue(
    currentView.columnWidths,
    JSON.stringify(currentView.columnWidths ?? null),
  )
  const stableCalendarPropertyIds = useSemanticValue(
    currentView.calendarPropertyIds,
    JSON.stringify(currentView.calendarPropertyIds ?? null),
  )
  const stableGridPropertyIds = useSemanticValue(
    currentView.gridPropertyIds,
    JSON.stringify(currentView.gridPropertyIds ?? null),
  )
  const stableForm = useSemanticValue(
    currentView.form,
    JSON.stringify(currentView.form ?? null),
  )

  const basePageTitleColumn = useMemo(
    () => headerCols.find((column) => column.key === 'title'),
    [headerCols],
  )
  const pageTitleColumn = useMemo<PageTitleColumn>(
    () =>
      stableViewTitle ?? {
        key: 'title',
        column_name: basePageTitleColumn?.title ?? '',
        ...(basePageTitleColumn?.mask && { mask: basePageTitleColumn.mask }),
        ...(basePageTitleColumn?.publicKey && { publicKey: basePageTitleColumn.publicKey }),
      },
    [basePageTitleColumn, stableViewTitle],
  )

  // O mesmo `pages.title` pode aparecer como "Responsável" numa view e "Nome"
  // em outra. A coluna base mantém a identidade; o snapshot troca apenas a
  // apresentação que desce para a tabela ativa.
  const viewHeaderCols = useMemo(
    () =>
      headerCols.map((column) =>
        column.key === 'title'
          ? {
              ...column,
              title: pageTitleColumn.column_name,
              mask: pageTitleColumn.mask,
              publicKey: pageTitleColumn.publicKey ?? column.publicKey,
            }
          : column.type === 'relation'
            ? {
                ...column,
                relationTargets: pagination?.projection?.relationTargets ?? column.relationTargets,
                ...(column.relation && onLoadRelationOptions && {
                  loadRelationOptions: (input: { search?: string; cursor?: string; limit?: number }) => onLoadRelationOptions(column.relation!.targetDatabaseId, input),
                }),
              }
            : column,
      ),
    [headerCols, onLoadRelationOptions, pageTitleColumn, pagination?.projection?.relationTargets],
  )

  const handleViewChange = (viewId: string) => {
    setInternalViewId(viewId)
    onViewChange?.(viewId)
  }

  // Memoizados de propósito: o TableView usa estes arrays como BASE do estado
  // otimista (ordem local re-sincroniza quando a prop muda). Sem memo, cada
  // render daqui criaria um array novo e o sync descartaria o otimismo.
  const orderedColumns = useMemo(
    () => reorderByIds(viewHeaderCols, stableOrderedHeaderCols),
    [stableOrderedHeaderCols, viewHeaderCols],
  )
  const paginated = Boolean(pagination)
  const orderedRows = useMemo(
    () => paginated ? rows : reorderByIds(rows, stableOrderedRows ?? []),
    [rows, stableOrderedRows, paginated],
  )
  const effectiveFilters = filtersOverride ?? currentView.filters
  const parsedFilters = useMemo(() => parseViewFilters(effectiveFilters), [effectiveFilters])
  const tableFilters = useSemanticValue(
    parsedFilters,
    viewFiltersSemanticSignature(parsedFilters),
  )
  const filteredRows = useMemo(
    () => paginated ? orderedRows : applyViewFilters(orderedRows, orderedColumns, tableFilters.clauses),
    [orderedColumns, orderedRows, tableFilters.clauses, paginated],
  )
  const resolvedToolbarLabels = useMemo<DatabaseViewToolbarLabels>(
    () => ({
      ...DEFAULT_TOOLBAR_LABELS,
      ...toolbarLabels,
      conditions: {
        ...DEFAULT_TOOLBAR_LABELS.conditions,
        ...toolbarLabels?.conditions,
      },
      viewTypes: {
        ...DEFAULT_TOOLBAR_LABELS.viewTypes,
        ...toolbarLabels?.viewTypes,
      },
    }),
    [toolbarLabels],
  )
  const previewWidths = columnWidthPreviews?.[currentViewId]
  const displayedColumnWidths = useMemo(
    () =>
      previewWidths
        ? { ...(stableColumnWidths ?? {}), ...previewWidths }
        : stableColumnWidths,
    [previewWidths, stableColumnWidths],
  )

  const handleColumnRename = useCallback(
    (columnId: string, name: string) => {
      const column = viewHeaderCols.find((candidate) => candidate.id === columnId)
      if (column?.key === 'title') {
        onPageTitleColumnChange?.(currentViewId, { ...pageTitleColumn, column_name: name })
        return
      }
      onColumnRename?.(columnId, name)
    },
    [currentViewId, onColumnRename, onPageTitleColumnChange, pageTitleColumn, viewHeaderCols],
  )

  const handleColumnConfigChange = useCallback(
    (columnId: string, patch: ColumnConfigPatch) => {
      const column = viewHeaderCols.find((candidate) => candidate.id === columnId)
      if (column?.key === 'title') {
        // `title` é sempre text; do patch genérico só a máscara se aplica.
        const mask = 'mask' in patch ? (patch.mask ?? undefined) : pageTitleColumn.mask
        onPageTitleColumnChange?.(currentViewId, {
          key: 'title',
          column_name: pageTitleColumn.column_name,
          ...(mask && { mask }),
          ...(pageTitleColumn.publicKey && { publicKey: pageTitleColumn.publicKey }),
        })
        return
      }
      onColumnConfigChange?.(columnId, patch)
    },
    [
      currentViewId,
      onColumnConfigChange,
      onPageTitleColumnChange,
      pageTitleColumn,
      viewHeaderCols,
    ],
  )

  // Grupo de acesso no topo ("principal" + "Quem pode ver?") e um divider
  // separando-o das ações que o host injeta (renomear, duplicar, excluir…).
  const resolvedViewMenuItems = viewMenuItems || setMainView || requestViewers
    ? (viewId: string, actions: { startRename: () => void }): ContextMenuItem[] => {
        const access: ContextMenuItem[] = [
          ...(setMainView ? [{
            id: 'main-view',
            label: resolvedToolbarLabels.mainView ?? 'Visualização principal',
            icon: viewId === mainViewId ? 'lucide:check' : 'lucide:star',
            onSelect: () => setMainView(viewId),
          }] : []),
          ...(requestViewers ? [{
            id: 'view-viewers',
            label: resolvedToolbarLabels.viewersTab ?? 'Quem pode ver?',
            icon: 'lucide:eye',
            onSelect: () => requestViewers(viewId),
          }] : []),
        ]
        const rest = viewMenuItems?.(viewId, actions) ?? []
        return access.length && rest.length
          ? [...access, { ...rest[0]!, separatorBefore: true }, ...rest.slice(1)]
          : [...access, ...rest]
      }
    : undefined

  return (
    <DatabaseMentionColumnsProvider value={viewHeaderCols}>
    <section className={cn('w-full max-md:has-[[data-create-row]]:pb-[calc(3rem+env(safe-area-inset-bottom))]', className)}>
      {pagination?.error && !pagination.projection ? <button type="button" className="w-full rounded-md border border-p-red/20 px-3 py-2 text-sm text-p-red" onClick={() => pagination.retry?.()}>Não foi possível carregar as páginas. Tentar novamente</button> : null}
      {!mobile && <ViewTabsBar
        settings={listedSettings}
        activeViewId={currentViewId}
        onViewChange={handleViewChange}
        onAddView={onAddView}
        addViewLabel={addViewLabel}
        viewTypeLabels={resolvedToolbarLabels.viewTypes}
        availableViewKinds={availableViewKinds}
        viewMenuItems={resolvedViewMenuItems}
        onRenameView={onRenameView}
        onViewOrderChange={listedViewOrderChange}
      />}

      <DatabaseViewToolbar
        mobileViewSelect={mobile ? <MobileViewSelect
          settings={listedSettings}
          activeViewId={currentViewId}
          activeView={currentView}
          onViewChange={handleViewChange}
          onAddView={onAddView}
          onRenameView={onRenameView}
          onDuplicateView={onDuplicateView}
          onDeleteView={onDeleteView}
          mainViewId={mainViewId}
          onSetMainView={setMainView}
          onRequestViewers={requestViewers}
          mainViewLabel={resolvedToolbarLabels.mainView}
          viewersLabel={resolvedToolbarLabels.viewersTab}
          viewTypeLabels={resolvedToolbarLabels.viewTypes}
          availableViewKinds={availableViewKinds}
        /> : undefined}
        columns={orderedColumns}
        rows={orderedRows}
        viewKind={currentView.view}
        createPageButtonLabel={currentView.createPageButtonLabel}
        onCreatePageButtonLabelChange={onCreatePageButtonLabelChange ? (label) => onCreatePageButtonLabelChange(currentViewId, label) : undefined}
        hasDefaultPageTemplate={Boolean(defaultPageTemplateId)}
        defaultPageTemplateTitle={templateTitle}
        selectedPageIsDefaultTemplate={Boolean(templateCandidate && templateCandidate === defaultPageTemplateId)}
        onSetDefaultPageTemplate={changeTemplate && templateCandidate && !deletingRows && !pagination?.revoked
          ? () => void changeTemplate(templateCandidate) : undefined}
        onRemoveDefaultPageTemplate={changeTemplate ? () => void changeTemplate(null) : undefined}
        templateWritePending={templateWritePending}
        filters={effectiveFilters}
        labels={resolvedToolbarLabels}
        syncStatus={filterSyncStatus}
        selectionAction={selectionAction}
        settings={mockSettings}
        onSettingsChange={(patch) => {
          if (patch.tileSize !== undefined && onGridConfigChange) {
            onGridConfigChange(currentViewId, { tileSize: patch.tileSize })
            return
          }
          setMockSettingsByView((previous) => ({
            ...previous,
            [mockSettingsKey]: { ...(previous[mockSettingsKey] ?? DEFAULT_VIEW_MOCK_SETTINGS), ...patch },
          }))
        }}
        calendar={{ dateColumnId, colorColumnId: currentView.colorColumnId, calendarShowPropertyLabels: currentView.calendarShowPropertyLabels }}
        onCalendarChange={onCalendarConfigChange ? (patch) => onCalendarConfigChange(currentViewId, patch) : undefined}
        calendarPropertyIds={stableCalendarPropertyIds}
        onCalendarPropertyIdsChange={onCalendarConfigChange ? (calendarPropertyIds) => onCalendarConfigChange(currentViewId, { calendarPropertyIds }) : undefined}
        gridPropertyIds={stableGridPropertyIds}
        onGridPropertyIdsChange={onGridConfigChange ? (gridPropertyIds) => onGridConfigChange(currentViewId, { gridPropertyIds }) : undefined}
        gridShowPropertyLabels={currentView.gridShowPropertyLabels}
        onGridShowPropertyLabelsChange={onGridConfigChange ? (gridShowPropertyLabels) => onGridConfigChange(currentViewId, { gridShowPropertyLabels }) : undefined}
        board={stableBoard}
        onBoardChange={onBoardConfigChange ? (patch) => onBoardConfigChange(currentViewId, patch) : undefined}
        form={stableForm}
        onFormChange={onFormConfigChange ? (form) => onFormConfigChange(currentViewId, form) : undefined}
        heatmap={currentView.heatmap}
        onHeatmapChange={onHeatmapConfigChange ? (heatmap) => onHeatmapConfigChange(currentViewId, heatmap) : undefined}
        formHeaderPortalRef={setFormHeaderPortalTarget}
        dashboardHeaderPortalRef={setDashboardHeaderPortalTarget}
        formHeaderAction={formHeaderAction}
        columnLocks={columnLocks}
        columnLockEditors={columnLockEditors}
        canManageColumnLocks={canManageColumnLocks}
        currentUserId={currentUserId}
        onColumnLockChange={onColumnLockChange}
        views={settings}
        viewViewers={viewViewers}
        onViewViewersChange={onViewViewersChange}
        accessRequest={accessRequest}
        onAddRow={viewKind === 'dashboard' ? undefined : createWithPreview ?? (viewKind === 'board' ? onBoardCreateRow ? () => setBoardCreateRequest((value) => value + 1) : undefined : addRow)}
        onViewKindChange={
          onViewKindChange
            ? (view) => onViewKindChange(currentViewId, view)
            : undefined
        }
        availableViewKinds={availableViewKinds}
        onChange={
          onViewFiltersChange
            ? (filters) => onViewFiltersChange(currentViewId, filters)
            : undefined
        }
      />

      <div data-database-view-container className="mt-3.5 pb-6">
      <CellPresenceContext.Provider value={cellPresence}>
        {currentView.view === 'dashboard' ? dashboardContent?.(dashboardHeaderPortalTarget) : currentView.view === 'table' ? (
          <TableView
            key={viewScope}
            columns={orderedColumns}
            rows={filteredRows}
            pagination={pagination}
            selectionScope={pagination ? viewFiltersSemanticSignature(tableFilters) : undefined}
            onRowMove={onRowMove ? (move) => onRowMove(currentViewId, move) : undefined}
            groupBy={tableFilters.groupBy}
            columnWidths={displayedColumnWidths}
            cellErrors={cellErrors}
            loading={loading}
            emptyLabel={emptyLabel}
            {...rowOpening.table}
            onCellChange={onCellChange}
            lockedColumnKeys={lockedColumnKeys}
            onCellEditConflict={onCellEditConflict}
            onColumnOptionsChange={onColumnOptionsChange}
            onRowOrderChange={
              onRowOrderChange ? (ids) => onRowOrderChange(currentViewId, ids) : undefined
            }
            onColumnOrderChange={
              onColumnOrderChange ? (ids) => onColumnOrderChange(currentViewId, ids) : undefined
            }
            onSelectionChange={reportTableSelection}
            onDeleteRow={onDeleteRow}
            onDeleteRows={onDeleteRows}
            onConfirmRowsTrash={onConfirmRowsTrash}
            deletingRows={deletingRows}
            onColumnRename={
              onColumnRename || onPageTitleColumnChange ? handleColumnRename : undefined
            }
            onColumnTypeChange={onColumnTypeChange}
            onColumnConfigChange={
              onColumnConfigChange || onPageTitleColumnChange
                ? handleColumnConfigChange
                : undefined
            }
            onFlowConfigChange={onFlowConfigChange}
            onFlowLoadMacros={onFlowLoadMacros}
            buildFlowMacroSections={buildFlowMacroSections}
            onFlowExecute={onFlowExecute}
            onColumnDelete={onColumnDelete}
            onColumnLockRequest={requestColumnLock}
            onColumnWidthChange={
              onColumnWidthChange
                ? (widths) => onColumnWidthChange(currentViewId, widths)
                : undefined
            }
            onColumnWidthPreview={
              onColumnWidthPreview
                ? (columnId, width) =>
                    onColumnWidthPreview(currentViewId, columnId, width)
                : undefined
            }
            onAddRow={addRow}
            onAddColumn={onAddColumn}
            addingColumn={addingColumn}
            labels={labels}
          />
        ) : currentView.view === 'grid' ? (
          <GridView
            key={mockSettingsKey}
            columns={orderedColumns}
            rows={filteredRows}
            pagination={pagination}
            groupBy={tableFilters.groupBy}
            tileSize={mockSettings.tileSize}
            propertyIds={stableGridPropertyIds}
            showLabels={currentView.gridShowPropertyLabels}
            emptyLabel={emptyLabel}
            onOpenRow={onOpenRow}
            onEditRow={onRequestEditRow && pageId ? openRowPreview : undefined}
            onDeleteRow={onDeleteRow}
            onDeleteRows={onDeleteRows}
            onConfirmRowsTrash={onConfirmRowsTrash}
            onDeleteAllRows={onDeleteAllRows ? (selection) => onDeleteAllRows(currentViewId, { ...selection, all: true, filters: tableFilters }) : undefined}
            selectionScope={pagination ? viewFiltersSemanticSignature(tableFilters) : undefined}
            deletingRows={deletingRows}
            onSelectionChange={onSelectionChange}
            onTemplateCandidateChange={reportTemplateCandidate}
            labels={labels}
            onCellChange={onCellChange}
            onCellEditConflict={onCellEditConflict}
            cellErrors={cellErrors}
            lockedColumnKeys={lockedColumnKeys}
            onFlowExecute={onFlowExecute}
            onFlowLoadMacros={onFlowLoadMacros}
            buildFlowMacroSections={buildFlowMacroSections}
          />
        ) : currentView.view === 'board' ? (
          <BoardView key={currentViewId} columns={orderedColumns} rows={filteredRows} allRows={orderedRows} config={stableBoard}
            pagination={pagination}
            onConfigChange={onBoardConfigChange ? (patch) => onBoardConfigChange(currentViewId, patch) : undefined}
            onMove={onBoardMove ? (input) => onBoardMove(currentViewId, input) : undefined} onCreateRow={onBoardCreateRow}
            onRequestCreateRow={onRequestCreateRow ? requestBoardCreateRow : undefined}
            createRequest={boardCreateRequest} {...rowOpening.board} onCellChange={onCellChange} onCellEditConflict={onCellEditConflict}
            cellErrors={cellErrors} lockedColumnKeys={lockedColumnKeys} onColumnConfigChange={onColumnConfigChange}
            onColumnOptionsChange={onColumnOptionsChange}
            onFlowConfigChange={onFlowConfigChange} onFlowLoadMacros={onFlowLoadMacros} buildFlowMacroSections={buildFlowMacroSections} onFlowExecute={onFlowExecute} />
        ) : currentView.view === 'calendar' ? (
          <CalendarView key={currentViewId} columns={orderedColumns} rows={filteredRows}
            pagination={pagination}
            dateColumnId={currentView.dateColumnId} colorColumnId={currentView.colorColumnId}
            onCreate={onRequestCreateRow ? selection => onRequestCreateRow({viewType: 'calendar', viewId: currentViewId, dateColumnId: currentView.dateColumnId, selection}) : undefined}
            onEditRow={onRequestEditRow ? (row, dateColumnId) => onRequestEditRow({viewType: 'calendar', viewId: currentViewId, rowId: row.id, parentPageId: pageId ?? currentViewId, dateColumnId}) : onCalendarEditRow ? (row, dateColumnId) => onCalendarEditRow(row, dateColumnId, currentViewId) : undefined}
            calendarPropertyIds={stableCalendarPropertyIds}
            showPropertyLabels={currentView.calendarShowPropertyLabels !== false}
            onOpenRow={onOpenRow} pinnedPageIds={pinnedCalendarPageIds}
            pendingPageId={calendarPendingPageId} onPin={onCalendarPin} onUnpin={onCalendarUnpin}
            onRequestPin={onCalendarRequestPin}
            lockedColumnKeys={lockedColumnKeys} onFlowExecute={onFlowExecute}
            onFlowLoadMacros={onFlowLoadMacros} buildFlowMacroSections={buildFlowMacroSections}
            sourceTitle={pageTitle} />
        ) : currentView.view === 'heatmap' ? (
          <HeatmapView key={currentViewId} config={currentView.heatmap} pagination={pagination}
            columns={orderedColumns} {...rowOpening.heatmap} />
        ) : currentView.view === 'timeline' ? (
          <TimelineView key={`${currentViewId}:${currentView.dateColumnId ?? ''}`} rows={filteredRows} columns={orderedColumns} pagination={pagination}
            dateColumnId={dateColumnId} colorColumnId={currentView.colorColumnId} onOpenRow={onOpenRow}
            onEditRow={onRequestEditRow ? (row, dateColumnId) => onRequestEditRow({viewType: 'timeline', viewId: currentViewId, rowId: row.id, parentPageId: pageId ?? currentViewId, dateColumnId}) : undefined} />
        ) : currentView.view === 'graph' ? (
          <GraphView
            key={`${pageId ?? ''}:${currentViewId}`}
            rootId={pageId ?? currentViewId}
            rootTitle={pageTitle || currentView.name || 'Página atual'}
            rows={filteredRows}
            pagination={pagination}
            loadSubItems={mockSettings.loadSubItems}
            onLoadChildren={onLoadGraphChildren}
            columns={orderedColumns}
            onLoadColumns={onLoadGraphColumns}
            onCreateChild={onRequestCreateRow ? (parentPageId, destinationLabel) => onRequestCreateRow({viewType: 'graph', viewId: currentViewId, parentPageId, destinationLabel}) : undefined}
            onEditRow={onRequestEditRow ? (rowId, parentPageId, destinationLabel) => onRequestEditRow({viewType: 'graph', viewId: parentPageId === (pageId ?? currentViewId) ? currentViewId : undefined, rowId, parentPageId, destinationLabel}) : undefined}
          />
        ) : currentView.view === 'form' ? formEntry?.pending ? (
          <p role="status" className="px-4 py-3 text-sm opacity-60">Carregando formulário…</p>
        ) : (
          <>
          {formEntry?.templateUnavailable && <p role="status" className="mx-auto max-w-3xl px-4 text-sm opacity-70">{formEntry.templateUnavailable}</p>}
          <FormView
            lockedColumnKeys={lockedColumnKeys}
            key={formEntry ? currentViewId + ':toolbar:' + (formEntry.templatePageId ?? '') : currentViewId}
            initialMode={formEntry ? 'preview' : 'builder'}
            onModeChange={mode => { if (mode === 'builder') formEntry?.onLeavePreview?.() }}
            defaultValues={formEntry?.defaultValues}
            columns={formEntry?.relationTargets ? orderedColumns.map(column => column.type === 'relation'
              ? { ...column, relationTargets: { ...formEntry.relationTargets, ...column.relationTargets } }
              : column) : orderedColumns}
            config={stableForm}
            labels={formLabels}
            fieldActions={{
              onColumnTypeChange,
              onColumnOptionsChange,
              onColumnConfigChange: onColumnConfigChange || onPageTitleColumnChange ? handleColumnConfigChange : undefined,
              labels,
            }}
            fieldLocks={canManageColumnLocks && currentUserId && onColumnLockChange ? {
              locks: columnLocks, editors: columnLockEditors, currentUserId, onChange: onColumnLockChange,
              labels: {
                search: resolvedToolbarLabels.columnLockSearch ?? 'Buscar pessoa',
                empty: resolvedToolbarLabels.columnLockEmpty ?? 'Nenhum editor disponível',
                allowed: resolvedToolbarLabels.columnLockAllowed ?? 'Pode editar',
                locked: resolvedToolbarLabels.columnLocked ?? 'Coluna bloqueada',
              },
            } : undefined}
            headerPortalTarget={formHeaderPortalTarget}
            onConfigChange={onFormConfigChange ? (form) => onFormConfigChange(currentViewId, form) : undefined}
            onFieldOrderChange={onColumnOrderChange ? (ids) => onColumnOrderChange(currentViewId, ids) : undefined}
            onSubmit={onFormSubmit ? (input) => onFormSubmit(currentViewId, input) : undefined}
          />
          </>
        ) : (
          <div
            key={`${currentViewId}:${currentView.view}`}
            className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-divider-contrast px-4 py-8 opacity-60"
          >
            <Icon icon={VIEW_KIND_ICON[currentView.view]} fontSize={22} />
            <strong className="text-sm font-semibold">
              {resolvedToolbarLabels.viewTypes[currentView.view]}
            </strong>
            <span className="text-sm">{placeholderLabel}</span>
          </div>
        )}
      </CellPresenceContext.Provider>
      </div>
    </section>
    </DatabaseMentionColumnsProvider>
  )
}
