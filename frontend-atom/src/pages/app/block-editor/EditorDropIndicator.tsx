import { useDroppable } from '@dnd-kit/core'
import type { ReactNode } from 'react'
import type { EditorDropTarget } from './blockLayout'

export function EditorDropIndicator({ id, className, target, disabled, children }: {
  id: string
  className: string
  target: EditorDropTarget
  disabled: boolean
  children?: ReactNode
}) {
  const { isOver, setNodeRef } = useDroppable({ id, data: target, disabled })
  return (
    <div
      ref={setNodeRef}
      contentEditable={false}
      className={`${className}${isOver ? ' is-over' : ''}`}
      aria-hidden={children ? undefined : true}
      data-editor-drop-active={isOver || undefined}
    >
      {children}
    </div>
  )
}
