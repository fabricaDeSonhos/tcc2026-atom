import type { RelationTarget, RowData } from 'cubs-database'
import type { PageViewQueryGroup, PageViewQueryScope } from '@/shared/cubs-database/pageViewQueryContract'

/** Header pages can share ancestors. Merge those ancestors, never duplicate them. */
export function mergeDatabaseGroups(previous: PageViewQueryGroup[] = [], incoming: PageViewQueryGroup[] = [], append = false): PageViewQueryGroup[] {
  const old = new Map(previous.map((group) => [group.key, group]))
  const merged = incoming.map((group) => {
    const existing = old.get(group.key)
    const next = group.children ? { ...group, children: mergeDatabaseGroups(existing?.children, group.children, append) } : group
    return existing && JSON.stringify(existing) === JSON.stringify(next) ? existing : next
  })
  if (!append) return merged
  const updates = new Map(merged.map((group) => [group.key, group]))
  return [...previous.map((group) => updates.get(group.key) ?? group), ...merged.filter((group) => !old.has(group.key))]
}

/** An authoritative first header page may refresh/reorder a prefix without
 * forgetting header pages already loaded beyond it. New metadata always wins. */
export function refreshDatabaseGroups(previous: PageViewQueryGroup[] = [], incoming: PageViewQueryGroup[] = [], partial = false): PageViewQueryGroup[] {
  const old = new Map(previous.map((group) => [group.key, group]))
  const merged = incoming.map((group) => {
    const existing = old.get(group.key)
    const next = group.children ? { ...group, children: refreshDatabaseGroups(existing?.children, group.children, partial) } : group
    return existing && JSON.stringify(existing) === JSON.stringify(next) ? existing : next
  })
  return partial ? [...merged, ...previous.filter((group) => !incoming.some((next) => next.key === group.key))] : merged
}

export interface CachedDatabaseWindow {
  id: number
  key: string
  scope: PageViewQueryScope
  rows: RowData[]
  total: number
  nextCursor: string | null
  previousCursor: string | null
}
export interface WindowViewport { firstId?: string; lastId?: string; height?: number; visible?: boolean }

/** Retain titles for every loaded row plus a bounded set of recent picker
 * results. A later batch refreshes titles without erasing other windows. */
export function mergeRelationTargets(
  previous: Record<string, RelationTarget> = {},
  incoming: Record<string, RelationTarget> = {},
  rows: RowData[],
  recentLimit = 250,
): Record<string, RelationTarget> {
  const targets = new Map(Object.entries(previous))
  for (const [id, target] of Object.entries(incoming)) {
    targets.delete(id)
    targets.set(id, target)
  }
  const retained = new Set<string>()
  for (const row of rows) for (const cell of Object.values(row.cells)) {
    const value = cell?.value
    if (Array.isArray(value)) for (const id of value) {
      if (typeof id === 'string' && targets.has(id)) retained.add(id)
    }
  }
  const recent = recentLimit > 0 ? [...targets.keys()].filter((id) => !retained.has(id)).slice(-recentLimit) : []
  return Object.fromEntries([...retained, ...recent].map((id) => [id, targets.get(id)!]))
}

export function shareDatabaseRows(rows: RowData[], previous: ReadonlyMap<string, RowData>): RowData[] {
  return rows.map((row) => {
    const old = previous.get(row.id)
    return old && JSON.stringify(old.cells) === JSON.stringify(row.cells) ? old : row
  })
}

/** Evict whole batches away from current viewports; never evict a live editor/drag. */
export function trimDatabaseWindows(windows: CachedDatabaseWindow[], viewports: ReadonlyMap<string, WindowViewport>, pinned: ReadonlySet<string>, budget = 250): { windows: CachedDatabaseWindow[]; evicted: CachedDatabaseWindow[] } {
  const kept = [...windows]
  const evicted: CachedDatabaseWindow[] = []
  let size = kept.reduce((count, window) => count + window.rows.length, 0)
  while (size > budget) {
    let candidate = -1
    let best = -Infinity
    for (let index = 0; index < kept.length; index++) {
      const window = kept[index]
      const reported = viewports.get(window.key)
      const viewport = reported?.visible === false ? undefined : reported
      if (window.rows.some((row) => pinned.has(row.id) || row.id === viewport?.firstId || row.id === viewport?.lastId)) continue
      const sameScope = kept.filter((other) => other.key === window.key)
      // Only discard ends: holes would silently hide data between retained batches.
      if (sameScope[0] !== window && sameScope.at(-1) !== window) continue
      const score = (viewport ? 0 : 1_000_000) + (windows.length - index)
      if (score > best) { best = score; candidate = index }
    }
    if (candidate < 0) break // Visible/pinned windows may temporarily exceed the budget.
    const [window] = kept.splice(candidate, 1)
    size -= window.rows.length
    evicted.push(window)
  }
  return { windows: kept, evicted }
}

export function mergeDatabaseWindow(windows: CachedDatabaseWindow[], incoming: CachedDatabaseWindow, direction: 'next' | 'previous', replaceId?: number): CachedDatabaseWindow[] {
  if (replaceId !== undefined && !windows.some((window) => window.id === replaceId)) return windows
  const ids = new Set(incoming.rows.map((row) => row.id))
  // Board lanes are mutually exclusive. An authoritative slice can claim a
  // moved card before the old lane (or an overlapping slice) is refreshed.
  const cleaned = windows.map((window) => {
    if (window.id === replaceId) return incoming
    const sharesRows = window.key === incoming.key || (window.scope.type === 'board' && incoming.scope.type === 'board')
    if (!sharesRows || !window.rows.some((row) => ids.has(row.id))) return window
    return { ...window, rows: window.rows.filter((row) => !ids.has(row.id)) }
  })
  if (replaceId !== undefined) return cleaned
  const indices = cleaned.flatMap((window, index) => window.key === incoming.key ? [index] : [])
  const insertion = direction === 'previous' ? indices[0] ?? cleaned.length : (indices.at(-1) ?? cleaned.length - 1) + 1
  cleaned.splice(insertion, 0, incoming)
  return cleaned
}
