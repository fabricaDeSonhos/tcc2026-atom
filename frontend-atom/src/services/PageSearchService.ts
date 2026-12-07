import { apiService } from '@/services/ApiService'

export const PAGE_SEARCH_KINDS = ['page', 'record', 'view'] as const
export type PageSearchKind = typeof PAGE_SEARCH_KINDS[number]

export interface PageSearchItem {
  kind: PageSearchKind
  id: string
  pageId: string
  title: string | null
  contextTitle: string | null
  viewKind: string | null
  viewKey: string | null
}

export interface PageSearchResult {
  items: PageSearchItem[]
  hasMore: boolean
}

interface PageSearchParams {
  q: string
  scope: 'workspace' | 'page'
  scopeId: string
  currentPageId?: string
  kind?: PageSearchKind
}

export function searchPages(params: PageSearchParams, signal: AbortSignal) {
  return apiService.get<PageSearchResult>('/pages/search', { params, signal })
}
