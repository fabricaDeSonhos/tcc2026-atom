import type { DataViewSettings, DataViewType } from './types'
import { orderedViewIds } from './components/viewOrder'

/** "Quem pode ver?" restringe a LISTAGEM; sem allowlist a view é de todos. */
export function isViewVisibleTo(view: Pick<DataViewType, 'viewers'>, userId: string | undefined): boolean {
  const userIds = view.viewers?.userIds
  if (!userIds?.length) return true
  return Boolean(userId && userIds.includes(userId))
}

/** Mantém a ordem do snapshot e devolve a mesma referência quando nada some. */
export function visibleViewSettings(settings: DataViewSettings, userId: string | undefined): DataViewSettings {
  const entries = Object.entries(settings)
  const visible = entries.filter(([, view]) => isViewVisibleTo(view, userId))
  return visible.length === entries.length ? settings : Object.fromEntries(visible)
}

/**
 * Reordenar com views ocultas: as visíveis trocam de lugar entre si e as
 * ocultas permanecem nas posições que já ocupavam na ordem completa.
 */
export function mergeVisibleViewOrder(settings: DataViewSettings, visibleOrder: readonly string[]): string[] {
  const queue = [...visibleOrder]
  const visible = new Set(visibleOrder)
  return orderedViewIds(settings).map((viewId) => visible.has(viewId) ? queue.shift() ?? viewId : viewId)
}

/** "Visualização principal" é a primeira da ordem: é a que abre por padrão. */
export function mainViewOrder(settings: DataViewSettings, viewId: string): string[] {
  const ids = orderedViewIds(settings)
  return ids.includes(viewId) ? [viewId, ...ids.filter((id) => id !== viewId)] : ids
}
