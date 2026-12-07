import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Icon } from '@iconify/react'
import { Popover, cn } from 'cubs-components'

import type { CellEditorProps, ColumnOption } from '../../types'
import { useSortableSensors } from '../dndSensors'
import { ColumnOptionsEditor } from '../ColumnOptionsEditor'
import { TEXT_APPEARANCE_TRIGGER } from './appearance'
import { OptionChip } from './OptionChip'
import { selectedOptions } from '../../selectValues'

/** Referência ESTÁVEL para coluna sem options — `?? []` inline criaria um
    array novo por render e o efeito de sync dispararia à toa. */
const NO_OPTIONS: ColumnOption[] = []

/**
 * Uma option na lista do Popover: drag handle (só ele arrasta — o clique na
 * option continua sendo clique) + a option em si, que ao ser clicada vira o
 * valor da célula.
 */
function SortableOption({
  option,
  selected,
  dragLabel,
  onPick,
}: {
  option: ColumnOption
  selected: boolean
  dragLabel: string
  onPick: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: option.id,
  })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex min-w-0 items-center gap-0.5 rounded', isDragging && 'relative z-10 opacity-80')}
    >
      <button
        type="button"
        aria-label={dragLabel}
        {...attributes}
        {...listeners}
        className="shrink-0 cursor-grab rounded px-0.5 py-1 opacity-60 transition-colors hover:bg-active hover:opacity-100"
      >
        <Icon icon="lucide:grip-vertical" fontSize={14} />
      </button>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onPick}
        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-2 py-1 text-sm transition-colors hover:bg-active"
      >
        <OptionChip option={option} />
        {selected && <Icon icon="lucide:check" fontSize={14} className="shrink-0 text-primary-ink" />}
      </button>
    </div>
  )
}

/**
 * Editor de célula `select` — sintetiza o modelo do sistema: a célula guarda o
 * `id` da option (`{value:<option.id>}`) e as options moram na COLUNA. Duas
 * funções num componente só:
 *
 *  1. escolher: clique numa option → `onCommit(option.id)` e o Popover fecha
 *     (clicar na já selecionada limpa a célula com `onCommit(null)`);
 *     no multi-select, cada clique salva e mantém o Popover aberto;
 *  2. configurar: reusa o editor de options do header para o CRUD; drag pelo
 *     handle (dnd-kit) → `onOptionsChange` com o array
 *     COMPLETO na nova ordem — read-modify-write, como o snapshot das views.
 *
 * A ordem local é otimista: o drag reordena na hora e o estado re-sincroniza
 * quando as `options` da coluna mudarem por fora (persistência/realtime).
 */
export const SelectCellEditor = memo(function SelectCellEditor({
  column,
  value,
  onCommit,
  onExternalConflict,
  onOptionsChange,
  labels,
  onEditingChange,
  appearance = 'cell',
}: CellEditorProps) {
  const options = column.options ?? NO_OPTIONS
  const [open, setOpen] = useState(false)
  const [creatingOptions, setCreatingOptions] = useState(false)
  const [localOptions, setLocalOptions] = useState(options)
  const multiple = column.type === 'multi-select'
  const comparableValue = multiple && Array.isArray(value) ? JSON.stringify([...value].sort()) : value
  const seenValue = useRef(comparableValue)
  const pendingSelection = useRef<string[][]>([])

  useLayoutEffect(() => {
    if (open) onEditingChange?.(true)
    return () => { if (open) onEditingChange?.(false) }
  }, [onEditingChange, open])

  useEffect(() => setLocalOptions(options), [options])

  // O popover aberto é o estado de edição do select. Se o receiver trouxer
  // outro valor nesse intervalo, ele vence: fecha antes da pintura e impede
  // que uma escolha baseada na seleção antiga permaneça ativa.
  useLayoutEffect(() => {
    const changed = !Object.is(seenValue.current, comparableValue)
    seenValue.current = comparableValue
    if (!changed || !open) return
    const localIndex = pendingSelection.current.findLastIndex((ids) => JSON.stringify(ids) === comparableValue)
    if (localIndex !== -1) {
      pendingSelection.current = pendingSelection.current.slice(localIndex + 1)
      return
    }
    pendingSelection.current = []
    setOpen(false)
    onExternalConflict?.()
  }, [comparableValue, open, onExternalConflict])

  const sensors = useSortableSensors()

  const current = selectedOptions(column, value)
  const savedIds = current.map((option) => option.id)
  const namedOptions = localOptions.filter((option) => option.label.trim())

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = localOptions.findIndex((option) => option.id === active.id)
    const to = localOptions.findIndex((option) => option.id === over.id)
    if (from < 0 || to < 0) return
    const next = arrayMove(localOptions, from, to)
    setLocalOptions(next)
    onOptionsChange?.(next)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          pendingSelection.current = []
          setCreatingOptions(!options.some((option) => option.label.trim()) && Boolean(onOptionsChange))
        }
      }}
      className="min-w-[min(11rem,var(--radix-popover-content-available-width))]"
      trigger={
        <button
          type="button"
          aria-label={column.title}
          className={cn('flex h-full w-full min-w-0 cursor-pointer items-center gap-1 overflow-clip px-2.5 py-1.5 text-left', appearance === 'text' && TEXT_APPEARANCE_TRIGGER)}
        >
          {current.length ? current.map((option) => <OptionChip key={option.id} option={option} />)
            : <span className="text-sm opacity-60">—</span>}
        </button>
      }
    >
      {creatingOptions && onOptionsChange ? (
        <ColumnOptionsEditor options={localOptions} onChange={onOptionsChange} labels={labels} />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={namedOptions.map((option) => option.id)}
            strategy={verticalListSortingStrategy}
          >
            {namedOptions.map((option) => (
              <SortableOption
                key={option.id}
                option={option}
                selected={savedIds.includes(option.id)}
                dragLabel={labels?.dragOption ?? 'Arrastar option'}
                onPick={() => {
                  if (multiple) {
                    const ids = pendingSelection.current.at(-1) ?? savedIds
                    const next = ids.includes(option.id) ? ids.filter((id) => id !== option.id) : [...ids, option.id].sort()
                    pendingSelection.current.push(next)
                    onCommit(next)
                  } else {
                    onCommit(option.id === value ? null : option.id)
                    setOpen(false)
                  }
                }}
              />
            ))}
          </SortableContext>
        </DndContext>
      )}
      {creatingOptions && namedOptions.length > 0 && (
        <button type="button" onClick={() => setCreatingOptions(false)} className="mt-1 flex w-full items-center gap-1.5 rounded border-t border-divider px-2 py-1.5 text-sm hover:bg-active">
          <Icon icon="lucide:check" fontSize={14} />
          {labels?.selectOption ?? 'Selecionar opção'}
        </button>
      )}
      {!creatingOptions && localOptions.length > 0 && onOptionsChange && (
        <div className="mt-1 border-t border-divider pt-1">
          <Popover
            side="right"
            align="start"
            trigger={
              <button type="button" className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-sm hover:bg-active">
                <Icon icon="lucide:list" fontSize={14} />
                {labels?.optionsMenu ?? 'Opções'}
              </button>
            }
          >
            <ColumnOptionsEditor options={localOptions} onChange={onOptionsChange} labels={labels} />
          </Popover>
        </div>
      )}
    </Popover>
  )
})
