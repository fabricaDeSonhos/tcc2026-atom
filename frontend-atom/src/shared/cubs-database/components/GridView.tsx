import { FormulaResult } from './FormulaResult'
import { formulaText } from '../formulaValue'
import { Icon } from '@iconify/react'
import { Checkbox, NestedMenu, Popover, cn, formatDatePickerValue, displayMentionText, type MenuNode } from 'cubs-components'
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'

import type { CellChange, CellEditConflict, HeaderCol, RowData } from '../types'
import { ServerTableGroups, type ServerGroupLeafRenderer } from './ServerTableGroups'
import { TableGroupAccordion } from './TableGroupAccordion'
import type { TableRowLabels } from './TableRow'
import type { ViewMockSettings } from '../viewSettings'
import { cellErrorKey, formatNumericValue, formatTextValue, resolveColumnTypes } from '../utils'
import { useCellEditingPresence, useCellParticipant } from '../cellPresence'
import { CellParticipantLabel, CellPresenceIndicator } from './CellPresenceIndicator'
import { TextCellEditor } from './cells/TextCellEditor'
import type { DatabasePagination } from '../pagination'
import { VirtualInfiniteList } from './VirtualInfiniteList'
import { OptionChip } from './cells/OptionChip'
import { RelationChips } from './cells/RelationCellEditor'
import { selectedOptions } from '../selectValues'
import { DatabaseMentionText, RowMentionProvider, useDatabaseMentions } from '../mentions'
import { BatchTrashButton, type BatchTrashButtonLabels, type ConfirmRowsTrash } from './BatchTrashButton'
import type { RowActionsMenuLabels } from './RowActionsMenu'
import { EMPTY_SELECTION, selectionReducer } from './selectionReducer'
import { FlowActionButton } from './FlowActionButton'
import { useViewFlow, type OpenViewFlow, type ViewFlowProps } from './useViewFlow'

const ROOT_SCOPE = { type: 'root' } as const
const CARD_ACTION_CLASSES = 'shrink-0 rounded p-1 hover:bg-active focus-visible:outline-2 focus-visible:outline-primary-ring'
const CARD_HOVER_CLASSES = 'pointer-events-none opacity-0 group-hover/grid-card:pointer-events-auto focus-visible:pointer-events-auto focus-visible:opacity-100'
type AllGridRows = { excludedRowIds: string[]; expectedCount: number }

function displayValue(row: RowData, column: HeaderCol): string | null {
  const value = row.cells[column.id]?.value
  if (value === null || value === undefined || value === '') return null
  if (column.type === 'formula') return formulaText(value)
  if (column.type === 'relation' && Array.isArray(value)) {
    return value.map((id) => typeof id === 'string' ? column.relationTargets?.[id]?.title : undefined).filter(Boolean).join(', ') || null
  }
  if (column.type === 'date') return formatDatePickerValue(value)
  if (column.type === 'extract_as' && !column.rollupResult) return 'Configuração indisponível'
  if ((column.type === 'numeric' || column.type === 'extract_as') && column.format) return formatNumericValue(value, column.format)
  if (column.type === 'text' && typeof value === 'string') return formatTextValue(value, column.mask)
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

export function GridTile(props: GridTileProps) {
  return <RowMentionProvider row={props.row} columns={props.columns}><GridTileContent {...props} /></RowMentionProvider>
}

export interface GridViewLabels extends Pick<RowActionsMenuLabels, 'rowActions' | 'selectRowAction' | 'moveToTrash' | 'confirmMoveToTrash'>, BatchTrashButtonLabels,
  Pick<TableRowLabels, 'groupEmpty' | 'groupTrue' | 'groupFalse' | 'groupRow' | 'groupRows'> {
  open?: string
  editRow?: string
  deselectRowAction?: string
  selectAllCards?: string
  clearCardSelection?: string
  sendSelectedToTrash?: (count: number) => string
}

interface GridTileProps {
  row: RowData
  columns: HeaderCol[]
  propertyIds?: string[]
  showLabels?: boolean
  onOpen?: (row: RowData) => void
  onEdit?: (row: RowData) => void
  onDelete?: () => void
  selectionMode?: boolean
  selected?: boolean
  selectionDisabled?: boolean
  onSelectedChange?: (checked: boolean) => void
  labels?: GridViewLabels
  onCellChange?: (change: CellChange) => void
  onCellEditConflict?: (conflict: CellEditConflict) => void
  cellErrors?: ReadonlySet<string>
  lockedColumnKeys?: ReadonlySet<string>
  onFlowOpen?: OpenViewFlow
}

function GridTileProperty({ row, column, showLabels, locked, onFlowOpen }: {
  row: RowData
  column: HeaderCol
  showLabels: boolean
  locked?: boolean
  onFlowOpen?: OpenViewFlow
}) {
  const participant = useCellParticipant(row.id, column.id)
  const isFlow = column.type === 'flow'
  const rawValue = row.cells[column.id]?.value
  const options = column.type === 'select' || column.type === 'multi-select' ? selectedOptions(column, rawValue) : null
  const value = isFlow || options ? null : displayValue(row, column)
  if (!isFlow && !options?.length && value === null && !participant) return null

  return <div className={cn('flex min-w-0 max-w-full overflow-hidden border-t border-divider pt-2', showLabels && 'justify-between gap-3', isFlow && 'items-center')}>
    <dt className={showLabels ? 'min-w-0 truncate opacity-60' : 'sr-only'}>{column.title}</dt>
    <dd className={cn('relative min-w-0 overflow-hidden truncate', showLabels ? 'max-w-[60%] text-right' : 'w-full', participant && 'flex-1')}>
      {isFlow ? <FlowActionButton column={column} disabled={locked || !column.flow || !onFlowOpen}
        onClick={() => onFlowOpen?.(row.id, column.id)} />
        : options?.length ? <span className={cn('flex min-w-0 flex-wrap gap-1', showLabels && 'justify-end')}>
          {options.map((option) => <OptionChip key={option.id} option={option} className="max-w-full truncate" />)}
        </span>
        : value === null ? '—' : column.type === 'formula' ? <FormulaResult value={rawValue} /> : column.type === 'relation'
        ? <RelationChips column={column} value={rawValue} />
        : column.type === 'text' && value ? <DatabaseMentionText value={value} /> : value}
      {participant ? <CellParticipantLabel editor={participant} /> : null}
    </dd>
  </div>
}

function GridTileContent({
  row,
  columns,
  propertyIds,
  showLabels = true,
  onOpen,
  onEdit,
  onDelete,
  selectionMode = false,
  selected = false,
  selectionDisabled,
  onSelectedChange,
  labels,
  onCellChange,
  onCellEditConflict,
  cellErrors,
  lockedColumnKeys,
  onFlowOpen,
}: GridTileProps) {
  const [menu, setMenu] = useState<'button' | { x: number; y: number } | null>(null)
  const editingFromMenu = useRef(false)
  const checkboxContainer = useRef<HTMLSpanElement>(null)
  const contextPoint = menu && menu !== 'button' ? menu : null
  const mentions = useDatabaseMentions()
  const titleColumn = columns.find((column) => column.key === 'title' || column.id === 'page_title')
  const previousTitle = row.cells[titleColumn?.id ?? 'page_title']?.value
  const title = typeof previousTitle === 'string' ? previousTitle : ''
  const hasTitle = !!title
  const displayedTitle = hasTitle ? displayMentionText(formatTextValue(title, titleColumn?.mask), mentions?.resolve, mentions?.unavailable) : 'Sem Título'
  const titleLocked = lockedColumnKeys?.has('title') || (titleColumn && lockedColumnKeys?.has(titleColumn.id))
  const titleError = titleColumn && cellErrors?.has(cellErrorKey(row.id, titleColumn.id))
  const canEditTitle = titleColumn && onCellChange && !titleLocked
  const announceTitleEditing = useCellEditingPresence(row.id, titleColumn?.id, Boolean(canEditTitle))
  const propertyColumns = propertyIds === undefined
    ? columns.filter((column) => column.id !== titleColumn?.id)
    : propertyIds
      .map((id) => columns.find((column) => column.id === id))
      .filter((column): column is HeaderCol => Boolean(column && column.id !== titleColumn?.id))
  const selectLabel = labels?.selectRowAction ?? 'Selecionar'
  const actionsLabel = `${labels?.rowActions ?? 'Ações da página'}: ${displayedTitle}`
  const menuItems: MenuNode[] = []
  if (onEdit) menuItems.push({
    id: 'edit',
    name: labels?.editRow ?? 'Editar',
    icon: 'lucide:pencil',
    onSelect: () => {
      editingFromMenu.current = true
      setMenu(null)
      onEdit(row)
    },
  })
  if (onSelectedChange) menuItems.push({
    id: 'select',
    name: selected ? labels?.deselectRowAction ?? 'Desmarcar' : selectLabel,
    icon: selected ? 'lucide:square-check-big' : 'lucide:square',
    disabled: selectionDisabled,
    onSelect: () => { setMenu(null); onSelectedChange(!selected) },
  })
  if (onDelete) menuItems.push({
    id: 'trash',
    name: labels?.moveToTrash ?? 'Mover para lixeira',
    icon: 'lucide:trash-2',
    danger: true,
    separatorBefore: true,
    confirm: { label: labels?.confirmMoveToTrash ?? 'Confirmar mover para lixeira' },
    onSelect: () => { setMenu(null); onDelete() },
  })
  return (
    <article
      data-list-row={row.id}
      onContextMenu={menuItems.length ? (event) => {
        if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        const bounds = event.currentTarget.getBoundingClientRect()
        setMenu({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
      } : undefined}
      className={cn(
        'group/grid-card relative flex min-h-40 w-full min-w-0 max-w-full flex-col overflow-hidden rounded-xl border bg-background p-4 shadow-sm transition-shadow hover:shadow-md',
        selected ? 'border-primary-ring' : 'border-divider',
      )}
    >
      <div className="mb-4 flex min-w-0 items-start gap-2 overflow-hidden">
        <h3 className={cn('relative min-w-0 flex-1 wrap-break-word font-semibold', titleError && 'text-p-red')}>
          {canEditTitle ? (
            <TextCellEditor
              rowId={row.id}
              column={titleColumn}
              value={previousTitle}
              hasError={titleError}
              className="[font:inherit]"
              inputClassName="h-auto rounded-none border-0 p-0 [font:inherit]"
              onEditingChange={announceTitleEditing}
              onCommit={(value) => onCellChange({ rowId: row.id, columnId: titleColumn.id, value, previousValue: previousTitle })}
              onExternalConflict={() => onCellEditConflict?.({
                rowId: row.id,
                columnId: titleColumn.id,
                columnTitle: titleColumn.title,
                value: previousTitle,
                displayValue: displayedTitle,
              })}
            />
          ) : <span className="line-clamp-2" title={displayedTitle}>{displayedTitle}</span>}
          {titleColumn ? <CellPresenceIndicator rowId={row.id} columnId={titleColumn.id} /> : null}
        </h3>
        {(menuItems.length > 0 || onOpen) && <div className="flex shrink-0 items-center gap-1">
          {selectionMode && onSelectedChange && (
            <span ref={checkboxContainer} className="flex p-1">
              <Checkbox
                aria-label={`${selectLabel} ${displayedTitle}`}
                checked={selected}
                disabled={selectionDisabled}
                onCheckedChange={onSelectedChange}
                className="cursor-pointer"
              />
            </span>
          )}
          {menuItems.length > 0 && (
            <Popover
              open={menu !== null}
              onOpenChange={(open) => setMenu(open ? 'button' : null)}
              align={contextPoint ? 'start' : 'end'}
              collisionPadding={8}
              contentLabel={actionsLabel}
              onCloseAutoFocus={(event) => {
                if (editingFromMenu.current) event.preventDefault()
                else if (selectionMode && document.activeElement === document.body) {
                  checkboxContainer.current?.querySelector('button')?.focus()
                }
                editingFromMenu.current = false
              }}
              anchor={contextPoint ? <span aria-hidden="true" className="pointer-events-none absolute" style={{ left: contextPoint.x, top: contextPoint.y }} /> : undefined}
              trigger={
                <button
                  type="button"
                  aria-label={actionsLabel}
                  hidden={selectionMode}
                  className={cn(CARD_ACTION_CLASSES, CARD_HOVER_CLASSES, 'group-hover/grid-card:opacity-60 group-hover/grid-card:hover:opacity-100')}
                >
                  <Icon aria-hidden="true" icon="lucide:ellipsis" fontSize={16} className="pointer-events-none" />
                </button>
              }
            >
              <NestedMenu nodes={menuItems} />
            </Popover>
          )}
          {!selectionMode && onOpen && (
            <button
              type="button"
              aria-label={`${labels?.open ?? 'Abrir'} ${displayedTitle}`}
              onClick={() => onOpen(row)}
              className={cn(CARD_ACTION_CLASSES, 'opacity-60 hover:opacity-100')}
            >
              <Icon aria-hidden="true" icon="lucide:arrow-up-right" fontSize={16} className="pointer-events-none" />
            </button>
          )}
        </div>}
      </div>
      <dl className="mt-auto grid min-w-0 max-w-full gap-2 overflow-hidden text-xs">
        {propertyColumns.map((column) => <GridTileProperty key={column.id} row={row} column={column} showLabels={showLabels}
          locked={lockedColumnKeys?.has(column.id)} onFlowOpen={onFlowOpen} />)}
      </dl>
    </article>
  )
}

export function GridContainer({
  children,
  tileSize,
}: {
  children: ReactNode
  tileSize: ViewMockSettings['tileSize']
}) {
  return (
    <div
      data-grid-container
      className={cn(
        'grid gap-3 px-4',
        tileSize === 'small' && 'grid-cols-[repeat(auto-fill,minmax(180px,1fr))]',
        tileSize === 'medium' && 'grid-cols-[repeat(auto-fill,minmax(240px,1fr))]',
        tileSize === 'large' && 'grid-cols-[repeat(auto-fill,minmax(320px,1fr))]',
      )}
    >
      {children}
    </div>
  )
}

export function GridView({
  columns,
  rows,
  tileSize,
  propertyIds,
  showLabels,
  emptyLabel,
  onOpenRow,
  onEditRow,
  onDeleteRow,
  onDeleteRows,
  onDeleteAllRows,
  onConfirmRowsTrash,
  selectionScope,
  deletingRows,
  onSelectionChange,
  onTemplateCandidateChange,
  labels,
  onCellChange,
  onCellEditConflict,
  cellErrors,
  lockedColumnKeys,
  onFlowExecute,
  onFlowLoadMacros,
  buildFlowMacroSections,
  pagination,
  groupBy = [],
}: ViewFlowProps & {
  columns: HeaderCol[]
  rows: RowData[]
  /** Colunas de agrupamento (prioridade), como na Tabela. */
  groupBy?: string[]
  tileSize: ViewMockSettings['tileSize']
  propertyIds?: string[]
  showLabels?: boolean
  emptyLabel?: string
  onOpenRow?: (row: RowData) => void
  onEditRow?: (row: RowData) => void
  onDeleteRow?: (rowId: string) => void
  onDeleteRows?: (rowIds: string[]) => void
  onDeleteAllRows?: (selection: AllGridRows) => Promise<boolean>
  /** Confirmação do envio da seleção para a lixeira (no app, uma modal). */
  onConfirmRowsTrash?: ConfirmRowsTrash
  selectionScope?: string
  deletingRows?: boolean
  onSelectionChange?: (rowIds: string[]) => void
  onTemplateCandidateChange?: (rowId: string | null) => void
  labels?: GridViewLabels
  onCellChange?: (change: CellChange) => void
  onCellEditConflict?: (conflict: CellEditConflict) => void
  cellErrors?: ReadonlySet<string>
  pagination?: DatabasePagination
}) {
  const container = useRef<HTMLDivElement>(null)
  const { openFlow, flowDialog } = useViewFlow({ columns, rows, pagination, lockedColumnKeys, onFlowExecute, onFlowLoadMacros, buildFlowMacroSections })
  const isPaginated = Boolean(pagination)
  const [selection, dispatch] = useReducer(selectionReducer, EMPTY_SELECTION)
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string> | null>(null)
  const rowIds = useMemo(() => rows.map((row) => row.id), [rows])
  const rowIndexById = useMemo(() => new Map(rowIds.map((id, index) => [id, index])), [rowIds])
  const validGroupBy = useMemo(() => groupBy.filter((id) => columns.some((column) => column.id === id)), [groupBy, columns])
  const columnTypes = useMemo(() => resolveColumnTypes(columns, rows), [columns, rows])
  const selectedRowIds = useMemo(() => rowIds.filter((id) => selection.ids.has(id)), [rowIds, selection.ids])
  const lastReportedSelection = useRef<string[]>([])
  const deletedRowIds = pagination?.deletedRowIds
  const revoked = pagination?.revoked
  const total = pagination?.projection?.total
  const readyToSelectAll = total !== undefined && !pagination?.streams.root?.isRefreshing
  const selectionMode = !revoked && (selection.ids.size > 0 || excludedIds !== null)
  const count = excludedIds ? Math.max(0, (total ?? 0) - excludedIds.size) : selectedRowIds.length
  const allSelected = excludedIds ? excludedIds.size === 0 : (!isPaginated || !onDeleteAllRows) && rows.length > 0 && count === rows.length
  const templateCandidate = !revoked && excludedIds === null && selection.ids.size === 1
    ? selection.ids.values().next().value ?? null
    : null
  useEffect(() => { onTemplateCandidateChange?.(templateCandidate) }, [onTemplateCandidateChange, templateCandidate])
  const clearSelection = useCallback(() => {
    setExcludedIds(null)
    dispatch({ type: 'reconcile', rowIds: [] })
  }, [])
  useEffect(clearSelection, [selectionScope, clearSelection])
  useEffect(() => {
    if (!isPaginated || revoked) dispatch({ type: 'reconcile', rowIds: revoked ? [] : rowIds })
    if (revoked || total === 0) setExcludedIds(null)
    if (deletedRowIds?.length) {
      dispatch({ type: 'remove-rows', rowIds: deletedRowIds })
      setExcludedIds((previous) => previous && deletedRowIds.some((id) => previous.has(id))
        ? new Set([...previous].filter((id) => !deletedRowIds.includes(id))) : previous)
    }
  }, [rowIds, isPaginated, revoked, deletedRowIds, total])
  useEffect(() => {
    // The host's ID-based actions cannot represent the entire paginated selection.
    const reported = excludedIds || revoked ? [] : selectedRowIds
    const previous = lastReportedSelection.current
    if (previous.length === reported.length && previous.every((id, index) => id === reported[index])) return
    lastReportedSelection.current = reported
    onSelectionChange?.(reported)
  }, [excludedIds, onSelectionChange, revoked, selectedRowIds])
  const [width, setWidth] = useState(800)
  useLayoutEffect(() => {
    if (!isPaginated || !container.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [isPaginated])
  const lanes = Math.max(1, Math.floor(width / (tileSize === 'small' ? 170 : tileSize === 'large' ? 332 : 232)))
  const toBands = useCallback((items: readonly RowData[]) => Array.from({ length: Math.ceil(items.length / lanes) }, (_, index) => items.slice(index * lanes, (index + 1) * lanes)), [lanes])
  const bands = useMemo(() => toBands(rows), [rows, toBands])
  const bandKey = useCallback((band: RowData[]) => band[0].id, [])
  const bandIds = useCallback((band: RowData[]) => band.map((row) => row.id), [])
  // O índice da seleção é sempre o de `rows`, mesmo quando os cards aparecem agrupados.
  const renderTile = (row: RowData) => <GridTile key={row.id} row={row} columns={columns} propertyIds={propertyIds} showLabels={showLabels} onOpen={onOpenRow}
    onEdit={onEditRow} onDelete={onDeleteRow && !deletingRows ? () => onDeleteRow(row.id) : undefined}
    selectionMode={selectionMode} selectionDisabled={deletingRows} selected={excludedIds ? !excludedIds.has(row.id) : selection.ids.has(row.id)}
    onSelectedChange={revoked ? undefined : (checked) => {
      if (excludedIds) {
        const next = new Set(excludedIds)
        if (checked) next.delete(row.id)
        else next.add(row.id)
        if (total !== undefined && next.size >= total) clearSelection()
        else setExcludedIds(next)
      } else {
        dispatch({ type: 'set-row', rowIndex: rowIndexById.get(row.id) ?? -1, checked, shiftKey: false, rowIds })
      }
    }}
    labels={labels} onCellChange={onCellChange} onCellEditConflict={onCellEditConflict} cellErrors={cellErrors} lockedColumnKeys={lockedColumnKeys}
    onFlowOpen={openFlow} />
  const batchActions = selectionMode && (
    <div className="mb-3 flex items-center gap-2 px-4">
      <Checkbox
        aria-label={allSelected ? labels?.clearCardSelection ?? 'Limpar seleção' : labels?.selectAllCards ?? 'Selecionar todos'}
        checked={allSelected ? true : 'indeterminate'}
        className="cursor-pointer"
        disabled={deletingRows || (!allSelected && isPaginated && Boolean(onDeleteAllRows) && !readyToSelectAll)}
        onCheckedChange={(checked) => {
          if (!checked) clearSelection()
          else if (isPaginated && onDeleteAllRows && readyToSelectAll) {
            dispatch({ type: 'reconcile', rowIds: [] })
            setExcludedIds(new Set())
          } else dispatch({ type: 'select-all', checked: true, rowIds, preserveOutside: isPaginated })
        }}
      />
      {(onDeleteRows || onDeleteAllRows) && <BatchTrashButton
        rowIds={selectedRowIds}
        onConfirmTrash={onConfirmRowsTrash}
        pending={deletingRows || (excludedIds !== null && !readyToSelectAll)}
        onDelete={onDeleteRows}
        labels={labels}
        buttonLabel={labels?.sendSelectedToTrash?.(count) ?? `Enviar para lixeira (${count})`}
        all={excludedIds && onDeleteAllRows ? {
          count,
          excludedRowIds: [...excludedIds],
          onDelete: () => {
            void onDeleteAllRows({ excludedRowIds: [...excludedIds], expectedCount: count }).then((deleted) => {
              if (deleted) clearSelection()
            }, () => undefined)
          },
        } : undefined}
      />}
    </div>
  )
  const renderBand = (band: RowData[]) => <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${lanes},minmax(0,1fr))` }}>
    {band.map(renderTile)}
  </div>
  const renderServerLeaf: ServerGroupLeafRenderer = ({ scope, stream, pagination: leafPagination }) =>
    <VirtualInfiniteList items={toBands(stream?.rows ?? [])} itemKey={bandKey} itemIds={bandIds} scope={scope} stream={stream} pagination={leafPagination}
      estimateSize={160} gap={12} className="max-h-[70dvh] overflow-x-hidden px-4 py-3" renderItem={renderBand} />
  const groupLabels = {
    empty: labels?.groupEmpty ?? 'Sem valor',
    true: labels?.groupTrue ?? 'Sim',
    false: labels?.groupFalse ?? 'Não',
    rows: (count: number) => `${count} ${count === 1 ? (labels?.groupRow ?? 'linha') : (labels?.groupRows ?? 'linhas')}`,
  }
  if (pagination) return <div ref={container}>
    {batchActions}
    {flowDialog}
    {pagination.projection?.groups?.length
      ? <ServerTableGroups pagination={pagination} columns={columns} renderRow={renderTile} renderLeaf={renderServerLeaf} />
      : <VirtualInfiniteList items={bands} itemKey={bandKey} itemIds={bandIds} scope={ROOT_SCOPE} stream={pagination.streams.root} pagination={pagination} estimateSize={160} gap={12} scrollMode="page"
        renderItem={renderBand} />}
  </div>
  if (rows.length === 0) return <>
    <p className="px-4 py-8 text-center text-sm opacity-60">{emptyLabel}</p>
    {flowDialog}
  </>
  return (
    <>
      {batchActions}
      {validGroupBy.length > 0
        ? <TableGroupAccordion rows={rows} groupBy={validGroupBy} columns={columns} columnTypes={columnTypes} labels={groupLabels}
          renderRow={renderTile}
          renderRows={(groupRows) => <div className="py-3"><GridContainer tileSize={tileSize}>{groupRows.map(renderTile)}</GridContainer></div>} />
        : <GridContainer tileSize={tileSize}>
          {rows.map(renderTile)}
        </GridContainer>}
      {flowDialog}
    </>
  )
}
