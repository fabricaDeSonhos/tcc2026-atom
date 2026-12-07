import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Icon } from '@iconify/react'
import { Checkbox, cn, type CheckedState } from 'cubs-components'

import type {
  CellChange,
  CellEditConflict,
  ColumnConfigPatch,
  ColumnDataType,
  ColumnOption,
  FlowDefinition,
  FlowExecutionResult,
  FlowMacroOption,
  FlowMacroSectionsBuilder,
  HeaderCol,
  RowData,
} from '../types'
import { buildTableGroups } from '../tableGroups'
import { resolveColumnTypes, resolveColumnWidth } from '../utils'
import { ColumnHeaderMenu } from './ColumnHeaderMenu'
import { BatchTrashButton, type ConfirmRowsTrash } from './BatchTrashButton'
import { GuidedAddControls } from './GuidedAddControls'
import { CONTROL_CELL_WIDTH, TableRow, TableRowDragOverlay } from './TableRow'
import type { TableRowLabels } from './TableRow'
import { TableGroupAccordion } from './TableGroupAccordion'
import { VirtualScroller } from './VirtualScroller'
import { TYPE_ICON } from './columnTypeIcons'
import { useSortableSensors } from './dndSensors'
import { useShiftKey } from './useShiftKey'
import { FlowEditorDialog } from './FlowEditorDialog'
import { rowMoveAnchor, type DatabasePagination, type DatabaseRowMove } from '../pagination'
import { VirtualInfiniteList } from './VirtualInfiniteList'
import { ServerTableGroups } from './ServerTableGroups'
import {
  EMPTY_SELECTION,
  inShiftRange,
  selectionReducer,
} from './selectionReducer'

export interface TableViewProps {
  pagination?: DatabasePagination
  onRowMove?: (move: DatabaseRowMove) => void | Promise<void>
  columns: HeaderCol[]
  rows: RowData[]
  /** Colunas de agrupamento, da prioridade externa para a interna. */
  groupBy?: string[]
  /**
   * `columnWidths` da view: largura em px por ID de coluna. Uma única fonte
   * para header e células — sem isso as duas grades divergem.
   */
  columnWidths?: Record<string, number>
  /** Células em falha/impasse (chave `cellErrorKey`) — marca vermelha. */
  cellErrors?: Set<string>
  /** Chaves globais bloqueadas para o usuário atual (`title` ou id real). */
  lockedColumnKeys?: ReadonlySet<string>
  loading?: boolean
  emptyLabel?: string
  /** Clique no botão "Abrir ›" de uma linha — recebe a row crua. */
  onOpenRow?: (row: RowData) => void
  /** Presente = células editáveis (ver o cellMap em `components/cells`). */
  onCellChange?: (change: CellChange) => void
  /** Uma edição ativa foi cancelada por atualização externa. */
  onCellEditConflict?: (conflict: CellEditConflict) => void
  /** Reordenação das options de uma coluna select (array completo). */
  onColumnOptionsChange?: (columnId: string, options: ColumnOption[]) => void
  /** Drag de LINHA solto → ids na nova ordem (array completo da view). */
  onRowOrderChange?: (orderedRows: string[]) => void
  /** Drag de COLUNA solto → ids na nova ordem (incl. a coluna sintética). */
  onColumnOrderChange?: (orderedHeaderCols: string[]) => void
  /** Seleção mudou → `selectedPagesIds` completo. */
  onSelectionChange?: (selectedPagesIds: string[]) => void
  selectionScope?: string
  /** Envia uma página/linha para a lixeira. */
  onDeleteRow?: (rowId: string) => void
  /** Envia todas as páginas selecionadas para a lixeira após confirmação. */
  onDeleteRows?: (rowIds: string[]) => void
  /** Confirmação do envio da seleção para a lixeira (no app, uma modal). */
  onConfirmRowsTrash?: ConfirmRowsTrash
  deletingRows?: boolean
  /** Renomear coluna pelo menu do header (payload do `column-renamed`). */
  onColumnRename?: (columnId: string, name: string) => void
  /** Trocar o TIPO da coluna (menu). Não-destrutivo — ver o backend. */
  onColumnTypeChange?: (columnId: string, type: ColumnDataType) => void
  /** Config da coluna (formato/moeda/máscara) pelo menu; `null` LIMPA a chave. */
  onColumnConfigChange?: (columnId: string, patch: ColumnConfigPatch) => void
  /** Configuração/execução de Flow são transportes injetados pelo app host. */
  onFlowConfigChange?: (columnId: string, flow: FlowDefinition) => Promise<FlowDefinition | void> | FlowDefinition | void
  onFlowLoadMacros?: (input: { columnId: string; rowId?: string }) => Promise<FlowMacroOption[]>
  buildFlowMacroSections?: FlowMacroSectionsBuilder
  onFlowExecute?: (input: { columnId: string; rowId: string }) => Promise<FlowExecutionResult>
  /** Envia uma coluna real para a lixeira. */
  onColumnDelete?: (columnId: string) => void
  /** "Bloquear edição" no menu da coluna: abre a drawer de acesso focada nela. */
  onColumnLockRequest?: (columnKey: string) => void
  /** Resize solto → mapa COMPLETO de larguras (px por id de coluna). */
  onColumnWidthChange?: (columnWidths: Record<string, number>) => void
  /** Frame do drag → preview efêmero para outros clientes, sem persistência. */
  onColumnWidthPreview?: (columnId: string, width: number) => void
  /** Clique no trilho horizontal de adição — UI somente nesta etapa. */
  onAddRow?: () => void
  /** Clique no trilho vertical de adição — UI somente nesta etapa. */
  onAddColumn?: (type: ColumnDataType) => void
  addingColumn?: boolean
  labels?: TableRowLabels
}

/**
 * Header cell sortable: o handle fica CENTRALIZADO NO TOPO e só aparece no
 * hover — o header continua limpo, e o drag nunca disputa com o clique (o
 * activator é só o handle). Clique simples ou botão direito abrem o menu.
 */
const SortableHeaderCell = memo(function SortableHeaderCell({
  column,
  columnType,
  width,
  orderIndex,
  sortable,
  resizable,
  locked,
  isLast,
  dragLabel,
  menuLabel,
  resizeLabel,
  dragHandleLayer,
  onResize,
  onResizeEnd,
  onContextMenu,
  onHandleClick,
}: {
  column: HeaderCol
  columnType: ColumnDataType
  width?: number
  orderIndex: number
  sortable: boolean
  resizable: boolean
  locked: boolean
  /** Última coluna: fecha a grade com a borda direita. */
  isLast: boolean
  dragLabel: string
  menuLabel: string
  resizeLabel: string
  /** Camada fora do scrollport: evita que o overflow recorte o handle. */
  dragHandleLayer: HTMLDivElement | null
  /** Largura durante o arrasto (otimista, a cada movimento). */
  onResize: (columnId: string, width: number) => void
  /** Soltou: hora de persistir. */
  onResizeEnd: () => void
  onContextMenu?: (columnId: string, event: MouseEvent<HTMLDivElement>) => void
  /** Clique simples no drag-handle também abre o menu da coluna. */
  onHandleClick?: (
    columnId: string,
    event: MouseEvent<HTMLButtonElement>,
    cell: HTMLDivElement | null,
  ) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: column.id, disabled: !sortable })
  const cellRef = useRef<HTMLDivElement | null>(null)
  const [cellHovered, setCellHovered] = useState(false)

  const setCellNodeRef = useCallback(
    (node: HTMLDivElement | null) => {
      cellRef.current = node
      setNodeRef(node)
    },
    [setNodeRef],
  )

  // O resize NÃO é dnd-kit: não há reordenação nem drop target, é só arrastar
  // uma borda. Pointer capture direto é mais simples e não briga com o sensor
  // do sortable (que ignora o que acontece fora do seu activator).
  const resizeStartRef = useRef<{ x: number; width: number } | null>(null)

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    resizeStartRef.current = { x: event.clientX, width: resolveColumnWidth(width) }
  }

  const handleResizePointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const start = resizeStartRef.current
    if (!start) return
    onResize(column.id, start.width + (event.clientX - start.x))
  }

  const handleResizePointerUp = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!resizeStartRef.current) return
    resizeStartRef.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
    onResizeEnd()
  }

  const dragHandle =
    sortable && dragHandleLayer
      ? createPortal(
          <div
            data-column-drag-handle-slot={column.id}
            className="relative h-px shrink-0"
            style={{
              width: resolveColumnWidth(width),
              order: orderIndex,
              transform: CSS.Transform.toString(transform),
              transition,
            }}
          >
            <button
              type="button"
              ref={setActivatorNodeRef}
              aria-label={onHandleClick ? menuLabel : dragLabel}
              {...attributes}
              {...listeners}
              aria-haspopup={onHandleClick ? 'menu' : undefined}
              onClick={
                onHandleClick
                  ? (event) => onHandleClick(column.id, event, cellRef.current)
                  : undefined
              }
              className={cn(
                'pointer-events-auto absolute left-1/2 top-0 -translate-x-1/2 -translate-y-3 cursor-grab rounded px-2 py-1 leading-none',
                'opacity-0 transition-opacity bg-contrast border-t border-active hover:bg-active hover:opacity-100 focus-visible:opacity-100',
                cellHovered && 'opacity-100',
              )}
            >
              <Icon icon="lucide:grip-horizontal" fontSize={12} />
            </button>
          </div>,
          dragHandleLayer,
        )
      : null

  return (
    <>
      <div
        role="columnheader"
        ref={setCellNodeRef}
        style={{
          width: resolveColumnWidth(width),
          transform: CSS.Transform.toString(transform),
          transition,
        }}
        onPointerEnter={() => setCellHovered(true)}
        onPointerLeave={() => setCellHovered(false)}
        onClick={onContextMenu ? (event) => onContextMenu(column.id, event) : undefined}
        onContextMenu={onContextMenu ? (event) => onContextMenu(column.id, event) : undefined}
        className={cn(
          'group/col relative flex shrink-0 items-center gap-1.5 border-l border-divider px-2.5 py-1.5 text-sm font-semibold opacity-70',
          onContextMenu && 'cursor-pointer',
          // A ÚLTIMA coluna fecha a grade à direita: sem esta borda a tabela
          // termina "aberta" e a alça de resize da última coluna não teria em
          // que se apoiar visualmente. Por PROP, e não por `last:`, porque o
          // DndContext injeta uma live-region de a11y como último irmão — o
          // seletor `:last-child` pegaria ela, não a coluna.
          isLast && 'border-r',
          isDragging && 'z-10 opacity-90',
        )}
      >
        <Icon icon={TYPE_ICON[columnType]} fontSize={14} className="shrink-0" />
        <span className="truncate">{column.title}</span>
        {locked && (
          <span title="Coluna bloqueada" className="ml-auto inline-flex shrink-0">
            <Icon icon="lucide:lock-keyhole" fontSize={12} className="opacity-55" />
          </span>
        )}
        {resizable && (
          // Alça sobre a borda DIREITA (a mesma que separa da próxima coluna).
          // `touch-none` porque o pointer capture precisa dos eventos que o
          // scroll horizontal roubaria no touch.
          <span
            role="separator"
            aria-orientation="vertical"
            aria-label={resizeLabel}
            onClick={(event) => event.stopPropagation()}
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            className={cn(
              'absolute right-0 top-0 h-full w-1 cursor-col-resize touch-none',
              'opacity-0 transition-opacity hover:bg-primary group-hover/col:opacity-100',
            )}
          />
        )}
      </div>
      {dragHandle}
    </>
  )
})

/**
 * View 'table': linhas contíguas em zebra striping (background × contrast)
 * com separadores verticais entre as colunas. A célula de controles ocupa a
 * posição zero (mesma largura no header, para o alinhamento bater).
 *
 * As colunas têm largura FIXA (px), definida na view via `columnWidths` — não
 * na coluna. Header e células resolvem a largura pelo mesmo mapa, então a
 * grade bate mesmo numa linha que não tenha valor para todas as colunas.
 *
 * O TIPO segue a mesma ideia: resolvido uma vez aqui (declarado na coluna ou
 * inferido dos valores) e distribuído — o ícone do header e o render da
 * célula leem do mesmo mapa, nunca decidem cada um por si.
 *
 * REORDENAÇÃO (linhas e colunas) é OTIMISTA: a ordem local muda no drop e o
 * callback sobe o array COMPLETO de ids — quem persiste é o app (metadado da
 * view em `page.data`, read-modify-write). Quando as props mudarem por fora
 * (persistência/realtime), o estado local re-sincroniza.
 *
 * SELEÇÃO: um `useReducer` (`selectionReducer`) com os ids num `Set` e a
 * âncora/hover do intervalo com Shift no mesmo estado. `dispatch` é estável,
 * o que mantém os handlers das linhas com identidade fixa — condição para o
 * `memo` do `TableRow` valer alguma coisa.
 *
 * **Sobre a memoização em geral:** os componentes abaixo (`TableRow`,
 * `TableCell`, os editores do cellMap) são `React.memo`, e comparação rasa
 * morre com função recriada a cada render. Por isso todo handler que desce
 * daqui é `useCallback`, e o que precisaria de closure por linha (o índice)
 * virou parâmetro — a closure é montada DENTRO da linha, onde não cruza
 * fronteira de memo e sai de graça.
 */
export function TableView({ columns, rows, groupBy = [], columnWidths, cellErrors, lockedColumnKeys, loading, emptyLabel = 'Nenhum registro.', onOpenRow, onCellChange, onCellEditConflict, onColumnOptionsChange, onRowOrderChange, onRowMove, pagination, onColumnOrderChange, onSelectionChange, selectionScope, onDeleteRow, onDeleteRows, onConfirmRowsTrash, deletingRows, onColumnRename, onColumnTypeChange, onColumnConfigChange, onFlowConfigChange, onFlowLoadMacros, buildFlowMacroSections, onFlowExecute, onColumnDelete, onColumnLockRequest, onColumnWidthChange, onColumnWidthPreview, onAddRow, onAddColumn, addingColumn, labels }: TableViewProps) {
  const isPaginated = Boolean(pagination)
  const pinRow = pagination?.pinRow
  const onInteractionChange = pagination?.onInteractionChange
  const containerRef = useRef<HTMLDivElement>(null)
  const tableScrollRef = useRef<HTMLDivElement>(null)
  const tableContentRef = useRef<HTMLDivElement>(null)
  const horizontalDrag = useRef<{ pointerId: number; startX: number; startScroll: number } | null>(null)
  const sensors = useSortableSensors()
  useEffect(() => {
    const viewport = tableScrollRef.current
    if (!viewport) return
    const scrollHorizontally = (event: WheelEvent) => {
      if (event.ctrlKey || viewport.scrollWidth <= viewport.clientWidth) return
      const delta = event.shiftKey ? event.deltaX || event.deltaY
        : Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0
      if (!delta) return
      const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientWidth : 1
      event.preventDefault()
      viewport.scrollLeft += delta * scale
    }
    viewport.addEventListener('wheel', scrollHorizontally, { passive: false })
    return () => viewport.removeEventListener('wheel', scrollHorizontally)
  }, [])
  const shiftHeld = useShiftKey()
  const isColumnLocked = useCallback((column: HeaderCol) =>
    lockedColumnKeys?.has(column.key === 'title' ? 'title' : column.id) ?? false,
  [lockedColumnKeys])

  // Ordem otimista local (linhas, colunas e larguras), re-sincronizada quando
  // a prop muda.
  //
  // A sincronização acontece DURANTE O RENDER, comparando com a prop já vista
  // — não num `useEffect`. O efeito custava DOIS renders por mudança de prop
  // (um com o estado velho, outro depois do efeito); o ajuste em render faz o
  // React reexecutar o componente na hora, sem commitar o intermediário. É o
  // padrão documentado para "estado derivado de prop".
  const [localRows, setLocalRows] = useState(rows)
  const [localColumns, setLocalColumns] = useState(columns)
  const [localWidths, setLocalWidths] = useState(columnWidths ?? {})
  const [seenProps, setSeenProps] = useState({ rows, columns, columnWidths })

  // O ref espelha o estado porque o `onResizeEnd` precisa do valor MAIS NOVO:
  // ler `localWidths` da closure do render entrega a largura de um movimento
  // atrás, e é justamente a última que o usuário quer salvar.
  const latestWidthsRef = useRef(localWidths)
  // A UI local acompanha cada pointermove. Para a rede, basta o último frame
  // de cada pintura: requestAnimationFrame coalesce eventos mais rápidos que
  // a tela e evita inundar a sala sem introduzir debounce perceptível.
  const resizePreviewFrameRef = useRef<number | null>(null)
  const pendingResizePreviewRef = useRef<{ columnId: string; width: number } | null>(null)

  if (seenProps.rows !== rows || seenProps.columns !== columns || seenProps.columnWidths !== columnWidths) {
    setSeenProps({ rows, columns, columnWidths })
    if (seenProps.rows !== rows) setLocalRows(rows)
    if (seenProps.columns !== columns) setLocalColumns(columns)
    if (seenProps.columnWidths !== columnWidths) {
      const incoming = columnWidths ?? {}
      latestWidthsRef.current = incoming
      setLocalWidths(incoming)
    }
  }

  const [selection, dispatch] = useReducer(selectionReducer, EMPTY_SELECTION)
  const [columnMenu, setColumnMenu] = useState<{ columnId: string; left: number } | null>(null)
  const [dragHandleLayer, setDragHandleLayer] = useState<HTMLDivElement | null>(null)
  const [tableScrollLeft, setTableScrollLeft] = useState(0)
  const suppressHandleMenuRef = useRef<string | null>(null)
  const suppressRowHandleMenuRef = useRef<string | null>(null)
  const [activeRowId, setActiveRowId] = useState<string | null>(null)
  const [flowDialog, setFlowDialog] = useState<{
    mode: 'configure' | 'execute'
    columnId: string
    rowId?: string
  } | null>(null)

  const validGroupBy = useMemo(
    () => groupBy.filter((id) => localColumns.some((column) => column.id === id)),
    [groupBy, localColumns],
  )
  const displayRows = useMemo(() => {
    if (isPaginated) return localRows
    if (validGroupBy.length === 0) return localRows
    const flatten = (groups: ReturnType<typeof buildTableGroups>): RowData[] =>
      groups.flatMap((group) =>
        group.children.length > 0 ? flatten(group.children) : group.rows,
      )
    return flatten(buildTableGroups(localRows, validGroupBy))
  }, [localRows, validGroupBy, isPaginated])
  const rowIds = useMemo(() => displayRows.map((row) => row.id), [displayRows])
  const rowIndexById = useMemo(
    () => new Map(displayRows.map((row, index) => [row.id, index])),
    [displayRows],
  )
  const activeRow = useMemo(
    () => (activeRowId ? localRows.find((row) => row.id === activeRowId) : undefined),
    [activeRowId, localRows],
  )
  const activeRowIndex = activeRow ? localRows.indexOf(activeRow) : -1

  const columnTypes = useMemo(
    () => resolveColumnTypes(localColumns, localRows),
    [localColumns, localRows],
  )

  const rowsSortable = Boolean(pagination ? onRowMove : onRowOrderChange) && validGroupBy.length === 0
  const columnsSortable = Boolean(onColumnOrderChange)
  const columnsResizable = Boolean(onColumnWidthChange)
  const confirmedEmpty = localRows.length === 0 && (
    !pagination || (
      pagination.projection?.total === 0 &&
      !pagination.loading &&
      !pagination.error &&
      (!pagination.streams.root?.isFetching || pagination.streams.root.isRefreshing) &&
      !pagination.streams.root?.error
    )
  )

  // A seleção sobe por efeito, e não de dentro do redutor: chamar callback do
  // host numa função que precisa ser pura quebraria o StrictMode (que a
  // executa duas vezes). O ref pula o disparo do mount — montar a tabela não
  // é "a seleção mudou".
  const mountedRef = useRef(false)
  useEffect(() => {
    dispatch({ type: 'reconcile', rowIds: [] })
  }, [selectionScope])
  useEffect(() => {
    if (!isPaginated) dispatch({ type: 'reconcile', rowIds })
  }, [rowIds, isPaginated])
  useEffect(() => {
    if (!activeRowId) return
    pinRow?.(activeRowId, true)
    onInteractionChange?.(true)
    return () => { pinRow?.(activeRowId, false); onInteractionChange?.(false) }
  }, [activeRowId, pinRow, onInteractionChange])
  const flowRowId = flowDialog?.rowId
  const flowDialogOpen = Boolean(flowDialog)
  useEffect(() => {
    if (!flowDialogOpen) return
    if (flowRowId) pinRow?.(flowRowId, true)
    onInteractionChange?.(true)
    return () => { if (flowRowId) pinRow?.(flowRowId, false); onInteractionChange?.(false) }
  }, [flowDialogOpen, flowRowId, pinRow, onInteractionChange])
  const deletedRowIds = pagination?.deletedRowIds
  const revoked = pagination?.revoked
  const emptyProjection = pagination?.projection?.total === 0
  useEffect(() => {
    if (revoked || emptyProjection) dispatch({ type: 'reconcile', rowIds: [] })
    else if (deletedRowIds?.length) dispatch({ type: 'remove-rows', rowIds: deletedRowIds })
  }, [deletedRowIds, emptyProjection, revoked])
  useEffect(() => { if (revoked || (flowRowId && deletedRowIds?.includes(flowRowId))) setFlowDialog(null) }, [flowRowId, deletedRowIds, revoked])

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    onSelectionChange?.([...selection.ids])
  }, [selection.ids, onSelectionChange])

  useEffect(
    () => () => {
      if (resizePreviewFrameRef.current !== null) {
        cancelAnimationFrame(resizePreviewFrameRef.current)
      }
    },
    [],
  )

  /**
   * Estado do "selecionar todas" — só existe quando JÁ há seleção: a caixa
   * aparece no header a partir da primeira linha marcada, e some junto com a
   * última. `indeterminate` é o caso "algumas" (estado de apresentação de um
   * agregado, exatamente o que o Checkbox do pacote reserva ao modo state).
   */
  const visibleSelectedIds = useMemo(() => rowIds.filter(id => selection.ids.has(id)), [rowIds, selection.ids])
  const allSelected = rowIds.length > 0 && visibleSelectedIds.length === rowIds.length
  const selectionOutsideWindow = selection.ids.size > 0 && visibleSelectedIds.length === 0
  const headerCheckedState: CheckedState = allSelected ? true : 'indeterminate'

  const toggleSelectAll = useCallback(
    (checked: boolean) => {
      if (selectionOutsideWindow) dispatch({ type: 'reconcile', rowIds: [] }) // "Limpar seleção"
      // Paginado: marcar/desmarcar age só na janela visível e preserva a
      // seleção feita em outras janelas (que já saíram do cache).
      else dispatch({ type: 'select-all', checked, rowIds, preserveOutside: isPaginated })
    },
    [rowIds, isPaginated, selectionOutsideWindow],
  )

  const handleRowSelectedChange = useCallback(
    (rowIndex: number, checked: boolean, shiftKey: boolean) =>
      dispatch({ type: 'set-row', rowIndex, checked, shiftKey, rowIds }),
    [rowIds],
  )

  const handleRowHover = useCallback(
    (rowIndex: number) => dispatch({ type: 'hover', rowIndex }),
    [],
  )

  const handleMouseLeave = useCallback(() => dispatch({ type: 'hover', rowIndex: null }), [])

  const suppressRowHandleMenuAfterDrag = useCallback((rowId: string) => {
    suppressRowHandleMenuRef.current = rowId
    requestAnimationFrame(() => {
      if (suppressRowHandleMenuRef.current === rowId) suppressRowHandleMenuRef.current = null
    })
  }, [])

  const handleRowDragStart = useCallback(({ active }: DragStartEvent) => {
    setActiveRowId(String(active.id))
  }, [])

  const handleRowDragCancel = useCallback(
    ({ active }: DragCancelEvent) => {
      suppressRowHandleMenuAfterDrag(String(active.id))
      setActiveRowId(null)
    },
    [suppressRowHandleMenuAfterDrag],
  )

  const handleRowDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      suppressRowHandleMenuAfterDrag(String(active.id))
      setActiveRowId(null)
      if (!over || active.id === over.id) return
      const from = localRows.findIndex((row) => row.id === active.id)
      const to = localRows.findIndex((row) => row.id === over.id)
      if (from < 0 || to < 0) return
      const next = arrayMove(localRows, from, to)
      setLocalRows(next)
      if (pagination) void onRowMove?.({ rowId: String(active.id), ...rowMoveAnchor(next.map((row) => row.id), to) })
      else onRowOrderChange?.(next.map((row) => row.id))
    },
    [localRows, onRowOrderChange, onRowMove, pagination, suppressRowHandleMenuAfterDrag],
  )

  const handleRowHandleClick = useCallback(
    (rowId: string, event: MouseEvent<HTMLButtonElement>) => {
      if (suppressRowHandleMenuRef.current !== rowId) return
      suppressRowHandleMenuRef.current = null
      event.preventDefault()
      event.stopPropagation()
    },
    [],
  )

  const handleRowMove = useCallback(
    (rowIndex: number, direction: -1 | 1) => {
      const targetIndex = rowIndex + direction
      if (rowIndex < 0 || targetIndex < 0 || targetIndex >= localRows.length) return
      const next = arrayMove(localRows, rowIndex, targetIndex)
      setLocalRows(next)
      if (pagination) void onRowMove?.({ rowId: localRows[rowIndex].id, ...rowMoveAnchor(next.map((row) => row.id), targetIndex) })
      else onRowOrderChange?.(next.map((row) => row.id))
    },
    [localRows, onRowOrderChange, onRowMove, pagination],
  )

  const handleColumnDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      // O browser emite `click` depois do pointerup que encerra o drag. Como o
      // mesmo handle agora abre o menu por clique, suprima só esse click
      // imediato; no frame seguinte o handle volta ao comportamento normal.
      const draggedId = String(active.id)
      suppressHandleMenuRef.current = draggedId
      requestAnimationFrame(() => {
        if (suppressHandleMenuRef.current === draggedId) suppressHandleMenuRef.current = null
      })
      if (!over || active.id === over.id) return
      setLocalColumns((current) => {
        const from = current.findIndex((column) => column.id === active.id)
        const to = current.findIndex((column) => column.id === over.id)
        if (from < 0 || to < 0) return current
        const next = arrayMove(current, from, to)
        onColumnOrderChange?.(next.map((column) => column.id))
        return next
      })
    },
    [onColumnOrderChange],
  )

  const flushColumnResizePreview = useCallback(() => {
    if (resizePreviewFrameRef.current !== null) {
      cancelAnimationFrame(resizePreviewFrameRef.current)
      resizePreviewFrameRef.current = null
    }
    const pending = pendingResizePreviewRef.current
    pendingResizePreviewRef.current = null
    if (pending) onColumnWidthPreview?.(pending.columnId, pending.width)
  }, [onColumnWidthPreview])

  const handleColumnResize = useCallback(
    (columnId: string, width: number) => {
      const resolvedWidth = resolveColumnWidth(width)
      const next = { ...latestWidthsRef.current, [columnId]: resolvedWidth }
      latestWidthsRef.current = next
      setLocalWidths(next)

      if (!onColumnWidthPreview) return
      pendingResizePreviewRef.current = { columnId, width: resolvedWidth }
      if (resizePreviewFrameRef.current !== null) return
      resizePreviewFrameRef.current = requestAnimationFrame(() => {
        resizePreviewFrameRef.current = null
        const pending = pendingResizePreviewRef.current
        pendingResizePreviewRef.current = null
        if (pending) onColumnWidthPreview(pending.columnId, pending.width)
      })
    },
    [onColumnWidthPreview],
  )

  const handleColumnResizeEnd = useCallback(
    () => {
      // O último preview é enfileirado antes do PUT. O `view-updated`
      // autoritativo (ou o TTL do receiver, em falha) fecha o estado efêmero.
      flushColumnResizePreview()
      onColumnWidthChange?.(latestWidthsRef.current)
    },
    [flushColumnResizePreview, onColumnWidthChange],
  )

  // O menu abre se QUALQUER edição de coluna estiver habilitada; sem nenhuma,
  // botão direito segue com o menu nativo do browser (tabela "burra" continua).
  const columnMenuEnabled = Boolean(
    onColumnRename ||
      onColumnTypeChange ||
      onColumnOptionsChange ||
      onColumnConfigChange ||
      onFlowConfigChange ||
      onColumnDelete ||
      onColumnLockRequest,
  )

  const handleHeaderMenu = useCallback(
    (columnId: string, event: MouseEvent<HTMLDivElement>) => {
      if (!columnMenuEnabled) return
      event.preventDefault()
      const containerRect = containerRef.current?.getBoundingClientRect()
      const cellRect = event.currentTarget.getBoundingClientRect()
      setColumnMenu({ columnId, left: containerRect ? cellRect.left - containerRect.left : 0 })
    },
    [columnMenuEnabled],
  )

  const handleColumnHandleClick = useCallback(
    (columnId: string, event: MouseEvent<HTMLButtonElement>, cell: HTMLDivElement | null) => {
      if (!columnMenuEnabled) return
      if (suppressHandleMenuRef.current === columnId) {
        suppressHandleMenuRef.current = null
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const containerRect = containerRef.current?.getBoundingClientRect()
      const cellRect = cell?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect()
      setColumnMenu({ columnId, left: containerRect ? cellRect.left - containerRect.left : 0 })
    },
    [columnMenuEnabled],
  )

  const closeColumnMenu = useCallback(() => setColumnMenu(null), [])

  const menuColumn = columnMenu
    ? localColumns.find((column) => column.id === columnMenu.columnId)
    : undefined

  const handleMenuRename = useCallback(
    (name: string) => {
      if (columnMenu) onColumnRename?.(columnMenu.columnId, name)
    },
    [columnMenu, onColumnRename],
  )

  const handleMenuTypeChange = useCallback(
    (type: ColumnDataType) => {
      if (columnMenu) onColumnTypeChange?.(columnMenu.columnId, type)
    },
    [columnMenu, onColumnTypeChange],
  )

  const handleMenuOptionsChange = useCallback(
    (options: ColumnOption[]) => {
      if (columnMenu) onColumnOptionsChange?.(columnMenu.columnId, options)
    },
    [columnMenu, onColumnOptionsChange],
  )

  const handleMenuConfigChange = useCallback(
    (patch: ColumnConfigPatch) => {
      if (columnMenu) onColumnConfigChange?.(columnMenu.columnId, patch)
    },
    [columnMenu, onColumnConfigChange],
  )

  const handleMenuDelete = useCallback(() => {
    if (columnMenu) onColumnDelete?.(columnMenu.columnId)
  }, [columnMenu, onColumnDelete])

  const handleMenuFlowConfigure = useCallback(() => {
    if (!columnMenu) return
    setFlowDialog({ mode: 'configure', columnId: columnMenu.columnId })
    setColumnMenu(null)
  }, [columnMenu])

  const handleFlowOpen = useCallback((row: RowData, column: HeaderCol) => {
    setFlowDialog({ mode: 'execute', columnId: column.id, rowId: row.id })
  }, [])

  const renderTableRow = (row: RowData, indentLevel = 0) => {
    const rowIndex = rowIndexById.get(row.id)
    if (rowIndex === undefined) return null
    return (
      <TableRow
        key={row.id}
        row={row}
        rowIndex={rowIndex}
        columns={localColumns}
        columnWidths={localWidths}
        columnTypes={columnTypes}
        cellErrors={cellErrors}
        zebra={rowIndex % 2 === 0}
        selected={selection.ids.has(row.id)}
        onSelectedChange={handleRowSelectedChange}
        sortable={rowsSortable}
        indentLevel={indentLevel}
        inShiftRange={inShiftRange(selection, rowIndex, shiftHeld)}
        onShiftHover={handleRowHover}
        onOpenRow={onOpenRow}
        onCellChange={onCellChange}
        lockedColumnKeys={lockedColumnKeys}
        onCellEditConflict={onCellEditConflict}
        onColumnOptionsChange={onColumnOptionsChange}
        onFlowOpen={onFlowExecute ? handleFlowOpen : undefined}
        onMoveRow={rowsSortable ? handleRowMove : undefined}
        canMoveUp={rowsSortable && rowIndex > 0}
        canMoveDown={rowsSortable && rowIndex < displayRows.length - 1}
        onDeleteRow={onDeleteRow}
        onHandleClick={handleRowHandleClick}
        labels={labels}
      />
    )
  }

  return (
    <div ref={containerRef} className="relative">
      {/* `clip-path` limita apenas a pintura. O overflow clip no eixo X também
          tira as alças fora da viewport do cálculo de scroll dos ancestrais;
          o Y continua visível para elas flutuarem acima do header. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px overflow-x-clip overflow-y-visible [clip-path:inset(-1rem_0)]">
        {/* Cada slot tem exatamente a largura visual da própria coluna. Assim o
            handle permanece no centro por CSS (50% + translate negativo), sem
            depender de uma medição imperativa que possa ficar velha no mount
            ou quando uma largura chega por realtime. */}
        <div
          ref={setDragHandleLayer}
          className="flex h-px w-max min-w-full"
          style={{ transform: `translateX(-${tableScrollLeft}px)` }}
        >
          <div className={cn('h-px shrink-0', CONTROL_CELL_WIDTH)} />
        </div>
      </div>
      <GuidedAddControls
        onAddRow={onAddRow}
        onAddColumn={onAddColumn}
        addingColumn={addingColumn}
        addRowLabel={labels?.addRow ?? 'Adicionar linha'}
        addColumnLabel={labels?.addColumn ?? 'Adicionar coluna'}
        columnTypeLabels={labels?.columnTypes}
        columnTypeSectionLabels={labels?.columnTypeSections}
      >
        <div
          ref={tableScrollRef}
          role="table"
          data-table-scroll-viewport
          className={cn(
            'overflow-x-auto rounded-xl border border-divider bg-background shadow-sm',
          )}
          onMouseLeave={handleMouseLeave}
          onPointerDown={(event) => {
            const viewport = event.currentTarget
            if (event.button !== 1 || viewport.scrollWidth <= viewport.clientWidth || (event.target as Element).closest('a[href]')) return
            event.preventDefault()
            horizontalDrag.current = { pointerId: event.pointerId, startX: event.clientX, startScroll: viewport.scrollLeft }
            viewport.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            const drag = horizontalDrag.current
            if (!drag || drag.pointerId !== event.pointerId) return
            event.currentTarget.scrollLeft = drag.startScroll + drag.startX - event.clientX
          }}
          onLostPointerCapture={() => { horizontalDrag.current = null }}
        >
          <div ref={tableContentRef} className="relative w-max min-w-full">
            <div role="row" className="flex w-max min-w-full border-b border-divider bg-contrast">
              {/* Célula de controles do header: espaçador enquanto não há seleção
                  (o alinhamento com as linhas depende da MESMA largura) e caixa de
                  "selecionar todas" a partir da primeira linha marcada. */}
              <div
                className={cn('flex shrink-0 items-center gap-2 px-2', CONTROL_CELL_WIDTH)}
                aria-hidden={selection.ids.size === 0}
              >
                {selection.ids.size > 0 && (
                  <>
                    <Checkbox
                      aria-label={selectionOutsideWindow ? 'Limpar seleção' : labels?.selectAll ?? 'Selecionar todas'}
                      checked={headerCheckedState}
                      onCheckedChange={toggleSelectAll}
                      className="cursor-pointer"
                    />
                    {onDeleteRows && visibleSelectedIds.length > 0 && (
                      <BatchTrashButton
                        rowIds={visibleSelectedIds}
                        pending={deletingRows}
                        onDelete={onDeleteRows}
                        onConfirmTrash={onConfirmRowsTrash}
                        labels={labels}
                      />
                    )}
                  </>
                )}
              </div>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleColumnDragEnd}
              >
                <SortableContext
                  items={localColumns.map((column) => column.id)}
                  strategy={horizontalListSortingStrategy}
                >
                  {localColumns.map((column, columnIndex) => (
                    <SortableHeaderCell
                      key={column.id}
                      column={column}
                      columnType={columnTypes[column.id]}
                      width={localWidths[column.id]}
                      orderIndex={columnIndex}
                      sortable={columnsSortable}
                      resizable={columnsResizable}
                      locked={isColumnLocked(column)}
                      isLast={columnIndex === localColumns.length - 1}
                      dragLabel={labels?.dragColumn ?? 'Arrastar coluna'}
                      menuLabel={labels?.columnActions ?? labels?.dragColumn ?? 'Ações da coluna'}
                      resizeLabel={labels?.resizeColumn ?? 'Redimensionar coluna'}
                      dragHandleLayer={dragHandleLayer}
                      onResize={handleColumnResize}
                      onResizeEnd={handleColumnResizeEnd}
                      onContextMenu={handleHeaderMenu}
                      onHandleClick={handleColumnHandleClick}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </div>

            {loading ? (
              <div aria-hidden>
                {[0, 1, 2, 3].map((skeletonIndex) => (
                  <div
                    key={skeletonIndex}
                    className={cn('flex', skeletonIndex % 2 === 0 ? 'bg-contrast' : 'bg-background')}
                  >
                    <div className={cn('shrink-0', CONTROL_CELL_WIDTH)} />
                    <div className="flex h-8 flex-1 items-center border-l border-divider px-2.5">
                      <div className="h-3 w-1/3 animate-pulse rounded bg-active" />
                    </div>
                  </div>
                ))}
              </div>
            ) : pagination?.projection?.groups?.length ? (
              <ServerTableGroups pagination={pagination} columns={localColumns} renderRow={renderTableRow} />
            ) : confirmedEmpty ? (
              <div className="flex">
                <div className={cn('shrink-0', CONTROL_CELL_WIDTH)} />
                <div className="flex-1 border-l border-divider px-3 py-6 text-center text-sm opacity-60">
                  {emptyLabel}
                </div>
              </div>
            ) : validGroupBy.length > 0 && !pagination ? (
              <TableGroupAccordion
                rows={localRows}
                groupBy={validGroupBy}
                columns={localColumns}
                columnTypes={columnTypes}
                labels={{
                  empty: labels?.groupEmpty ?? 'Sem valor',
                  true: labels?.groupTrue ?? 'Sim',
                  false: labels?.groupFalse ?? 'Não',
                  rows: (count) =>
                    `${count} ${count === 1 ? (labels?.groupRow ?? 'linha') : (labels?.groupRows ?? 'linhas')}`,
                }}
                renderRow={renderTableRow}
              />
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleRowDragStart}
                onDragCancel={handleRowDragCancel}
                onDragEnd={handleRowDragEnd}
              >
                <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
                  {pagination ? <VirtualInfiniteList items={localRows} itemKey={(row) => row.id} renderItem={(row) => renderTableRow(row)}
                    pagination={pagination} scope={{ type: 'root' }} stream={pagination.streams.root} estimateSize={36}
                    pinnedIds={activeRowId ? [activeRowId] : []} disabled={Boolean(activeRowId)} className="min-h-0 overflow-x-hidden" /> : localRows.map((row) => renderTableRow(row))}
                </SortableContext>
                {typeof document !== 'undefined'
                  ? createPortal(
                      <DragOverlay adjustScale={false} dropAnimation={null}>
                        {activeRow ? (
                          <TableRowDragOverlay
                            row={activeRow}
                            columns={localColumns}
                            columnWidths={localWidths}
                            columnTypes={columnTypes}
                            zebra={activeRowIndex % 2 === 0}
                            selected={selection.ids.has(activeRow.id)}
                            labels={labels}
                          />
                        ) : null}
                      </DragOverlay>,
                      document.body,
                    )
                  : null}
              </DndContext>
            )}
          </div>
        </div>
      </GuidedAddControls>

      <VirtualScroller
        scrollViewportRef={tableScrollRef}
        contentRef={tableContentRef}
        onScrollLeftChange={setTableScrollLeft}
      />

      {columnMenu && menuColumn ? (
        <ColumnHeaderMenu
          column={menuColumn}
          columnType={columnTypes[menuColumn.id]}
          onClose={closeColumnMenu}
          onRename={!isColumnLocked(menuColumn) && onColumnRename ? handleMenuRename : undefined}
          // `key: title` aponta para `pages.title`: o tipo é estruturalmente
          // texto. Nome e máscara são apresentação; troca de tipo não se aplica.
          onColumnTypeChange={
            !isColumnLocked(menuColumn) && menuColumn.key !== 'title' && onColumnTypeChange
              ? handleMenuTypeChange
              : undefined
          }
          onColumnOptionsChange={!isColumnLocked(menuColumn) && onColumnOptionsChange ? handleMenuOptionsChange : undefined}
          onColumnConfigChange={!isColumnLocked(menuColumn) && onColumnConfigChange ? handleMenuConfigChange : undefined}
          onFlowConfigure={
            !isColumnLocked(menuColumn) && menuColumn.type === 'flow' && onFlowConfigChange
              ? handleMenuFlowConfigure
              : undefined
          }
          onColumnDelete={
            !isColumnLocked(menuColumn) && menuColumn.key !== 'title' && onColumnDelete ? handleMenuDelete : undefined
          }
          // Gerenciar o bloqueio não depende de a coluna estar liberada para quem gerencia.
          onLockRequest={onColumnLockRequest
            ? () => onColumnLockRequest(menuColumn.key === 'title' ? 'title' : menuColumn.id)
            : undefined}
          labels={labels}
          className="top-9"
          style={{ left: columnMenu.left }}
        />
      ) : null}
      <FlowEditorDialog
        readOnly={Boolean(flowDialog && localColumns.some((column) => column.id === flowDialog.columnId && isColumnLocked(column)))}
        onButtonChange={flowDialog && localColumns.some((column) => column.id === flowDialog.columnId && isColumnLocked(column)) ? undefined : onColumnConfigChange}
        open={Boolean(flowDialog)}
        mode={flowDialog?.mode ?? 'execute'}
        column={flowDialog ? localColumns.find((column) => column.id === flowDialog.columnId) ?? null : null}
        row={flowDialog?.rowId ? localRows.find((row) => row.id === flowDialog.rowId) : undefined}
        columns={localColumns}
        onOpenChange={(open) => { if (!open) setFlowDialog(null) }}
        loadMacros={onFlowLoadMacros}
        buildMacroSections={buildFlowMacroSections}
        onSave={flowDialog && localColumns.some((column) => column.id === flowDialog.columnId && isColumnLocked(column)) ? undefined : onFlowConfigChange}
        onExecute={flowDialog && localColumns.some((column) => column.id === flowDialog.columnId && isColumnLocked(column)) ? undefined : onFlowExecute}
      />
    </div>
  )
}
