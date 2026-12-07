import { arrayMove } from '@dnd-kit/sortable'
import type { DataViewSettings } from '../types'

export function orderedViewIds(settings: DataViewSettings) {
  return Object.entries(settings)
    .sort((left, right) => (left[1].order ?? Number.MAX_SAFE_INTEGER) - (right[1].order ?? Number.MAX_SAFE_INTEGER))
    .map(([viewId]) => viewId)
}

export function reorderViewIds(viewIds: string[], activeId: string, overId: string) {
  const from = viewIds.indexOf(activeId)
  const to = viewIds.indexOf(overId)
  return from < 0 || to < 0 || from === to ? viewIds : arrayMove(viewIds, from, to)
}
