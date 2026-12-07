import type {CellChange, ColumnConfigPatch, ColumnDataType, ColumnOption, HeaderCol, RowData} from '../types'
import {useEffect, useRef, useState} from 'react'
import {DndContext, closestCenter, type DragEndEvent} from '@dnd-kit/core'
import {SortableContext, arrayMove, useSortable} from '@dnd-kit/sortable'
import {CSS} from '@dnd-kit/utilities'
import {Icon} from '@iconify/react'
import {cn, Popover} from 'cubs-components'
import {inferColumnType} from '../utils'
import {ColumnHeaderMenu, type ColumnHeaderMenuLabels} from './ColumnHeaderMenu'
import {TableCell} from './TableCell'
import {useExternalDraft} from './cells/useExternalDraft'
import {useSortableSensors} from './dndSensors'

// Inputs are whole-row dropzones. Keep their geometry stable during a drag;
// highlight the target and apply the new order on drop instead of moving inputs.
const stablePropertyDropzones = () => null
const PROPERTY_NAME = 'min-w-0 py-2 text-sm text-dark-100 dark:text-light-900'

export interface PagePropertyConfiguration {
  onRename: (columnId: string, name: string) => void
  onTypeChange: (column: HeaderCol, type: ColumnDataType) => void
  onOptionsChange: (columnId: string, options: ColumnOption[]) => void
  onConfigChange: (columnId: string, patch: ColumnConfigPatch) => void
  onFlowConfigure: (column: HeaderCol) => void
  onDelete: (columnId: string) => void
  labels?: ColumnHeaderMenuLabels
}

function PropertyName({column, configuration}: {column: HeaderCol; configuration: PagePropertyConfiguration}) {
  const name = useExternalDraft(column.title)
  return <input type="text" aria-label={`${configuration.labels?.renameColumn ?? 'Renomear coluna'}: ${column.title}`}
    value={name.draft} onFocus={name.focus} onChange={event => name.change(event.target.value)}
    onBlur={() => {
      if (!name.settle()) return
      const next = name.draft.trim()
      name.revert()
      if (next && next !== column.title) configuration.onRename(column.id, next)
    }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Enter') {
        event.preventDefault()
        event.currentTarget.blur()
      }
    }}
    className={cn(PROPERTY_NAME, 'block w-full truncate bg-transparent outline-none')} />
}

function PropertyRow({column, row, locked, onChange, sortable, configuration, menuOpen, onMenuOpenChange}: {
  column: HeaderCol
  row: RowData
  locked?: boolean
  onChange?: (change: CellChange) => void
  sortable: boolean
  configuration?: PagePropertyConfiguration
  menuOpen: boolean
  onMenuOpenChange: (open: boolean) => void
}) {
  const {attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver} = useSortable({id: column.id, disabled: !sortable})
  const type = column.type ?? inferColumnType([row.cells[column.id]?.value])
  const hasHandle = sortable || Boolean(configuration)
  const actionsLabel = `${configuration?.labels?.columnActions ?? 'Ações da coluna'}: ${column.title}`
  const handle = <button ref={setActivatorNodeRef} type="button" {...(sortable ? attributes : undefined)} {...listeners}
    aria-label={sortable ? `Arrastar propriedade ${column.title}` : actionsLabel} title={configuration ? actionsLabel : undefined}
    onKeyDown={event => {
      // Enter opens the menu. Space still lifts/drops the row with the sortable sensor.
      if (configuration && !isDragging && event.code === 'Enter') return
      listeners?.onKeyDown?.(event)
    }}
    onContextMenu={configuration ? event => {event.preventDefault(); onMenuOpenChange(true)} : undefined}
    className={cn('col-start-1 mt-1.5 flex size-5 items-center justify-center rounded text-dark-100 opacity-60 hover:bg-active hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring dark:text-light-900',
      sortable && 'cursor-grab touch-none active:cursor-grabbing')}>
    <Icon icon="lucide:grip-vertical" className="size-3.5" />
  </button>
  return <div ref={setNodeRef} data-page-property-id={column.id} data-property-dropzone={sortable || undefined} data-dragging={isDragging || undefined}
    style={{transform: CSS.Transform.toString(transform), transition}}
    className={cn('relative grid min-w-0 grid-cols-[minmax(100px,0.35fr)_minmax(0,1fr)] items-start gap-3 rounded-lg p-1.5',
      hasHandle && 'grid-cols-[20px_minmax(100px,0.35fr)_minmax(0,1fr)]',
      isDragging && 'z-10 bg-background opacity-70 shadow-sm',
      isOver && !isDragging && 'bg-primary/5 ring-1 ring-inset ring-primary-ring/40')}>
    {configuration ? <Popover open={menuOpen} onOpenChange={onMenuOpenChange} contentLabel={actionsLabel} trigger={handle}>
      <ColumnHeaderMenu inPopover column={column} columnType={type} onClose={() => onMenuOpenChange(false)}
        onColumnTypeChange={next => configuration.onTypeChange(column, next)}
        onColumnOptionsChange={options => configuration.onOptionsChange(column.id, options)}
        onColumnConfigChange={patch => configuration.onConfigChange(column.id, patch)}
        onFlowConfigure={() => {onMenuOpenChange(false); configuration.onFlowConfigure(column)}}
        onColumnDelete={() => configuration.onDelete(column.id)} labels={configuration.labels} />
    </Popover> : hasHandle ? handle : null}
    <dt className="min-w-0">{configuration ? <PropertyName column={column} configuration={configuration} />
      : <span className={cn(PROPERTY_NAME, 'block break-words')}>{column.title}</span>}</dt>
    <dd className="min-w-0 rounded-md border border-divider [&>[role=cell]]:w-full! [&>[role=cell]]:min-h-9 [&>[role=cell]]:border-0">
      <TableCell column={column} columnType={type} row={row} width={280} locked={locked} onCellChange={onChange}
        onColumnOptionsChange={configuration?.onOptionsChange} labels={configuration?.labels} />
    </dd>
  </div>
}

/** The row's existing editors, arranged as a labelled page instead of a table. */
export function PagePropertyFields({columns, row, lockedKeys, onChange, onOrderChange, onSortingChange, configuration}: {
  columns: HeaderCol[]
  row: RowData
  lockedKeys?: ReadonlySet<string>
  onChange?: (change: CellChange) => void
  onOrderChange?: (columnIds: string[]) => void
  onSortingChange?: (active: boolean) => void
  configuration?: PagePropertyConfiguration
}) {
  const [menuId, setMenuId] = useState<string | null>(null)
  const sensors = useSortableSensors()
  const list = useRef<HTMLDListElement>(null)
  const pointerDrag = useRef(false)
  const pointerDrop = useRef<{x: number; y: number} | null>(null)
  useEffect(() => {
    const captureDrop = (event: PointerEvent) => {
      if (pointerDrag.current) pointerDrop.current = {x: event.clientX, y: event.clientY}
    }
    document.addEventListener('pointerup', captureDrop, true)
    return () => document.removeEventListener('pointerup', captureDrop, true)
  }, [])
  const properties = columns.filter(column => column.key !== 'title')
  const end = ({active, over}: DragEndEvent) => {
    let target = over?.id
    const point = pointerDrop.current
    // A fast pointerup can arrive before dnd-kit's last hover render. Resolve
    // the actual release against these registered row dropzones, not stale over.
    if (pointerDrag.current && point) {
      target = [...(list.current?.querySelectorAll<HTMLElement>('[data-property-dropzone=true]') ?? [])].find(element => {
        if (element.dataset.pagePropertyId === active.id) return false
        const rect = element.getBoundingClientRect()
        return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
      })?.dataset.pagePropertyId
    }
    pointerDrag.current = false; pointerDrop.current = null
    if (!onOrderChange || target === undefined || active.id === target) return
    const before = properties.findIndex(column => column.id === active.id)
    const after = properties.findIndex(column => column.id === target)
    if (before < 0 || after < 0) return
    onOrderChange([...columns.filter(column => column.key === 'title').map(column => column.id), ...arrayMove(properties, before, after).map(column => column.id)])
  }
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={event => {
    setMenuId(null); pointerDrag.current = event.activatorEvent.type !== 'keydown'; pointerDrop.current = null; onSortingChange?.(true)
  }}
    onDragCancel={() => {pointerDrag.current = false; pointerDrop.current = null; onSortingChange?.(false)}} onDragEnd={event => {end(event); onSortingChange?.(false)}}>
    <SortableContext items={properties.map(column => column.id)} strategy={stablePropertyDropzones}>
      <dl ref={list} className="space-y-1" data-page-property-fields>
        {properties.map(column => <PropertyRow key={column.id} column={column} row={row} locked={lockedKeys?.has(column.id)} onChange={onChange}
          sortable={Boolean(onOrderChange)} configuration={lockedKeys?.has(column.id) ? undefined : configuration}
          menuOpen={menuId === column.id} onMenuOpenChange={open => setMenuId(current => open ? column.id : current === column.id ? null : current)} />)}
      </dl>
    </SortableContext>
  </DndContext>
}
