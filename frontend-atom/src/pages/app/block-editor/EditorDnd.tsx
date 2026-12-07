import {
  closestCorners,
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { Icon } from '@iconify/react'
import type { Editor } from '@tiptap/core'
import {
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { i18n } from '@/lib/i18n'
import { handleCollisions } from '@/shared/dnd/dragAnchor'

import { editorBlockOptionForKind } from './blockCatalog'
import { moveBlockToDrop, type EditorDropTarget } from './blockLayout'
import { BLOCK_DRAG_ACTIVATION_CONSTRAINT } from './editorDndConfig'
import {
  EditorInteractionContext,
  type ColumnWidthPreview,
  type EditorInteractionState,
} from './EditorInteractionContext'

export interface EditorDragData {
  type: 'block'
  blockId: string
  rowId: string
  columnId: string
  columnItemCount: number
  kind: string
  text: string
}

interface EditorDndProps {
  editor: Editor
  children: ReactNode
}

function isDropTarget(value: unknown): value is EditorDropTarget {
  if (!value || typeof value !== 'object' || !('type' in value)) return false
  return value.type === 'row' || value.type === 'column' || value.type === 'item'
}

export const editorCollisionDetection: CollisionDetection = (args) => {
  const droppableContainers = args.droppableContainers.filter(({ id, disabled }) => {
    const rect = args.droppableRects.get(id)
    return !disabled && rect && rect.width > 0 && rect.height > 0
  })
  const collisions = handleCollisions({ ...args, droppableContainers })
  const hits = collisions.flatMap(({ data }) => data?.value === 0 ? [data.droppableContainer] : [])

  // Row boundaries still take precedence where they meet a vertical separator.
  for (const type of ['row', 'column', 'item']) {
    const candidates = hits.filter((container) => container.data.current?.type === type)
    if (!candidates.length) continue

    // Anchor the comparison to the pointer so the preview's size cannot change the target.
    const point = args.pointerCoordinates ?? { x: args.collisionRect.left + 12, y: args.collisionRect.top + 12 }
    return closestCorners({
      ...args,
      collisionRect: new DOMRect(point.x, point.y, 0, 0),
      droppableContainers: candidates,
    }).slice(0, 1)
  }

  // Keep the vertical fallback for gaps between blocks. Columns require a separator hit.
  const nearest = collisions.find(({ data }) => data?.droppableContainer.data.current?.type !== 'column')
  return nearest && (nearest.data?.value ?? Infinity) <= 48 ? [nearest] : []
}

export function EditorDnd({ editor, children }: EditorDndProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: BLOCK_DRAG_ACTIVATION_CONSTRAINT,
    }),
  )
  const [preview, setPreview] = useState<EditorDragData | null>(null)
  const [columnWidthPreview, setColumnWidthPreviewState] = useState<Record<string, number>>({})
  const previewOption = preview ? editorBlockOptionForKind(preview.kind) : null

  const setColumnWidthPreview = useCallback((columns: readonly ColumnWidthPreview[]) => {
    setColumnWidthPreviewState(Object.fromEntries(
      columns.map(({ columnId, width }) => [columnId, width]),
    ))
  }, [])
  const clearColumnWidthPreview = useCallback(() => {
    setColumnWidthPreviewState({})
  }, [])
  const interactionState = useMemo<EditorInteractionState>(() => ({
    columnWidthPreview,
    clearColumnWidthPreview,
    setColumnWidthPreview,
  }), [
    clearColumnWidthPreview,
    columnWidthPreview,
    setColumnWidthPreview,
  ])

  const handleDragStart = ({ active }: DragStartEvent) => {
    const data = active.data.current as EditorDragData | undefined
    if (data?.type === 'block') setPreview(data)
  }

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setPreview(null)
    const activeData = active.data.current as EditorDragData | undefined
    const target = over?.data.current

    if (activeData?.type !== 'block' || !isDropTarget(target)) return

    const rows = moveBlockToDrop(editor.state.doc, activeData.blockId, target)
    if (!rows) return

    editor.view.dispatch(
      editor.state.tr.replaceWith(0, editor.state.doc.content.size, rows).scrollIntoView(),
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={editorCollisionDetection}
      onDragStart={handleDragStart}
      onDragCancel={() => setPreview(null)}
      onDragEnd={handleDragEnd}
    >
      <EditorInteractionContext.Provider value={interactionState}>
        {children}
        <DragOverlay
          dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
        >
          {preview && (
            <div className="cubs-editor-drag-preview">
              <span className="cubs-editor-drag-preview-icon" aria-hidden="true">
                <Icon icon={previewOption?.icon ?? 'lucide:box'} fontSize={20} />
              </span>
              <span className="min-w-0">
                <span className="cubs-editor-drag-preview-kind">
                  {previewOption ? i18n(previewOption.keys.title) : preview.kind}
                </span>
                <span className="cubs-editor-drag-preview-text">
                  {preview.text || i18n('pages.block-editor.editor.drag-preview-empty')}
                </span>
              </span>
            </div>
          )}
        </DragOverlay>
      </EditorInteractionContext.Provider>
    </DndContext>
  )
}
