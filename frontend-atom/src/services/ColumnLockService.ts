import { apiService } from '@/services/ApiService'
import type { ColumnLockEditor, ColumnLockMap } from 'cubs-database'

export interface ColumnLockConfiguration {
  locks: ColumnLockMap
  canManage: boolean
  editors: ColumnLockEditor[]
  /** Pessoas com leitura na database, elegíveis para "Quem pode ver?". */
  viewers?: ColumnLockEditor[]
}

export function lockedColumnKeysFor(locks: ColumnLockMap, userId: string): Set<string> {
  return new Set(Object.entries(locks).filter(([, lock]) => !lock.userIds.includes(userId)).map(([key]) => key))
}

export class ColumnLockService {
  get(pageId: string): Promise<ColumnLockConfiguration> {
    return apiService.get(`/pages/${pageId}/column-locks`)
  }

  save(pageId: string, columnKey: string, userIds: string[]): Promise<ColumnLockConfiguration> {
    return apiService.put(`/pages/${pageId}/column-locks`, { columnKey, userIds })
  }

  saveViewers(pageId: string, viewId: string, userIds: string[]): Promise<{ viewId: string; viewers: { userIds: string[] } | null }> {
    return apiService.put(`/pages/${pageId}/views/${viewId}/viewers`, { userIds })
  }

  titleStatus(pageId: string): Promise<{ locked: boolean; canEdit: boolean }> {
    return apiService.get(`/pages/${pageId}/title-lock`)
  }
}

export const columnLockService = new ColumnLockService()
